/**
 * Pure pricing logic for service cost estimates.
 *
 * Single source of truth for: "given a service's cost_model + subsidies and a
 * quantity, what does it cost per month?" Extracted so it can be unit-tested
 * without Pinia/config wiring — and so the slate (and, eventually, the wizard)
 * share ONE engine instead of drifting apart.
 *
 * Reads the real config/services.yaml schema:
 *   cost_model:
 *     type: unit | tiered | consultation
 *     price: <number>                       # unit price (per unit_label)
 *     tiers: [{ up_to: <n|null>, price: <number>, label }]   # cumulative ceilings
 *   subsidies: [{ auto_apply, discount_type: free_units|percent|fixed,
 *                 discount_value, name }]
 *
 * NOTE: an earlier version of this logic lived inline in slateStore and read
 * `price_per_unit`, `tier.price_per_unit`, and treated `subsidies` as an object
 * — none of which exist in the schema — so every slate item silently costed $0.
 * The test in tests/serviceCost.test.js loads the real YAML to guard against
 * that class of drift.
 */

/**
 * @param {object} costModel - service.cost_model
 * @param {Array}  subsidies - service.subsidies (array; tolerates undefined)
 * @param {number} quantity  - quantity in the cost model's unit
 * @param {object} [opts]
 * @param {string|null} [opts.selectedSubsidySlug] - an opt-in (non-auto) subsidy
 *        the user chose, folded in AFTER the auto subsidies. Omitting it (a
 *        3-arg call, e.g. the slate) is a no-op — output stays byte-identical.
 * @returns {{ monthly: number, annual: number, breakdown: Array,
 *             freeUnits: number, billable: number, unitLabel: string }}
 */
export function computeServiceCost(costModel, subsidies = [], quantity = 0, { selectedSubsidySlug = null } = {}) {
  if (!costModel) return { monthly: 0, annual: 0, breakdown: [], freeUnits: 0, billable: 0, unitLabel: 'units' }

  const subs = Array.isArray(subsidies) ? subsidies : []
  const unitLabel = costModel.unit_label || costModel.unit || 'units'
  const qty = Number(quantity) || 0

  // Auto-applied free allowances come off the quantity before pricing.
  let freeUnits = 0
  for (const s of subs) {
    if (s.auto_apply && s.discount_type === 'free_units') {
      freeUnits += s.discount_value || 0
    }
  }
  const billable = Math.max(0, qty - freeUnits)

  let monthly = 0
  const breakdown = []

  if (freeUnits > 0) {
    breakdown.push({
      label: `Free allocation (${freeUnits.toLocaleString()} ${unitLabel})`,
      amount: 0
    })
  }

  if (costModel.type === 'unit') {
    const price = costModel.price || 0
    monthly = billable * price
    breakdown.push({
      label: `${billable.toLocaleString()} ${unitLabel} @ $${price}/${unitLabel}`,
      amount: monthly
    })
  } else if (costModel.type === 'tiered') {
    // Marginal banding: each tier.up_to is a cumulative ceiling; the final
    // tier (up_to null/undefined) is unbounded.
    let remaining = billable
    let floor = 0
    for (const tier of costModel.tiers || []) {
      if (remaining <= 0) break
      const ceiling =
        tier.up_to === null || tier.up_to === undefined ? Infinity : tier.up_to
      const bandQty = Math.min(remaining, ceiling - floor)
      floor = ceiling
      if (bandQty <= 0) continue
      const price = tier.price || 0
      const bandCost = bandQty * price
      monthly += bandCost
      breakdown.push({
        label: `${tier.label ? tier.label + ': ' : ''}${bandQty.toLocaleString()} @ $${price}`,
        amount: bandCost
      })
      remaining -= bandQty
    }
  } else if (costModel.type === 'consultation') {
    monthly = 0
    breakdown.push({ label: 'Pricing determined during consultation', amount: null })
  }

  // Percentage / fixed subsidies apply to the computed cost.
  for (const s of subs) {
    if (!s.auto_apply) continue
    if (s.discount_type === 'percent') {
      const discount = monthly * ((s.discount_value || 0) / 100)
      monthly = Math.max(0, monthly - discount)
      breakdown.push({
        label: `${s.name || 'Subsidy'} (${s.discount_value}% off)`,
        amount: -discount
      })
    } else if (s.discount_type === 'fixed') {
      const discount = s.discount_value || 0
      monthly = Math.max(0, monthly - discount)
      breakdown.push({ label: s.name || 'Subsidy', amount: -discount })
    }
  }

  // Opt-in (user-selected, non-auto) subsidy folds in AFTER the auto loop.
  // A 3-arg call leaves selectedSubsidySlug null, so this is a no-op and the
  // slate's totals stay byte-identical. The percent form is numerically equal
  // to the old inline monthly * (1 - v/100).
  if (selectedSubsidySlug) {
    const optIn = subs.find((s) => s.slug === selectedSubsidySlug)
    if (optIn) {
      const v = optIn.discount_value || 0
      if (optIn.discount_type === 'percent') {
        const discount = monthly * (v / 100)
        monthly = Math.max(0, monthly - discount)
        breakdown.push({ label: `${optIn.name || 'Subsidy'} (${v}% off)`, amount: -discount })
      } else if (optIn.discount_type === 'fixed') {
        monthly = Math.max(0, monthly - v)
        breakdown.push({ label: optIn.name || 'Subsidy', amount: -v })
      }
    }
  }

  // freeUnits + billable are surfaced so the slate (and export) can render an
  // explicit "X free / Y billable" line instead of silently swallowing the
  // free allocation into the total.
  return { monthly, annual: monthly * 12, breakdown, freeUnits, billable, unitLabel }
}

