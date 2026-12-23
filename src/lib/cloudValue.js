/**
 * What a campus-run service would list for on a commercial cloud.  Pure.
 *
 * Config: cloud-prices.yaml holds the reference prices; a service points at
 * them with
 *
 *   cloud_equivalent:
 *     per: "month, if you use all of it"    # optional; else the price's own
 *     items:
 *       - { price: gpu-a100-hour, quantity: 100 }   # quantity defaults to 1
 *
 * `items` is what ONE unit of the service amounts to in cloud terms.  Where the
 * service isn't sold by anything a cloud also sells (a Kubernetes namespace),
 * `for_scale: true` shows the price of one thing inside it instead, and only
 * compares when ours is free.
 *
 * This is a yardstick for the researcher, never a budget figure: nothing here
 * goes into a total, an export or a DMP.  Funders restrict putting a dollar
 * value on campus resources in a proposal (see docs/COST-VALUE-MODEL.md, A1).
 */

/** Round down to two significant figures: 3.673 → 3.6, 102.2 → 100. */
export function roundDown(n) {
  if (!(n > 0)) return 0
  const digits = 1 - Math.floor(Math.log10(n))
  // toPrecision first, so 0.056 stored as 0.05599999 doesn't become 0.055
  const scaled = Number((n * 10 ** digits).toPrecision(12))
  return Number((Math.floor(scaled) / 10 ** digits).toFixed(Math.max(0, digits)))
}

/** $1.70, $0.022, $23 — cents when there's a fraction, more only below a dime. */
export function formatPrice(n) {
  if (n >= 10 || Number.isInteger(n)) return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 })
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
}

/** The lowest and highest unit price a service charges, or null if unpriced. */
function ownRange(costModel) {
  if (costModel?.type === 'tiered') {
    const p = (costModel.tiers || []).map(t => Number(t.price) || 0)
    return p.length ? { min: Math.min(...p), max: Math.max(...p) } : null
  }
  if (costModel?.type === 'unit') {
    const p = Number(costModel.price) || 0
    return { min: p, max: p }
  }
  return null
}

/** One plain sentence: how the cloud's price compares with ours. */
function compare(low, high, own) {
  if (!own) return null
  if (own.max === 0) return 'You pay nothing for it here.'
  const times = Math.floor(low / own.max)
  if (times >= 3) return `That's at least ${times} times the price here.`
  if (times === 2) return "That's at least twice the price here."
  if (low > own.max) return "That's more than the price here."
  if (high < own.min) return "That's less than the price here."
  return "That's about the same as the price here."
}

/**
 * @param {object} service - full service config
 * @param {Array}  prices  - config.cloud_prices
 * @returns {null | { range, per, comparison, items: Array, excludes: string[], asOf }}
 */
export function cloudValue(service, prices = []) {
  const eq = service?.cloud_equivalent
  if (!eq?.items?.length) return null

  const items = []
  for (const it of eq.items) {
    const ref = (prices || []).find(p => p.slug === it.price)
    if (!ref?.providers?.length) return null   // half a comparison is a wrong one
    items.push({
      quantity: it.quantity ?? 1,
      ref,
      low: Math.min(...ref.providers.map(p => p.low)),
      high: Math.max(...ref.providers.map(p => p.high))
    })
  }

  const low = items.reduce((s, i) => s + i.low * i.quantity, 0)
  const high = items.reduce((s, i) => s + i.high * i.quantity, 0)
  const [lo, hi] = [formatPrice(roundDown(low)), formatPrice(roundDown(high))]
  return {
    low,
    high,
    range: lo === hi ? lo : `${lo} to ${hi}`,
    per: eq.per || items[0].ref.per,
    forScale: eq.for_scale ? items[0].ref.name : null,
    comparison: eq.for_scale && ownRange(service.cost_model)?.max !== 0
      ? null
      : compare(low, high, ownRange(service.cost_model)),
    items: items.map(i => ({
      slug: i.ref.slug,
      name: i.ref.name,
      per: i.ref.per,
      quantity: i.quantity,
      lowBasis: i.ref.low_basis,
      highBasis: i.ref.high_basis,
      providers: i.ref.providers.map(p => ({ name: p.name, what: p.what, url: p.url, price: p.low === p.high ? formatUnit(p.low) : `${formatUnit(p.low)} to ${formatUnit(p.high)}` }))
    })),
    excludes: [...new Set(items.map(i => i.ref.excludes).filter(Boolean))],
    // The oldest check date: the comparison is only as fresh as its stalest part.
    asOf: items.map(i => i.ref.as_of).filter(Boolean).sort()[0] || null
  }
}

// The working shows the provider's own figure, not our rounded-down one:
// cents, or four places where cents would say nothing (a core hour).
function formatUnit(n) {
  const places = n < 0.1 ? 4 : 2
  return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places })
}
