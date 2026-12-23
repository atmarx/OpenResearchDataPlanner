// What the Support Workbench can work out for a reviewer before they read a
// line: does each requested service fit the plan's data tier, is everything
// still in the catalog, have prices moved since the researcher exported, and
// which approval steps the tier calls for.  Pure functions over a plan file
// (useExport.exportJSON's shape) and the built config, so the screen, the
// reply text, and the tests all read the same answers.
//
// The plan is a researcher's first draft — the start of a conversation with
// IT support (meta.starting_point).  Nothing here approves or denies; it
// points the reviewer at what to talk about.

import { indexMappings, availabilityFor } from './serviceInfo.js'
import { computeServiceCost, computeFanda, DEFAULT_GRANT_MONTHS } from './pricing.js'
import { resolveWorkflowSteps } from './workflowSteps.js'
import { sizingLabel } from './serviceFamilies.js'

// ------------------------------------------------------------- formatting

/** Whole dollars: 83935.2 → "$83,935".  null/undefined → "TBD". */
export function formatMoney(amount) {
  if (amount == null || Number.isNaN(Number(amount))) return 'TBD'
  return '$' + Math.round(Number(amount)).toLocaleString('en-US')
}

/** "100,000 Service Units", "50 TB", "1 GPU Hour"; a dollar budget reads "$200 a month". */
export function formatQuantity(quantity, unit) {
  const n = Number(quantity) || 0
  const label = String(unit || 'unit').trim()
  if (/^(usd|dollars?)$/i.test(label)) return `$${n.toLocaleString('en-US')} a month`
  const abbreviation = /^[A-Z0-9]{1,4}$/.test(label)
  const plural = n === 1 || abbreviation || /s$/i.test(label) ? label : `${label}s`
  return `${n.toLocaleString('en-US')} ${plural}`
}

// ------------------------------------------------------------------ review

const VERDICT_LEVEL = { available: 'ok', review: 'warn', consultation: 'warn', unavailable: 'block' }

function tierOf(data, config) {
  const slug = data?.tier || null
  if (!slug) return null
  const t = (config?.tiers || []).find(x => x.slug === slug)
  return { slug, name: t?.name || data.tier_name || slug, short: t?.short_name || null, known: !!t }
}

/**
 * Check a plan against today's config.
 * Returns { tier, items, software, findings, workflow, totals, context, counts }.
 * findings[].level: 'block' (doesn't fit) · 'warn' (needs a person) ·
 * 'info' (worth knowing) · 'ok'.
 */
