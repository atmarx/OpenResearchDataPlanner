/**
 * Which service a Help Me Estimate calculator's result lands on in the slate.
 *
 * Default per calculator category (enabled_calculators in calculators.yaml),
 * from calculators.yaml default_targets — the base ships none, since they
 * name your services; a layer sets them.  A calculator overrides its
 * category's default with calculator_config.<id>.target_services.default.
 * Slugs must exist in services.yaml and match the calculator's output unit
 * (storage → TB, cpu → SU, gpu → GPU-hours) — build-config validates the
 * first.  With no target, the calculator still estimates but can't add its
 * result to the slate ('api' is that way by design: its result is dollars
 * over a period, and no service is priced that way).
 *
 * Shared by useCalculator and scripts/build-config.js, so keep it pure.
 */

/**
 * @param {object|null} calcConfig - calculator_config.<id>
 * @param {string|null} category   - the calculator's enabled_calculators group
 * @param {object|null} defaults   - calculators.default_targets
 * @returns {string|null} service slug, or null when nothing is configured
 */
export function resolveCalculatorTarget(calcConfig, category, defaults = null) {
  return calcConfig?.target_services?.default || defaults?.[category] || null
}
