/**
 * LLM API pricing: per-token cost and processing options (Batch, Flex, Fast,
 * off-peak, ...). Pure, so tests run it against the real calculators.yaml.
 *
 * Standard is always the budget figure — this planner budgets at the rate you
 * can defend (see the "Could this cost less if it waited?" explainer). Other
 * options are shown as what the same workload WOULD cost, never budgeted.
 *
 * Config (calculators.yaml → llm-api-costs):
 *   models[]: { label, api_id, provider, input_per_million, output_per_million, ... }
 *   processing_tiers: { <Provider>: [ { id, label, multiplier?, model_multipliers?,
 *                                       prices?, models?, waits?, note? } ] }
 *     multiplier         — scales Standard input and output rates
 *     model_multipliers  — per-api_id override of multiplier (gpt-5.5 Fast is 2.5x)
 *     prices             — per-api_id absolute { input, output } rates (Anthropic
 *                          Fast is priced per model, not as a multiple)
 *     models             — api_ids the option exists for; omitted = every model
 *                          of that provider
 *     waits              — true for options where the work waits (Batch, Flex,
 *                          off-peak); drives the "nobody's waiting" hint
 *   A model with standard_only: true gets Standard and nothing else — for
 *   models whose processing options no source covers (OpenAI's specialized
 *   Healthcare / Law / Rosalind / Cyber models).
 */

export const STANDARD_TIER = Object.freeze({
  id: 'standard',
  label: 'Standard',
  multiplier: 1,
  waits: false
})

/** Does this option exist for this model? Price-listed options need a price. */
function offeredFor(tier, model) {
  if (tier.prices) return !!tier.prices[model.api_id]
  if (Array.isArray(tier.models)) return tier.models.includes(model.api_id)
  return true
}

/**
 * Processing options for one model: Standard first, then whatever the model's
 * provider offers for it. A provider with no entry offers Standard only.
 */
export function tiersForModel(model, processingTiers = {}) {
  if (!model || model.standard_only) return [STANDARD_TIER]
  const offered = (processingTiers?.[model.provider] || []).filter(t => offeredFor(t, model))
  return [STANDARD_TIER, ...offered]
}

/** Per-million input/output rates for a model under a processing option. */
export function ratesFor(model, tier = STANDARD_TIER) {
  const base = { input: model.input_per_million, output: model.output_per_million }
  if (!tier || tier.id === 'standard') return base
  const priced = tier.prices?.[model.api_id]
  if (priced) return { input: priced.input, output: priced.output }
  const m = tier.model_multipliers?.[model.api_id] ?? tier.multiplier ?? 1
  return { input: base.input * m, output: base.output * m }
}

/**
 * Dollar cost of a workload.
 * @param {object} model
 * @param {{ inputTokens: number, outputTokens: number, requests: number }} load
 * @param {object} [tier] - defaults to Standard
 */
export function llmCost(model, { inputTokens = 0, outputTokens = 0, requests = 0 }, tier = STANDARD_TIER) {
  const r = ratesFor(model, tier)
  const input = (inputTokens * requests / 1e6) * r.input
  const output = (outputTokens * requests / 1e6) * r.output
  return { input, output, total: input + output, rates: r }
}
