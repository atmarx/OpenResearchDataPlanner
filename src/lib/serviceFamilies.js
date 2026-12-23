// Service families: services that are choices within one offering.
//
// A cloud provider sells hundreds of machine sizes; a catalog lists three
// (small / medium / large) so a researcher has something to budget with.  A
// family says so out loud: it names the offering, explains what the listed
// options are, links the provider's price list, and, when one member is marked
// `option.own`, lets the researcher bring back a size of their own with its
// hourly rate.
//
// Config: service-families.yaml (the family) + each service's `family` and
// `option` (its row in the list).  Pure functions; the Details window, the
// Estimate step and the workbench all read from here.

/** Hours in an average month (8,760 / 12).  What "always on" means. */
export const HOURS_PER_MONTH = 730

const money = n => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

/** The family a service belongs to, or null. */
export function familyOf(service, config) {
  if (!service?.family) return null
  return (config?.service_families || []).find(f => f.slug === service.family) || null
}

/**
 * A family with its members resolved, in catalog order, own-size last.
 * Each member: { service, slug, label, type, specs, hourlyRate, monthlyAlwaysOn, own, price }
 * `tierSlug` + `isAvailable` (optional) mark members the tier can't use.
 */
export function familyView(service, config, { tierSlug = null, isAvailable = null } = {}) {
  const family = familyOf(service, config)
  if (!family) return null
  const members = (config?.services || [])
    .filter(s => s.family === family.slug)
    .map(s => {
      const o = s.option || {}
      const hourlyRate = Number(o.hourly_rate) > 0 ? Number(o.hourly_rate) : null
      return {
        service: s,
        slug: s.slug,
        label: o.label || s.name,
        type: o.type || null,
        specs: o.specs || null,
        hourlyRate,
        monthlyAlwaysOn: hourlyRate ? Math.round(hourlyRate * HOURS_PER_MONTH) : null,
        own: Boolean(o.own),
        archive: Boolean(s.is_archive_tier),
        price: memberPrice(s, hourlyRate),
        current: s.slug === service.slug,
        available: tierSlug && isAvailable ? Boolean(isAvailable(s.slug, tierSlug)) : true
      }
    })
    .sort((a, b) => Number(a.own) - Number(b.own))
  return {
    slug: family.slug,
    name: family.name,
    optionsLabel: family.options_label || 'Options',
    explainer: family.explainer || (family.open_choice ? OPEN_CHOICE_FALLBACK : null),
    openChoice: Boolean(family.open_choice),
    pricingUrl: family.pricing_url || null,
    pricingLabel: family.pricing_label || "The provider's price list",
    explainers: knownExplainers(family.explainers, config),
    rateBasis: rateBasisOf(family),
    members,
    own: members.find(m => m.own) || null
  }
}

/** The ids in `ids` that explainers.yaml really has, once each, in order. */
function knownExplainers(ids, config) {
  const list = Array.isArray(ids) ? ids : ids ? [ids] : []
  return [...new Set(list)].filter(id => Boolean(config?.explainers?.[id]))
}

/**
 * Every cost explainer that applies to a service: its family's `explainers`
 * (advice about the whole offering, such as turning a machine off when idle)
 * and then its own `pricing_explainer`.
 */
export function costExplainerIds(service, config) {
  const family = familyOf(service, config)
  return knownExplainers([...(Array.isArray(family?.explainers) ? family.explainers : []), service?.pricing_explainer].filter(Boolean), config)
}

const OPEN_CHOICE_FALLBACK =
  'These are reference sizes to budget with.  Once your account is set up you choose your own resources, so you are not limited to the sizes listed here.'

/** What a member costs, in a few words, for its row in the list. */
function memberPrice(service, hourlyRate) {
  if (service.option?.own) return 'Your rate'
  if (hourlyRate) return `about ${money(hourlyRate)}/hr`
  const cm = service.cost_model || {}
  if (cm.type === 'consultation') return 'By consultation'
  if (cm.type === 'tiered' && cm.tiers?.length) return `from ${money(cm.tiers[cm.tiers.length - 1].price)}/${cm.unit || 'unit'}`
  if (cm.unit === 'USD') return 'At cost'
  const price = Number(cm.price) || 0
  if (!price) return 'Free'
  // "$23/TB/mo" for a metered unit; "$75/mo" when the unit is the period itself (VM-month)
  const per = cm.unit && !/month|year/i.test(cm.unit) ? `/${cm.unit}` : ''
  if (cm.billing_period === 'one-time') return `${money(price)}${per} once`
  return `${money(price)}${per}/${cm.billing_period === 'year' ? 'yr' : 'mo'}`
}