/**
 * Years of archive storage the retention schedules imply after the grant ends.
 *
 * A schedule with is_post_grant (federal-grant-standard: "3 years after the
 * grant closes") runs its full term AFTER the grant, so all of it is archive.
 * One without (IRB: 20 years from collection) counts from the start, so the
 * grant years come off. The longest requirement wins. No schedules picked —
 * low/medium tiers never see the retention step — falls back to the
 * is_default schedule, the same one RetentionStep calls a safe default.
 *
 * @param {string[]} scheduleSlugs - session.retention.schedules
 * @param {Array}    schedules     - config.retention.schedules
 * @param {number}   grantMonths
 * @returns {number} archive years (>= 0)
 */
export function archiveYearsFor(scheduleSlugs = [], schedules = [], grantMonths = 0) {
  const grantYears = grantMonths / 12
  let picked = schedules.filter(s => scheduleSlugs.includes(s.slug))
  if (picked.length === 0) picked = schedules.filter(s => s.is_default)
  const years = picked.map(s =>
    s.is_post_grant ? s.years : Math.max(0, s.years - grantYears)
  )
  return Math.max(0, ...years)
}

/**
 * The archive size to price: what the researcher typed, or — while the field
 * is blank (null/undefined) — the suggestion EstimateStep shows in it
 * (active estimate x archive_ratio). An explicit 0 means "no archive". Without
 * an archiveRatio there is no suggestion, so blank prices as none.
 */
export function effectiveArchiveEstimate(selection, archiveRatio = null) {
  const typed = selection?.archive_estimate
  if (typed !== null && typed !== undefined) return Number(typed) || 0
  if (archiveRatio === null || archiveRatio === undefined) return 0
  return (Number(selection?.estimate) || 0) * archiveRatio
}

/**
 * The session-level pricing inputs every budget view shares — Results, the
 * DMP/export, the slate — so they can't drift on grant length or archive.
 *
 * @param {object} session   - sessionStore.session
 * @param {Array}  schedules - config.retention.schedules
 * @returns {{ grantMonths: number, archiveYears: number, archiveRatio: number }}
 */
export function sessionPricingContext(session, schedules = []) {
  const grantMonths = session?.grant_period?.months || 36
  return {
    grantMonths,
    archiveYears: archiveYearsFor(session?.retention?.schedules || [], schedules, grantMonths),
    archiveRatio: session?.retention?.archive_ratio ?? 0.7
  }
}

/**
 * Price one selected service into a grant-period line item: the monthly cost
 * (auto + opt-in subsidies), the grant-period total, and the optional archive
 * tail that runs from grant end through the retention horizon.
 *
 * Stays pure — the caller passes the full service config plus a resolveService
 * lookup so the archive service can be priced through the same engine.
 *
 * @param {object} service   - full service config (carries .slug/.name/.cost_model/.subsidies/.archive_option)
 * @param {object} selection - a selected-services entry { service_slug, estimate, use_subsidy, archive_estimate }
 * @param {object} ctx
 * @param {number} ctx.grantMonths    - billed months in the grant period
 * @param {number} [ctx.archiveYears]   - archive years after the grant (archiveYearsFor)
 * @param {number} [ctx.retentionYears] - legacy: horizon counted from grant start;
 *                                        used only when archiveYears isn't given
 * @param {number} [ctx.archiveRatio]   - prices a blank archive field at the
 *                                        shown suggestion (effectiveArchiveEstimate)
 * @param {(slug: string) => object} ctx.resolveService - look up the archive service config
 * @returns {{ slug, name, estimate, monthly, grant, freeUnits, billable,
 *             unitLabel, breakdown, archive: object|null, archiveYears, total }}
 */
