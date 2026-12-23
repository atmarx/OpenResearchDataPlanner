// What the services page and its detail modal say about one service, from
// config — pure, no Vue.  services.yaml says what a service is and costs;
// mappings.yaml says where (which data tier) it may be used and on what terms.

/** mappings indexed "service-tier" → mapping. */
export function indexMappings(mappings = []) {
  const index = {}
  for (const m of mappings) index[`${m.service}-${m.tier}`] = m
  return index
}

const APPROVAL = {
  automatic: { status: 'available', label: 'Available' },
  review: { status: 'review', label: 'Requires review' },
  consultation: { status: 'consultation', label: 'Consultation required' }
}

/** Can this service be used at this tier, and on what terms? */
export function availabilityFor(serviceSlug, tierSlug, index) {
  const mapping = index[`${serviceSlug}-${tierSlug}`]
  if (!mapping) return { status: 'unavailable', label: 'Not available', mapping: null }
  return { ...(APPROVAL[mapping.approval] || APPROVAL.automatic), mapping }
}

/**
 * Compliance facts from the L3/L4 (high/restricted) mappings.  Merges both
 * tiers: a BAA in place at either counts, and when both list a timeline the
 * restricted one wins (it's last).
 */
export function complianceFor(serviceSlug, index) {
  const ms = ['high', 'restricted']
    .map(tier => index[`${serviceSlug}-${tier}`])
    .filter(m => m?.compliance)
  if (!ms.length) return null

  const baa = ms.find(m => m.compliance.baa_status === 'in_place')
  const timelines = ms.map(m => m.compliance.timeline).filter(Boolean)
  return {
    hasBaa: !!baa,
    baaReference: baa?.compliance.baa_reference || null,
    frameworks: [...new Set(ms.flatMap(m => m.compliance.frameworks || []))],
    training: [...new Set(ms.flatMap(m => m.compliance.training_required || []))],
    timeline: timelines[timelines.length - 1] || null,
    auditLogging: ms.some(m => m.compliance.audit_logging),
    encryption: ms.find(m => m.compliance.encryption)?.compliance.encryption || null
  }
}

const money = (n) => {
  const v = Number(n) || 0
  return v === 0 ? 'Free' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 4 })
}

// "Service Unit" → "service unit", "GPU Hour" → "GPU hour": lower-case the
// Title-Case words, keep the acronyms.
function unitWords(label) {
  return String(label).split(' ').map(w => /^[A-Z][a-z]/.test(w) ? w.toLowerCase() : w).join(' ')
}

const BILLING = { month: 'Billed monthly', year: 'Billed yearly', 'one-time': 'One-time' }

/** What a quantity covers, written after its unit: "TB /month", "hours over the whole grant". */
export function quantityPeriod(costModel) {
  if (costModel?.billing_period === 'one-time') return 'over the whole grant'
  return costModel?.billing_period === 'year' ? '/year' : '/month'
}

/**
 * The price, in words: a headline ("$0.08 per service unit"), how it's
 * billed, and for tiered pricing one row per volume band.
 */
export function priceSummary(costModel) {
  const cm = costModel || {}
  const unit = unitWords(cm.unit_label || cm.unit || 'unit')
  const billing = BILLING[cm.billing_period] || null
  const note = cm.note || cm.unit_description || null
  if (cm.type === 'consultation') {
    return { headline: 'Priced by consultation', billing: null, rows: [], note }
  }
  if (cm.type === 'tiered' && Array.isArray(cm.tiers) && cm.tiers.length) {
    let from = 0
    const rows = cm.tiers.map(t => {
      const range = t.up_to == null
        ? `${from.toLocaleString('en-US')}+`
        : `${from.toLocaleString('en-US')}–${Number(t.up_to).toLocaleString('en-US')}`
      from = t.up_to
      return { label: t.label || range, range, price: `${money(t.price)} per ${unit}` }
    })
    // Tiers are volume discounts, cheapest last.
    return { headline: `From ${money(cm.tiers[cm.tiers.length - 1].price)} per ${unit}`, billing, rows, note }
  }
  // Pass-through services budget in dollars: the provider's bill, at cost.
  if (cm.unit === 'USD') {
    return { headline: 'Billed at cost', billing, rows: [], note }
  }
  const price = Number(cm.price) || 0
  return { headline: price === 0 ? 'Free' : `${money(price)} per ${unit}`, billing: price === 0 ? null : billing, rows: [], note }
}

/** The category's comparison features, filled in with this service's values. */
export function featuresFor(service, category) {
  const values = service?.comparison_features || {}
  return (category?.comparison_features || [])
    .filter(f => values[f.key])
    .map(f => ({ key: f.key, label: f.label, description: f.description, value: values[f.key].value, detail: values[f.key].detail || null }))
}