/**
 * Can this service be budgeted from an hourly rate?  Only pass-through
 * services (budgeted in dollars) that either carry a reference rate or are the
 * family's bring-your-own member.
 */
export function canSizeByRate(service) {
  if (!service || service.cost_model?.unit !== 'USD') return false
  return Boolean(service.option?.own) || Number(service.option?.hourly_rate) > 0
}

/** Price lists quote storage per GB; people budget in TB. */
export const GB_PER_TB = 1000

/**
 * How a family's own-rate line is budgeted: by the hour (machines, the
 * default) or by the GB-month (storage).  `rate_basis` in service-families.yaml.
 */
export function rateBasisOf(family) {
  return family?.rate_basis === 'gb_month' ? 'gb_month' : 'hourly'
}

const cleanType = t => String(t || '').trim().slice(0, 80) || null
// Storage rates run to fractions of a cent: $0.0125, $0.00099
const smallMoney = n => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 5 })}`

/**
 * A clean sizing record, or null when it doesn't add up to a cost.
 *   by the hour:      { type, hourly_rate, hours_per_month, count }
 *   by the GB-month:  { basis: 'gb_month', type, gb_month_rate, tb }
 */
export function normalizeSizing(input) {
  if (!input) return null
  if (input.basis === 'gb_month') {
    const gb_month_rate = Number(input.gb_month_rate)
    const tb = Number(input.tb)
    if (!(gb_month_rate > 0) || !(tb > 0)) return null
    return { basis: 'gb_month', type: cleanType(input.type), gb_month_rate, tb }
  }
  const hourly_rate = Number(input.hourly_rate)
  const hours_per_month = Number(input.hours_per_month)
  const count = Number(input.count)
  if (!(hourly_rate > 0) || !(hours_per_month > 0) || !(count > 0)) return null
  return {
    type: cleanType(input.type),
    hourly_rate,
    hours_per_month: Math.min(hours_per_month, 744),
    count: Math.max(1, Math.round(count))
  }
}

/** Monthly dollars for a sizing, to the dollar: rate x hours x machines, or rate x GB. */
export function sizingMonthly(input) {
  const s = normalizeSizing(input)
  if (!s) return 0
  if (s.basis === 'gb_month') return Math.round(s.gb_month_rate * s.tb * GB_PER_TB)
  return Math.round(s.hourly_rate * s.hours_per_month * s.count)
}

/** "2 x nimbus.m8 at $0.42/hr, 730 hr/mo", or "20 TB of Cumulus Cold at $0.004/GB/mo" */
export function sizingLabel(input) {
  const s = normalizeSizing(input)
  if (!s) return ''
  if (s.basis === 'gb_month') {
    return `${s.tb.toLocaleString('en-US')} TB of ${s.type || 'storage'} at ${smallMoney(s.gb_month_rate)}/GB/mo`
  }
  const what = s.type || 'machine'
  const lead = s.count > 1 ? `${s.count} x ${what}` : what
  return `${lead} at ${money(s.hourly_rate)}/hr, ${s.hours_per_month.toLocaleString('en-US')} hr/mo`
}

/** The starting values for the rate helper on a given service. */
export function defaultSizing(service, existing = null, basis = 'hourly') {
  const kept = normalizeSizing(existing)
  if (kept && (kept.basis || 'hourly') === basis) return kept
  if (basis === 'gb_month') return { basis: 'gb_month', type: '', gb_month_rate: null, tb: null }
  const o = service?.option || {}
  return {
    type: o.own ? '' : (o.type || ''),
    hourly_rate: o.own ? null : (Number(o.hourly_rate) || null),
    hours_per_month: HOURS_PER_MONTH,
    count: 1
  }
}