export function reviewPlan(data, config) {
  const services = Object.fromEntries((config?.services || []).map(s => [s.slug, s]))
  const mappingIndex = indexMappings(config?.mappings || [])
  const tier = tierOf(data, config)
  const findings = []
  const tierLabel = tier ? `${tier.name}${tier.short ? ` (${tier.short})` : ''}` : null

  if (!tier) {
    findings.push({ level: 'warn', code: 'no-tier', reply: 'We need to know what kind of data is involved before we can check the fit.', text: 'The plan doesn\'t name a data tier, so its services can\'t be checked against one.  Ask what data is involved first.' })
  } else if (!tier.known) {
    findings.push({ level: 'warn', code: 'unknown-tier', text: `The plan's data tier "${tier.slug}" isn't one this site defines.  It may come from another institution or an older version.` })
  }

  const here = config?.meta?.institution?.name
  if (data?.institution && here && data.institution !== 'Unknown' && data.institution !== here) {
    findings.push({ level: 'warn', code: 'other-institution', text: `This plan was exported from ${data.institution}; you are reviewing it against ${here}'s catalog.` })
  }

  const grantMonths = data?.grant_period?.months || DEFAULT_GRANT_MONTHS
  const items = (data?.slate?.items || []).map(item => {
    const service = services[item.service] || null
    const name = service?.name || item.service
    let verdict
    if (!service) {
      verdict = { status: 'unknown', level: 'warn', label: 'Not in the catalog', notes: null }
      findings.push({ level: 'warn', code: 'unknown-service', item: item.id, reply: `"${item.service}" isn't in our current catalog, so we'll need to find what replaces it.`, text: `"${item.service}" isn't in today's catalog.  It may have been renamed or retired since the plan was made.` })
    } else if (!tier || !tier.known) {
      verdict = { status: 'unchecked', level: 'info', label: 'Tier not known', notes: null }
    } else {
      const a = availabilityFor(item.service, tier.slug, mappingIndex)
      verdict = { status: a.status, level: VERDICT_LEVEL[a.status] || 'info', label: a.label, notes: a.mapping?.notes || null }
      if (a.status === 'unavailable') {
        findings.push({ level: 'block', code: 'not-offered', item: item.id, reply: `${name} isn't offered for ${tierLabel} data, so we'll need to find a different service or approach together.`, text: `${name} isn't offered for ${tierLabel} data.  The researcher needs a different service or a different approach.` })
      } else if (a.status === 'review') {
        findings.push({ level: 'warn', code: 'needs-review', item: item.id, reply: `${name} needs a review on our side before it can be used with ${tierLabel} data.`, text: `${name} needs a review before it can be used with ${tierLabel} data.` })
      } else if (a.status === 'consultation') {
        findings.push({ level: 'warn', code: 'needs-consultation', item: item.id, reply: `${name} needs a short consultation with us before it can be used with ${tierLabel} data.`, text: `${name} needs a consultation before it can be used with ${tierLabel} data.` })
      }
    }

    // Has the price moved since the researcher exported?
    let priceNow = null
    let priceChanged = false
    if (service?.cost_model) {
      const c = computeServiceCost(service.cost_model, service.subsidies, item.quantity, {
        selectedSubsidySlug: item.subsidy || null,
        termMonths: item.archiveYears ? item.archiveYears * 12 : grantMonths
      })
      priceNow = { monthly: c.monthly, annual: c.annual }
      priceChanged = item.annualEstimate != null && Math.abs((c.annual || 0) - item.annualEstimate) >= 1
      if (priceChanged) {
        findings.push({ level: 'info', code: 'price-moved', item: item.id, text: `${name} prices at ${formatMoney(c.annual)}/yr today; the plan says ${formatMoney(item.annualEstimate)}/yr.` })
      }
    }

    return {
      id: item.id,
      service: item.service,
      name,
      known: !!service,
      verdict,
      quantityLabel: formatQuantity(item.quantity, item.unit || service?.cost_model?.unit_label),
      // What a dollar budget stands for, when the researcher worked it out from a rate
      sizingLabel: sizingLabel(item.sizing) || null,
      monthly: item.monthlyEstimate ?? null,
      annual: item.annualEstimate ?? null,
      priceNow,
      priceChanged,
      documentationUrl: service?.documentation_url || null
    }
  })

  const titles = Object.fromEntries((config?.software?.software || []).map(s => [s.slug, s.name]))
  const software = (data?.slate?.software || []).map(s => ({
    id: s.id,
    name: titles[s.id] || s.id,
    known: s.id in titles,
    licenseModel: s.licenseModel || null,
    cost: s.costToUser != null
      ? `${formatMoney(s.costToUser)}/${s.costPeriod || 'year'}`
      : s.costEstimate != null
        ? `${typeof s.costEstimate === 'number' ? formatMoney(s.costEstimate) : s.costEstimate}/${s.costPeriod || 'year'} (vendor estimate)`
        : s.licenseModel === 'byol' ? 'Vendor quote needed' : 'No cost to the researcher',
    note: s.note || null
  }))
  for (const s of software) {
    if (s.licenseModel === 'byol') findings.push({ level: 'info', code: 'byol', text: `${s.name} is bring-your-own-licence: the researcher buys it, so check the quote is in their budget.` })
  }

  // The approval path the tier calls for (config/tier-workflow.yaml), with
  // the plan's compliance flags deciding the conditional steps.
  const flags = data?.classification_flags || []
  const wf = tier?.known ? config?.tier_workflow?.workflows?.[tier.slug] : null
  const workflow = wf
    ? {
        name: wf.name,
        process: wf.process || null,
        typicalTime: wf.typical_time || null,
        steps: resolveWorkflowSteps(wf, flags).map(s => ({
          step: s.step,
          description: s.description || null,
          time: s.time || null,
          staff: s.self_service === false
        }))
      }
    : null
  if (workflow && workflow.process && workflow.process !== 'self-service') {
    const staffSteps = workflow.steps.filter(s => s.staff).length
    findings.push({ level: 'warn', code: 'tier-process', reply: `${tierLabel} data follows our ${workflow.process} path${workflow.typicalTime ? `, which typically takes ${workflow.typicalTime}` : ''}.`, text: `${tierLabel} data follows the ${workflow.process} path: ${staffSteps} step${staffSteps === 1 ? '' : 's'} need staff${workflow.typicalTime ? `, typically ${workflow.typicalTime}` : ''}.` })
  }

  const counts = {
    items: items.length,
    ok: items.filter(i => i.verdict.level === 'ok').length,
    warn: findings.filter(f => f.level === 'warn').length,
    block: findings.filter(f => f.level === 'block').length
  }
  if (items.length && !findings.some(f => f.level === 'block' || f.level === 'warn')) {
    findings.unshift({ level: 'ok', code: 'all-clear', text: `All ${items.length} service${items.length === 1 ? ' is' : 's are'} available for ${tierLabel} data with no extra approval.` })
  }
  const ORDER = { block: 0, warn: 1, info: 2, ok: 3 }
  findings.sort((a, b) => ORDER[a.level] - ORDER[b.level])

  const t = data?.totals || {}
  const gp = data?.grant_period || null
  return {
    tier,
    tierLabel,
    items,
    software,
    findings,
    workflow,
    counts,
    totals: {
      monthly: t.monthly ?? null,
      annual: t.annual ?? null,
      fandaAnnual: t.fandaRate ? (t.fandaAnnual ?? null) : null,
      fandaLabel: t.fandaRate ? [t.fandaRateLabel, t.fandaRateBasis].filter(Boolean).join(' ') || `${Math.round(t.fandaRate * 100)}%` : null,
      totalAnnualWithFanda: t.fandaRate ? (t.totalAnnualWithFanda ?? null) : null,
      softwareAnnual: t.softwareAnnual || null,
      archive: t.archive || null,
      archiveYears: t.archive ? t.archiveYears : null
    },
    context: {
      grantPeriod: gp
        ? (gp.start_date && gp.end_date ? `${gp.start_date} to ${gp.end_date}` : gp.months ? `${gp.months} months` : null)
        : null,
      retentionYears: data?.retention?.longest_years ?? null,
      flags
    }
  }
}

