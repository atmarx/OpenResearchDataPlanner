// When was each AI guide last checked against its sources?  Pure logic.
//
// Each guide in config/ai-guidance/catalog.yaml can carry `reviewed: "YYYY-MM"`.
// Regulations, publisher policies and model names drift, so a guide nobody has
// re-checked in a while is probably out of date somewhere.  build-config lists
// the guides past `review_window_months` (6 by default; 0 turns it off).
//
// It warns and never blocks.  The base's dates record when the project last
// checked its generic guidance.  A school that checks a guide against its own
// policy sets that guide's `reviewed` in its layer, so the date is its own.

import { catalogSections, guideRoute } from './navigation.js'

export const DEFAULT_REVIEW_WINDOW_MONTHS = 6
export const REVIEWED_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/** The catalog's review window in months.  0 means "don't check". */
export function reviewWindow(config) {
  const w = config?.aiGuidance?.catalog?.review_window_months
  return w == null ? DEFAULT_REVIEW_WINDOW_MONTHS : Number(w)
}

/** Whole calendar months from "YYYY-MM" to `today` (a Date). */
export function monthsSince(reviewed, today = new Date()) {
  const [y, m] = String(reviewed).split('-').map(Number)
  return (today.getFullYear() - y) * 12 + (today.getMonth() + 1 - m)
}

/**
 * Guides due for a re-check.
 * Returns { window, stale: [{ route, title, reviewed, months }], unreviewed: [{ route, title }] }.
 * A guide is stale once `window` or more months have passed since `reviewed`.
 */
export function staleGuides(config, today = new Date()) {
  const window = reviewWindow(config)
  const out = { window, stale: [], unreviewed: [] }
  if (!(window > 0)) return out
  for (const s of catalogSections(config)) {
    for (const g of s?.guides || []) {
      if (!g?.id) continue
      const entry = { route: guideRoute(s, g), title: g.title || g.id }
      if (g.reviewed == null || !REVIEWED_PATTERN.test(String(g.reviewed))) {
        out.unreviewed.push(entry)
        continue
      }
      const months = monthsSince(g.reviewed, today)
      if (months >= window) out.stale.push({ ...entry, reviewed: String(g.reviewed), months })
    }
  }
  out.stale.sort((a, b) => b.months - a.months)
  return out
}

/** The build's warning text, or '' when nothing is due. */
export function staleGuidesMessage(result) {
  const { window, stale, unreviewed } = result
  if (!stale.length && !unreviewed.length) return ''
  const lines = []
  if (stale.length) {
    lines.push(`AI guides not reviewed in ${window}+ months:`)
    for (const g of stale) lines.push(`    ${g.route}  ${g.title}: last reviewed ${g.reviewed} (${g.months} months ago)`)
  }
  if (unreviewed.length) {
    lines.push('AI guides with no "reviewed" date:')
    for (const g of unreviewed) lines.push(`    ${g.route}  ${g.title}`)
  }
  lines.push('  Check each against its sources, then set its `reviewed: "YYYY-MM"` in ai-guidance/catalog.yaml')
  lines.push('  (in your layer, if you have one).  review_window_months: 0 turns this check off.  It never fails the build.')
  return lines.join('\n')
}
