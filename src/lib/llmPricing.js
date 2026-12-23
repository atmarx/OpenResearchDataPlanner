/**
 * LLM API pricing: per-token cost, long-context rates, thinking tokens, and
 * processing options (Batch, Flex, Fast, off-peak, ...). Pure, so tests run it
 * against the real calculators.yaml.
 *
 * Standard is always the budget figure — this planner budgets at the rate you
 * can defend (see the "Could this cost less if it waited?" explainer). Other
 * options are shown as what the same workload WOULD cost, never budgeted.
 *
 * Config (calculators.yaml → llm-api-costs):
 *   models[]: { label, api_id, provider, input_per_million, output_per_million,
 *               long_context?: { over, input, output }, ... }
 *     long_context — a request with more than `over` input tokens bills at
 *                    these rates for the whole request (OpenAI's 272K rule)
 *     cache — { read, write, min_tokens?, opt_in? }: what sending the same
 *                    text again costs, as fractions of the input rate.  `read`
 *                    is a repeat, `write` the first send (1.25 = 25% extra).
 *                    Fractions, so they follow the long-context and Batch rates
 *                    the way every provider's own price list does.  Left out
 *                    where no source gives the figures: no saving is counted.
 *   processing_tiers: { <Provider>: [ { id, label, multiplier?, model_multipliers?,
 *                                       prices?, models?, waits?, note? } ] }
 *     multiplier         — scales the model's rates (long-context ones included)
 *     model_multipliers  — per-api_id override of multiplier
 *     prices             — per-api_id absolute { input, output } rates (Anthropic
 *                          Fast is priced per model, not as a multiple)
 *     models             — api_ids the option exists for; omitted = every model
 *                          of that provider
 *     waits              — true for options where the work waits (Batch, Flex,
 *                          off-peak); drives the "nobody's waiting" hint
 *   thinking_levels: [ { id, label, multiplier?, default? } ] — hidden reasoning
 *     tokens as a multiple of the visible output; id "custom" takes a number
 *   buy_through: [ { id, label, note?, checked?, default?, multiplier?, models?,
 *                    processing_tiers? } ] — where the school buys the model
 *     (direct, Azure, ...).  See configForRoute: it hands back a price list and
 *     options for one route, and everything else here works on that.
 *   A model with standard_only: true gets Standard and nothing else — for
 *   models whose processing options no source covers (OpenAI's Healthcare
 *   configurations).
 */

export const STANDARD_TIER = Object.freeze({
  id: 'standard',
  label: 'Standard',
  multiplier: 1,
  waits: false
})

const DIRECT = Object.freeze({ id: 'direct', label: 'Straight from the provider' })
// 8 × 1.1 is 8.8, not 8.800000000000001
const tidy = (n) => Math.round(n * 1e6) / 1e6

/** The route a fresh calculator starts on: the one marked default, else the first. */
export function defaultRoute(cfg) {
  const routes = cfg?.buy_through || []
  return routes.find(r => r.default) || routes[0] || DIRECT
}

/**
 * The price list and processing options as sold through one route.
 * A route with no `models` sells everything but the route_only ones.
 * @returns {{ route, models, processing_tiers }} models the route doesn't sell
 *   are left out; the rest carry the route's prices, and its `route_note`
 */
export function configForRoute(cfg, routeId) {
  const route = (cfg?.buy_through || []).find(r => r.id === routeId) || defaultRoute(cfg)
  const by = route.multiplier ?? 1
  const models = (cfg?.models || [])
    .filter(m => route.models ? route.models[m.api_id] !== undefined : !m.route_only)
    .map(m => {
      const { note, ...own } = route.models?.[m.api_id] || {}
      const merged = { ...m, ...own }
      if (own.cache) merged.cache = { ...m.cache, ...own.cache }
      if (note) merged.route_note = note
      merged.input_per_million = tidy(merged.input_per_million * by)
      merged.output_per_million = tidy(merged.output_per_million * by)
      if (merged.long_context) {
        const lc = merged.long_context
        merged.long_context = { ...lc, input: tidy(lc.input * by), output: tidy(lc.output * by) }
      }
      return merged
    })
  return { route, models, processing_tiers: route.processing_tiers || cfg?.processing_tiers || {} }
}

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

/** Is a request with this many input tokens billed at the long-context rate? */
export function isLongContext(model, inputTokens = 0) {
  const lc = model?.long_context
  return !!lc && inputTokens > lc.over
}

/**
 * Per-million input/output rates for a model under a processing option.
 * `inputTokens` (per request) picks the long-context rate where one applies.
 */
export function ratesFor(model, tier = STANDARD_TIER, inputTokens = 0) {
  const long = isLongContext(model, inputTokens)
  const base = long
    ? { input: model.long_context.input, output: model.long_context.output }
    : { input: model.input_per_million, output: model.output_per_million }
  if (!tier || tier.id === 'standard') return base
  const priced = tier.prices?.[model.api_id]
  if (priced) return { input: priced.input, output: priced.output }
  const m = tier.model_multipliers?.[model.api_id] ?? tier.multiplier ?? 1
  return { input: base.input * m, output: base.output * m }
}