// ------------------------------------------------------------- the reply

const ITEM_STATUS = { pending: 'Not reviewed yet', approved: 'Looks good', needs_info: 'We need more information', flagged: 'Needs a change' }
const PLAN_STATUS = { pending_review: 'Under review', in_review: 'Under review', needs_revision: 'Needs changes before we can go ahead', approved: 'Approved' }

/**
 * The reviewer's side of the conversation, as plain text to paste into an
 * email.  (The planner can't open a reviewed file yet, so this is how the
 * notes reach the researcher.)
 */
export function reviewReply(plan, config, { staffName = '' } = {}) {
  const data = plan?.data || {}
  const r = reviewPlan(data, config)
  const who = data.contact?.name ? `Hi ${data.contact.name},` : 'Hello,'
  const office = config?.meta?.contact?.primary?.label || 'Research IT support'
  const lines = [
    who,
    '',
    `Thanks for sending your plan for "${plan?.projectName || data.project_name || 'your project'}".  We've read through it; here is where each piece stands.`,
    '',
    `Overall: ${PLAN_STATUS[plan?.status] || PLAN_STATUS.pending_review}`,
    ''
  ]
  for (const item of data.slate?.items || []) {
    const info = r.items.find(i => i.id === item.id)
    const what = [info?.quantityLabel || item.quantity, info?.sizingLabel].filter(Boolean).join('; ')
    lines.push(`- ${info?.name || item.service} (${what}): ${ITEM_STATUS[item.itStatus] || ITEM_STATUS.pending}`)
    if (item.itNotes) lines.push(`  ${item.itNotes}`)
  }
  // Findings are written for the reviewer; the ones worth raising carry a
  // second wording addressed to the researcher.
  const talk = r.findings.filter(f => f.reply)
  if (talk.length) {
    lines.push('', 'Things to talk through:')
    for (const f of talk) lines.push(`- ${f.reply}`)
  }
  lines.push(
    '',
    'Your plan was a good place to start the conversation.  Reply here or book a time with us and we\'ll work out the details together.',
    '',
    staffName ? `${staffName}\n${office}` : office
  )
  return lines.join('\n')
}

// ------------------------------------------------------------ sample plan

/**
 * A made-up plan built from whatever catalog this site has, so the workbench
 * can be shown without a researcher's file.  Picks a regulated tier where it
 * can and includes one service that tier doesn't offer, so the checks have
 * something to say.  Marked `sample: true`; never a real request.
 */
