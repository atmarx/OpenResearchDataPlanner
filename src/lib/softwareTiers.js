// Tier limits on licensed software (software.yaml `tier_restrictions`).
//
// A limit names a tier by slug ("medium") or short name ("L2"); both resolve
// to the tier's sort_order, so the catalog can keep showing "≤L2" while the
// wizard compares real tiers.  An unknown name resolves to null and limits
// nothing (the config build reports it).

export function resolveTierOrder(ref, tiers = []) {
  if (ref == null || ref === '') return null
  const key = String(ref).toLowerCase()
  const tier = tiers.find(t =>
    t.slug?.toLowerCase() === key || t.short_name?.toLowerCase() === key
  )
  return tier ? tier.sort_order : null
}

// Is this software allowed for a plan at `tierSlug`?
// Returns { allowed: true } or { allowed: false, reason, notes }.
export function softwareTierCheck(software, tierSlug, tiers = []) {
  const limits = software?.tier_restrictions
  const tier = tiers.find(t => t.slug === tierSlug)
  if (!limits || !tier) return { allowed: true }

  const max = resolveTierOrder(limits.max_tier, tiers)
  const min = resolveTierOrder(limits.min_tier, tiers)
  const notes = limits.notes || ''

  if (max != null && tier.sort_order > max) {
    return { allowed: false, reason: 'above_max', notes }
  }
  if (min != null && tier.sort_order < min) {
    return { allowed: false, reason: 'below_min', notes }
  }
  return { allowed: true }
}