export function computeServiceLineItem(service, selection, { grantMonths, archiveYears: years, retentionYears = 0, archiveRatio = null, resolveService }) {
  const main = computeServiceCost(
    service?.cost_model,
    service?.subsidies,
    selection?.estimate || 0,
    { selectedSubsidySlug: selection?.use_subsidy || null }
  )

  const monthly = main.monthly
  const grant = monthly * grantMonths
  const archiveYears = years ?? Math.max(0, retentionYears - grantMonths / 12)

  // Archive runs only when the service offers one AND there's a size to price:
  // the typed archive_estimate, or the suggestion shown in a blank field when
  // the caller passes archiveRatio. Priced through the engine (no opt-in).
  let archive = null
  const archiveSlug = service?.archive_option?.service_slug
  const archiveEstimate = effectiveArchiveEstimate(selection, archiveRatio)
  if (archiveSlug && archiveEstimate > 0) {
    const archiveConfig = resolveService(archiveSlug)
    const archiveResult = computeServiceCost(
      archiveConfig?.cost_model,
      archiveConfig?.subsidies,
      archiveEstimate
    )
    const annual = archiveResult.monthly * 12
    archive = {
      estimate: archiveEstimate,
      monthly: archiveResult.monthly,
      annual,
      total: annual * archiveYears,
      years: archiveYears
    }
  }

  return {
    slug: service?.slug,
    name: service?.name,
    estimate: selection?.estimate,
    monthly,
    grant,
    freeUnits: main.freeUnits,
    billable: main.billable,
    unitLabel: main.unitLabel,
    breakdown: main.breakdown,
    archive,
    archiveYears,
    total: grant + (archive?.total || 0)
  }
}

/**
 * Roll a full set of selections into the budget summary the ResultsStep renders:
 * per-service grant/archive rows plus the monthly / grant / archive / grand
 * totals. Unknown service slugs are skipped (config may have changed under a
 * saved session). Accumulation matches the wizard's historical loop exactly.
 *
 * @param {Array}  selections - sessionStore.session.selected_services
 * @param {object} ctx
 * @param {Object} ctx.servicesBySlug - slug -> service config
 * @param {number} ctx.grantMonths
 * @param {number} [ctx.archiveYears]   - see computeServiceLineItem
 * @param {number} [ctx.retentionYears] - legacy fallback for archiveYears
 * @param {number} [ctx.archiveRatio]   - see computeServiceLineItem
 * @returns {{ byService: Array, monthlyTotal: number, grantTotal: number,
 *             archiveTotal: number, grandTotal: number, grantMonths: number,
 *             archiveYears: number }}
 */
export function computeEstimate(selections, { servicesBySlug, grantMonths, archiveYears: years, retentionYears = 0, archiveRatio = null }) {
  const archiveYears = years ?? Math.max(0, retentionYears - grantMonths / 12)
  const resolveService = (slug) => servicesBySlug[slug]

  let monthlyTotal = 0
  let grantTotal = 0
  let archiveTotal = 0
  const byService = []

  for (const s of selections) {
    const service = servicesBySlug[s.service_slug]
    if (!service) continue

    const li = computeServiceLineItem(service, s, { grantMonths, archiveYears, archiveRatio, resolveService })
    const archive = li.archive?.total || 0

    monthlyTotal += li.monthly
    grantTotal += li.grant
    archiveTotal += archive

    byService.push({
      service_slug: s.service_slug,
      name: li.name,
      monthly: li.monthly,
      grant: li.grant,
      archive
    })
  }

  return {
    byService,
    monthlyTotal,
    grantTotal,
    archiveTotal,
    grandTotal: grantTotal + archiveTotal,
    grantMonths,
    archiveYears
  }
}

/**
 * F&A (indirect costs) over a set of slate items, skipping services flagged
 * `fa_exempt: true` in services.yaml (internal service centers, free/NSF-funded
 * allocations). Items whose service is unknown are treated as F&A-bearing —
 * over-stating indirects on a grant budget is the safer miss.
 *
 * rate_basis (e.g. MTDC) is not modelled beyond the exemption flag.
 *
 * @param {Array}  items - slate items { service, monthlyEstimate, annualEstimate }
 * @param {Object} servicesBySlug - slug -> service config
 * @param {number} rate - e.g. 0.54
 * @returns {{ baseMonthly, baseAnnual, exemptMonthly, exemptAnnual,
 *             fandaMonthly, fandaAnnual }}
 */
export function computeFanda(items, servicesBySlug, rate = 0) {
  let baseMonthly = 0
  let baseAnnual = 0
  let exemptMonthly = 0
  let exemptAnnual = 0

  for (const item of items || []) {
    const monthly = item.monthlyEstimate || 0
    const annual = item.annualEstimate || 0
    if (servicesBySlug?.[item.service]?.fa_exempt) {
      exemptMonthly += monthly
      exemptAnnual += annual
    } else {
      baseMonthly += monthly
      baseAnnual += annual
    }
  }

  return {
    baseMonthly,
    baseAnnual,
    exemptMonthly,
    exemptAnnual,
    fandaMonthly: baseMonthly * rate,
    fandaAnnual: baseAnnual * rate
  }
}

