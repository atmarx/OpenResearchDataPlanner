// A plan as a file: what a researcher downloads to carry a plan to another
// computer or hand to a colleague, and what we accept back.  Pure: no Vue, no
// stores.
//
// Two files open as plans: the plan file itself (export_version, from "Your
// plans", Get Help and Results) and the JSON a researcher sends to IT
// (schema_version, from useExport), which carries the same `session`.
//
// Reading is strict on purpose.  A plan file comes from someone else, and parts
// of a session reach v-html unescaped (the DMP preview prints grant dates and
// flags), so every field is rebuilt from a checked value.  Nothing is copied
// through because it happened to be in the file.

import { migrateLegacySlugs } from './legacySlugs.js'
import { normalizeSizing } from './serviceFamilies.js'
import { computeEstimate, computeServiceCost, sessionPricingContext, sessionSoftwareLines, softwareAnnualCost } from './pricing.js'

export const PLAN_FILE_VERSION = '1.1'
export const MAX_PLAN_FILE_BYTES = 2 * 1024 * 1024
export const UNTITLED = 'Untitled plan'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const list = (v) => (Array.isArray(v) ? v.slice(0, 200) : [])
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const slug = (v) => (typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(v) ? v : null)
const slugs = (v) => [...new Set(list(v).map(slug).filter(Boolean))]
const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const number = (v, { min = 0, max = 1e12, fallback = null } = {}) =>
  (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback)

/** Slate items the wizard mirrors from the session; the session is their source. */
export const isWizardItem = (item) => item?.fromCalculator === 'wizard' || item?.fromCalculator === 'wizard-archive'

/** What to call a plan: its own name, else the name it was exported under. */
export function planName(plan) {
  return text(plan?.session?.name, 120).trim() || text(plan?.slate?.projectName, 120).trim() || UNTITLED
}

/** The plan file, as text. */
export function writePlanFile(plan, { templateVersion = null, institution = null, now = new Date() } = {}) {
  return JSON.stringify({
    export_version: PLAN_FILE_VERSION,
    exported_at: now.toISOString(),
    template_version: templateVersion,
    institution,
    session: plan.session,
    slate: plan.slate || null
  }, null, 2)
}

export function planFileName(plan, now = new Date()) {
  const safe = planName(plan).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plan'
  return `${safe}-${now.toISOString().slice(0, 10)}.plan.json`
}

function readSizing(raw) {
  const clean = normalizeSizing(isObject(raw) ? raw : null)
  // The machine type is free text that lands in the DMP.
  return clean && clean.type ? { ...clean, type: clean.type.replace(/[<>]/g, '') } : clean
}

function readService(raw, service) {
  const opted = (service.subsidies || []).find(s => s.slug === raw.use_subsidy && !s.auto_apply)
  return {
    service_slug: service.slug,
    estimate: number(raw.estimate),
    use_subsidy: opted ? opted.slug : null,
    notes: text(raw.notes, 5000),
    archive_estimate: number(raw.archive_estimate),
    acknowledged: raw.acknowledged === true,
    sizing: readSizing(raw.sizing)
  }
}

function readSlateItem(raw, service) {
  const inputs = isObject(raw.calculatorInputs)
    ? Object.fromEntries(Object.entries(raw.calculatorInputs).slice(0, 40)
        .filter(([k, v]) => slug(k) && ['string', 'number', 'boolean'].includes(typeof v))
        .map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : v]))
    : null
  return {
    service: service.slug,
    quantity: number(raw.quantity, { fallback: 0 }),
    unit: service.cost_model?.unit_label || 'units',
    subsidy: null,
    fromCalculator: slug(raw.fromCalculator),
    calculatorInputs: inputs,
    sizing: readSizing(raw.sizing),
    notes: text(raw.notes, 5000) || null
  }
}

/**
 * Read a plan file.
 *
 * @param {string} contents
 * @param {object} config - the built config: only this site's tiers, services,
 *                          schedules and software survive
 * @returns {{ ok: true, session, slate, left_out: string[] } | { ok: false, error: string }}
 *   session has no id or timestamps: whoever stores it makes it a new plan.
 */
