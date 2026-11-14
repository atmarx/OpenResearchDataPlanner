/**
 * Tier changes and wizard-step bookkeeping, kept pure so tests can run them
 * without Pinia or a browser.
 *
 * Rule: moving around the wizard never deletes anything. The only choice that
 * invalidates downstream selections is the tier, and it only invalidates what
 * the new tier doesn't offer: services with no mappings.yaml row for it, and
 * retention schedules whose applies_to_tiers doesn't list it. Software isn't
 * tier-scoped, the grant period is just a cost multiplier — both survive.
 */

/** Federal-grant floor on retention (2 CFR 200.334), matches RetentionStep. */
export const MIN_RETENTION_YEARS = 3

/**
 * Work out what switching to `newTier` would remove from `session`.
 *
 * @param {object} session         sessionStore.session
 * @param {string} newTier         tier slug being chosen
 * @param {Array}  mappings        config.mappings ({ service, tier } rows)
 * @param {Array}  schedules       config.retention.schedules
 * @returns {{ services: string[], schedules: string[], longestYears: number }}
 *   services/schedules = slugs that would be dropped; longestYears = retention
 *   years the surviving schedules imply.
 */
export function planTierChange(session, newTier, mappings = [], schedules = []) {
  const offered = new Set(
    mappings.filter(m => m.tier === newTier).map(m => m.service)
  )
  const services = (session.selected_services || [])
    .map(s => s.service_slug)
    .filter(slug => !offered.has(slug))

  const scheduleBySlug = Object.fromEntries(schedules.map(s => [s.slug, s]))
  const current = session.retention?.schedules || []
  const removed = current.filter(slug => {
    const s = scheduleBySlug[slug]
    return !s || !(s.applies_to_tiers || []).includes(newTier)
  })
  const kept = current.filter(slug => !removed.includes(slug))
  const longestYears = Math.max(
    MIN_RETENTION_YEARS,
    ...kept.map(slug => scheduleBySlug[slug]?.years || 0)
  )

  return { services, schedules: removed, longestYears }
}

/** True when a plan would remove anything the researcher picked. */
export function planRemovesSomething(plan) {
  return plan.services.length > 0 || plan.schedules.length > 0
}

/**
 * Map a (possibly stale) step id onto one the current flow actually has. A
 * persisted session or an outside entry point (the tier questionnaire) can
 * leave current_step pointing at a step the tier's flow doesn't include —
 * e.g. 'grant-period' under a restricted tier, whose flow is
 * welcome → tier-select → consultation. Without this the stepper shows no
 * current step and Continue jumps to Welcome (index -1 + 1).
 *
 * @param {string}   stepId     the step the session thinks it's on
 * @param {string[]} activeIds  ids of the current flow, in order
 * @param {string[]} allIds     ids of the full non-restricted flow, in order
 * @returns {string} a step id that is in activeIds
 */
export function resolveStep(stepId, activeIds, allIds) {
  if (activeIds.includes(stepId)) return stepId
  // Restricted flow: anything past tier-select belongs to the consultation.
  if (activeIds.includes('consultation')) {
    const pos = allIds.indexOf(stepId)
    const tierPos = allIds.indexOf('tier-select')
    return pos > tierPos ? 'consultation' : activeIds[0]
  }
  // Left the restricted flow (or skipped retention): walk back to the
  // nearest step this flow has.
  if (stepId === 'consultation') return 'tier-select'
  for (let i = allIds.indexOf(stepId); i >= 0; i--) {
    if (activeIds.includes(allIds[i])) return allIds[i]
  }
  return activeIds[0]
}
