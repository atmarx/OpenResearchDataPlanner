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

/**
 * The cost_model.unit each calculator category's result is counted in.  'api'
 * isn't here: its result is dollars over a period, which no service is priced in.
 */
export const CATEGORY_UNITS = { storage: 'TB', cpu: 'SU', gpu: 'GPU-hour' }

/**
 * The enabled calculators whose result can fill in a service's estimate, in
 * config order: those whose category counts in the unit the service is priced
 * in.  Exact match, so "TB transferred" doesn't get a storage-size calculator.
 *
 * @param {object|null} service     - services.yaml entry
 * @param {object|null} calculators - config.calculators
 * @returns {Array<{ id, name, description, icon }>}
 */
export function calculatorsForService(service, calculators) {
  const unit = service?.cost_model?.unit
  const category = Object.keys(CATEGORY_UNITS).find(c => CATEGORY_UNITS[c] === unit)
  if (!category) return []
  return (calculators?.enabled_calculators?.[category] || [])
    .map(id => ({ id, ...calculators.calculator_config?.[id] }))
    .filter(c => c.name)
    .map(({ id, name, description, icon }) => ({ id, name, description, icon }))
}

/**
 * How often the work a compute calculator sized gets done.  Its result is a
 * total for the job (all the samples, all the runs), but services are budgeted
 * per month and multiplied by the grant's length, so the total has to be
 * spread first.  Without this, a one-time job on a 3-year grant was budgeted
 * 36 times.
 */
export const USAGE_PERIODS = [
  { id: 'grant', label: 'Once during the grant' },
  { id: 'year', label: 'Every year' },
  { id: 'month', label: 'Every month' }
]

/** Storage is a size held all along; only compute results are a total to spread. */
export function needsUsagePeriod(category) {
  return category === 'cpu' || category === 'gpu'
}

/**
 * The per-month quantity to budget for a calculator's result.  Rounds up, to
 * the calculator's own precision (whole SU, tenths of a GPU-hour).
 */
export function monthlyQuantity(result, category, period, grantMonths) {
  const total = Number(result) || 0
  if (!needsUsagePeriod(category)) return total
  const months = period === 'month' ? 1 : period === 'year' ? 12 : Math.max(1, Number(grantMonths) || 1)
  const step = category === 'gpu' ? 10 : 1
  // toFixed first, so 45.0000000001 doesn't round up a whole step.
  return Math.ceil(Number(((total / months) * step).toFixed(6))) / step
}