export function readPlanFile(contents, config) {
  if (typeof contents !== 'string' || contents.length > MAX_PLAN_FILE_BYTES) {
    return { ok: false, error: 'That file is too big to be a plan.' }
  }
  let data
  try { data = JSON.parse(contents) } catch { data = null }
  if (!isObject(data)) return { ok: false, error: "That isn't a plan file.  Plan files end in .json and come from this planner." }
  if (!isObject(data.session)) {
    return {
      ok: false,
      error: data.schema_version || data.slate
        ? 'That file holds a summary for IT, not the plan itself.  Ask for it to be exported again from a current version of the planner.'
        : "That isn't a plan file from this planner."
    }
  }

  const raw = migrateLegacySlugs({
    ...data.session,
    selected_services: list(data.session.selected_services).filter(isObject)
  })
  // A Map, so a file can't name "constructor" and match something built in.
  const services = new Map((config?.services || []).map(s => [s.slug, s]))
  const catalog = config?.software?.software || []
  const schedules = (config?.retention?.schedules || []).map(s => s.slug)
  const leftOut = []
  const known = (id, found) => {
    if (!found && id) leftOut.push(id)
    return found
  }

  const tier = (config?.tiers || []).find(t => t.slug === raw.tier)?.slug || null
  if (raw.tier && !tier) known(slug(raw.tier), null)

  const seen = new Set()
  const selected = raw.selected_services.map(s => {
    const id = slug(s.service_slug)
    const service = known(id, services.get(id))
    if (!service || seen.has(id)) return null
    seen.add(id)
    return readService(s, service)
  }).filter(Boolean)

  const software = list(raw.selected_software).filter(isObject).map(s => {
    const id = slug(s.software_slug)
    return known(id, catalog.find(c => c.slug === id))
      ? { software_slug: id, note: text(s.note, 5000), platforms: slugs(s.platforms) }
      : null
  }).filter(Boolean)

  const items = list(data.slate?.items).filter(i => isObject(i) && !isWizardItem(i)).map(i => {
    const id = slug(i.service)
    const service = known(id, services.get(id))
    return service ? readSlateItem(i, service) : null
  }).filter(Boolean)

  const grant = isObject(raw.grant_period) ? raw.grant_period : {}
  const start = date(grant.start_date)
  const end = date(grant.end_date)
  const retention = isObject(raw.retention) ? raw.retention : {}

  return {
    ok: true,
    session: {
      name: text(raw.name, 120).trim() || text(data.project_name, 120).trim() || null,
      current_step: slug(raw.current_step) || 'welcome',
      completed_steps: slugs(raw.completed_steps),
      tier,
      classification_flags: slugs(raw.classification_flags),
      grant_period: {
        start_date: start && end ? start : null,
        end_date: start && end ? end : null,
        months: Math.round(number(grant.months, { min: 1, max: 600, fallback: 36 }))
      },
      retention: {
        schedules: slugs(retention.schedules).filter(s => schedules.includes(s)),
        longest_years: number(retention.longest_years, { max: 1000, fallback: 3 }),
        archive_ratio: number(retention.archive_ratio, { max: 1, fallback: 0.7 }),
        custom_ratio: retention.custom_ratio === true
      },
      selected_services: selected,
      selected_software: software
    },
    slate: {
      items,
      projectName: text(data.slate?.projectName, 120).trim() || null,
      finalNotes: text(data.slate?.finalNotes, 10000) || null
    },
    left_out: [...new Set(leftOut)]
  }
}

/**
 * One line about a saved plan for the list: its tier, how many services, and
 * the yearly cost the slate bar would show for it.
 */
export function summarizePlan(plan, config, servicesBySlug) {
  const session = plan.session
  const extras = (plan.slate?.items || []).filter(i => servicesBySlug[i.service])
  const context = sessionPricingContext(session, config?.retention?.schedules)
  const est = computeEstimate(session.selected_services || [], { servicesBySlug, ...context })
  const software = sessionSoftwareLines(session.selected_software, config?.software?.software)
  const extraMonthly = extras.reduce((sum, i) => {
    const s = servicesBySlug[i.service]
    return sum + computeServiceCost(s.cost_model, s.subsidies, i.quantity, {
      selectedSubsidySlug: i.subsidy || null,
      termMonths: context.grantMonths
    }).monthly
  }, 0)
  return {
    tier: (config?.tiers || []).find(t => t.slug === session.tier) || null,
    services: est.byService.length + extras.length,
    annual: (est.monthlyTotal + extraMonthly) * 12 + software.reduce((sum, sw) => sum + softwareAnnualCost(sw), 0)
  }
}