/**
 * Licence cost of one software.yaml entry, in the shape the slate stores.
 * Only BYOL titles carry a cost, under license_info: a numeric
 * `cost_per_seat`, or a `cost_estimate` range string like "50000-150000"
 * (returned display-ready: "$50,000–$150,000"). Campus-licensed software
 * returns all nulls (rendered as "Included").
 *
 * @param {object} software - a software.yaml entry
 * @returns {{ costToUser: number|null, costEstimate: string|null, costPeriod: string|null }}
 */
export function softwareLicenseCost(software) {
  const info = software?.license_info
  if (!info) return { costToUser: null, costEstimate: null, costPeriod: null }

  const seat = Number(info.cost_per_seat)
  const costToUser = info.cost_per_seat != null && Number.isFinite(seat) ? seat : null
  const costEstimate = costToUser === null && info.cost_estimate != null
    ? String(info.cost_estimate)
        .replace(/\d+(\.\d+)?/g, (n) => `$${Number(n).toLocaleString('en-US')}`)
        .replace(/\s*-\s*/, '–')
    : null
  const costPeriod = costToUser !== null || costEstimate !== null ? (info.cost_period || 'year') : null

  return { costToUser, costEstimate, costPeriod }
}

/**
 * Per-year cost of one slate software entry ({ costToUser, costPeriod }, the
 * shape softwareLicenseCost returns). Only a numeric seat price counts — one
 * seat, since nothing asks how many. Range estimates ("$50,000–$150,000") are
 * listed wherever software shows but never summed: there's no honest number.
 */
export function softwareAnnualCost(sw) {
  const cost = Number(sw?.costToUser)
  if (sw?.costToUser == null || !Number.isFinite(cost)) return 0
  const period = sw.costPeriod || 'year'
  if (period === 'month') return cost * 12
  if (period === 'year') return cost
  return 0
}

/**
 * The wizard's software picks in the slate's shape: display name, licence
 * model and licence cost from software.yaml. One mapping for the slate sync
 * and the Results budget so they list the same titles at the same price.
 *
 * @param {Array} selected - session.selected_software ({ software_slug, note })
 * @param {Array} catalog  - config.software.software
 */
export function sessionSoftwareLines(selected = [], catalog = []) {
  return selected.map(sel => {
    const sw = catalog.find(s => s.slug === sel.software_slug)
    return {
      id: sw?.name || sel.software_slug,
      licenseModel: sw?.license_model || 'campus',
      ...softwareLicenseCost(sw),
      note: sel.note || null
    }
  })
}

/**
 * The whole grant budget the Results step shows and exports: services over
 * the grant, the archive tail after it, software licences over the grant, and
 * F&A on everything that isn't fa_exempt.
 *
 * F&A base: a service's grant cost follows that service's fa_exempt; its
 * archive follows the ARCHIVE service's (campus storage is an exempt service
 * center, the cloud archive it hands off to isn't); software is never exempt.
 * Same rule computeFanda applies to slate items, so the slate export's
 * per-year F&A x grant years + its archive F&A adds up to this.
 *
 * @param {Array}  selections - session.selected_services
 * @param {Array}  software   - sessionSoftwareLines(...) output
 * @param {object} ctx        - servicesBySlug + sessionPricingContext(...) + fandaRate
 */
export function computeBudget(selections, software, { servicesBySlug, grantMonths, archiveYears, archiveRatio, fandaRate = 0 }) {
  const est = computeEstimate(selections, { servicesBySlug, grantMonths, archiveYears, archiveRatio })

  let base = 0
  let exempt = 0
  let archiveBase = 0   // the F&A-bearing share of the archive (Results labels it)
  for (const row of est.byService) {
    const service = servicesBySlug[row.service_slug]
    const archiveService = servicesBySlug[service?.archive_option?.service_slug]
    if (service?.fa_exempt) exempt += row.grant
    else base += row.grant
    if (archiveService?.fa_exempt) exempt += row.archive
    else { base += row.archive; archiveBase += row.archive }
  }

  const softwareRows = (software || []).map(sw => {
    const annual = softwareAnnualCost(sw)
    return { ...sw, annual, grant: annual * grantMonths / 12 }
  })
  const softwareTotal = softwareRows.reduce((sum, sw) => sum + sw.grant, 0)
  base += softwareTotal

  const fanda = base * fandaRate
  const directTotal = est.grandTotal + softwareTotal
  return {
    ...est,
    software: softwareRows,
    softwareTotal,
    fanda: { rate: fandaRate, base, exempt, archiveBase, amount: fanda },
    directTotal,
    totalWithFanda: directTotal + fanda
  }
}