export function samplePlan(config, now = new Date()) {
  const tiers = config?.tiers || []
  const services = (config?.services || []).filter(s => s.cost_model && s.cost_model.type !== 'consultation')
  if (!tiers.length || !services.length) return null
  const index = indexMappings(config?.mappings || [])
  const score = t => {
    const fit = services.filter(s => availabilityFor(s.slug, t.slug, index).status !== 'unavailable').length
    const miss = services.length - fit
    return fit >= 2 && miss >= 1 ? fit + 100 : fit
  }
  // Prefer the second-most-sensitive tier that still offers a few services.
  const ordered = [...tiers].sort((a, b) => (b.sort_order || 0) - (a.sort_order || 0))
  const tier = ordered.slice(1).find(t => score(t) > 100) || ordered.find(t => score(t) >= 2) || tiers[0]

  // A believable amount of each: the largest round quantity that keeps one
  // line under a modest yearly budget, whatever this catalog's units are.
  const ROUND = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]
  const BUDGET = [3000, 6000, 1500, 2000]
  const sensibleQuantity = (s, budget) => {
    let best = 1
    for (const q of ROUND) {
      const c = computeServiceCost(s.cost_model, s.subsidies, q)
      const spend = c.oneTime ?? c.annual ?? 0
      if (spend > budget) break
      if (spend > 0) best = q
    }
    return best
  }
  const fits = services.filter(s => availabilityFor(s.slug, tier.slug, index).status !== 'unavailable')
  // One per category, so the sample reads like a real project.
  const picked = []
  for (const s of fits) {
    if (picked.length >= 3) break
    if (!picked.some(p => p.category === s.category)) picked.push(s)
  }
  const misfit = services.find(s => availabilityFor(s.slug, tier.slug, index).status === 'unavailable' && !picked.includes(s))
  const chosen = misfit ? [...picked, misfit] : picked

  const stamp = now.toISOString()
  const items = chosen.map((s, i) => {
    const quantity = sensibleQuantity(s, BUDGET[i % BUDGET.length])
    const c = computeServiceCost(s.cost_model, s.subsidies, quantity)
    return {
      id: `sample-${i + 1}`,
      service: s.slug,
      quantity,
      unit: s.cost_model.unit_label || s.cost_model.unit || 'unit',
      monthlyEstimate: c.monthly,
      annualEstimate: c.annual,
      oneTimeEstimate: c.oneTime,
      subsidy: null,
      archiveYears: null,
      fromCalculator: null,
      calculatorInputs: null,
      notes: i === 0 ? 'Raw instrument data; we keep it for three years after the grant ends.' : null,
      addedAt: stamp
    }
  })
  const monthly = items.reduce((n, i) => n + (i.monthlyEstimate || 0), 0)
  const annual = items.reduce((n, i) => n + (i.annualEstimate || 0), 0)
  const ic = config?.meta?.indirect_costs
  const rate = ic?.default_rate || 0
  const fanda = computeFanda(items, Object.fromEntries((config?.services || []).map(s => [s.slug, s])), rate)
  const flags = (config?.tier_workflow?.workflows?.[tier.slug]?.compliance_types || []).slice(0, 1)

  return {
    schema_version: '1.3',
    sample: true,
    exported_at: stamp,
    project_name: 'Sample: Coastal Sediment Imaging Study',
    institution: config?.meta?.institution?.name || 'Unknown',
    tier: tier.slug,
    tier_name: tier.name,
    classification_flags: flags,
    grant_period: { start_date: null, end_date: null, months: 36 },
    retention: { longest_years: 3 },
    final_notes: 'This is a made-up plan for showing the workbench.  No researcher sent it.',
    contact: { name: 'Dr. Sample Researcher', email: null, department: 'Earth Sciences' },
    slate: { status: 'draft', items, software: [], projectName: 'Sample: Coastal Sediment Imaging Study' },
    slate_version: 1,
    slate_history: [{ version: 1, timestamp: stamp, actor: 'researcher', actor_name: 'Dr. Sample Researcher', change_note: 'Initial submission', items: items.map(i => i.id) }],
    totals: {
      monthly,
      annual,
      softwareAnnual: 0,
      fandaRate: rate,
      fandaRateLabel: ic?.rate_label ?? null,
      fandaRateBasis: ic?.rate_basis ?? null,
      fandaExemptAnnual: fanda.exemptAnnual,
      fandaMonthly: fanda.fandaMonthly,
      fandaAnnual: fanda.fandaAnnual,
      totalMonthlyWithFanda: monthly + fanda.fandaMonthly,
      totalAnnualWithFanda: annual + fanda.fandaAnnual
    }
  }
}