/**
 * Hidden thinking tokens per request: the chosen level's multiple of the
 * visible output, or the user's own number for "custom".
 */
export function thinkingTokensFor(levels = [], levelId, outputTokens = 0, customTokens = 0) {
  if (levelId === 'custom') return Math.max(0, Number(customTokens) || 0)
  const level = levels.find(l => l.id === levelId) || levels.find(l => l.default)
  return Math.round((level?.multiplier || 0) * outputTokens)
}

/** The level a fresh calculator starts on (the one marked default). */
export function defaultThinkingLevel(levels = []) {
  return (levels.find(l => l.default) || levels[0])?.id || 'none'
}

/**
 * What caching does to the repeated part of the input on this model.
 * In each run of requests sent close together, the first writes the cache and
 * the rest read it, so the repeated part averages (write + (run - 1) × read) / run
 * of the input rate.
 * @returns {{ factor: number, reason: null|'none'|'unsourced'|'short'|'single' }}
 *   factor 1 = full price; `reason` says why there's no saving
 */
export function cacheEffect(model, { repeatTokens = 0, cacheRun = 1, requests = 0 } = {}) {
  if (!(repeatTokens > 0)) return { factor: 1, reason: 'none' }
  const c = model?.cache
  if (!c) return { factor: 1, reason: 'unsourced' }
  if (repeatTokens < (c.min_tokens || 0)) return { factor: 1, reason: 'short' }
  const run = Math.min(Math.max(1, cacheRun), Math.max(1, requests))
  const factor = (c.write + (run - 1) * c.read) / run
  // One request, or a write that never pays back: you'd leave caching off.
  return factor < 1 ? { factor, reason: null } : { factor: 1, reason: 'single' }
}

/**
 * Dollar cost of a workload.
 * @param {object} model
 * @param {{ inputTokens, outputTokens, thinkingTokens?, requests, repeatTokens?, cacheRun? }} load
 *   tokens per request; repeatTokens is the part of inputTokens every request
 *   shares, cacheRun how many requests in a row share it
 * @param {object} [tier] - defaults to Standard
 * Thinking tokens bill at the output rate.
 */
export function llmCost(model, load, tier = STANDARD_TIER) {
  const { inputTokens = 0, outputTokens = 0, thinkingTokens = 0, requests = 0, repeatTokens = 0 } = load
  const r = ratesFor(model, tier, inputTokens)
  const cache = cacheEffect(model, load)
  const cacheSaving = (repeatTokens * requests / 1e6) * r.input * (1 - cache.factor)
  const input = (inputTokens * requests / 1e6) * r.input - cacheSaving
  const output = (outputTokens * requests / 1e6) * r.output
  const thinking = (thinkingTokens * requests / 1e6) * r.output
  return {
    input,
    output,
    thinking,
    total: input + output + thinking,
    rates: r,
    cacheSaving,
    cacheReason: cache.reason,
    longContext: isLongContext(model, inputTokens)
  }
}

/**
 * The same workload priced on every selectable model, cheapest Standard first.
 * Each row: { model, standard, cheapestWait: { tier, total } | null }.
 * cheapestWait is the lowest-cost option where the work waits (Batch, Flex,
 * off-peak, background), shown for comparison only.
 */
export function compareModels(models = [], processingTiers = {}, load) {
  return models
    .filter(m => !m.disabled)
    .map(model => {
      const standard = llmCost(model, load).total
      let cheapestWait = null
      for (const tier of tiersForModel(model, processingTiers)) {
        if (!tier.waits) continue
        const total = llmCost(model, load, tier).total
        if (!cheapestWait || total < cheapestWait.total) cheapestWait = { tier, total }
      }
      return { model, standard, cheapestWait }
    })
    .sort((a, b) => a.standard - b.standard)
}

/** Total requests for the workload: a fixed job, or a daily rate over a period. */
export function totalRequestsFor(inputs, timePeriods = []) {
  if (inputs.workload_mode === 'job') return Math.max(0, Number(inputs.total_requests) || 0)
  const period = timePeriods.find(p => p.label === inputs.time_period)
  let days = period?.multiplier || 1
  if (period?.multiplier === 0) days = inputs.custom_days || 365
  return (inputs.requests_per_day || 1) * days
}

/**
 * The workload the calculator's inputs describe, per request plus the total
 * request count: { inputTokens, outputTokens, thinkingTokens, requests,
 * repeatTokens, cacheRun }.
 * useCalculator budgets from it and the compare panel prices it on every model,
 * so the two can't disagree.
 */
export function llmLoad(inputs, cfg = {}) {
  const inputTokens = inputs.input_tokens || 0
  const outputTokens = inputs.output_tokens || 0
  return {
    inputTokens,
    outputTokens,
    thinkingTokens: thinkingTokensFor(cfg.thinking_levels, inputs.thinking_level, outputTokens, inputs.thinking_tokens),
    requests: totalRequestsFor(inputs, cfg.time_periods),
    repeatTokens: Math.round(inputTokens * Math.min(100, Math.max(0, Number(inputs.repeat_percent) || 0)) / 100),
    cacheRun: Math.max(1, Math.floor(Number(inputs.cache_run) || 1))
  }
}
