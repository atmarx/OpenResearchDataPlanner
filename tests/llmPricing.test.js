import { describe, it, expect, beforeAll } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import {
  cacheEffect, configForRoute, defaultRoute,
  tiersForModel, ratesFor, llmCost, STANDARD_TIER, isLongContext, thinkingTokensFor,
  defaultThinkingLevel, totalRequestsFor, llmLoad, compareModels
} from '../src/lib/llmPricing.js'
import { loadConfigYaml, reader } from './helpers/config.js'

// Real calculators.yaml, so a price-sheet refresh that breaks the processing
// options (a typo'd api_id, a provider key that doesn't match) fails here.
let cfg
let byId

beforeAll(() => {
  cfg = loadConfigYaml('calculators.yaml').calculator_config['llm-api-costs']
  byId = Object.fromEntries(cfg.models.filter(m => m.api_id).map(m => [m.api_id, m]))
})

const ids = (model) => tiersForModel(model, cfg.processing_tiers).map(t => t.id)
const tier = (model, id) => tiersForModel(model, cfg.processing_tiers).find(t => t.id === id)

describe('processing options are filtered by provider (and model)', () => {
  it('Standard is always first and always offered', () => {
    for (const m of cfg.models) expect(ids(m)[0]).toBe('standard')
    expect(tiersForModel(null, cfg.processing_tiers)).toEqual([STANDARD_TIER])
  })

  it('OpenAI 6.x gets Batch, both background windows and Fast; no Flex or Ultrafast', () => {
    expect(ids(byId['gpt-6.3-astra'])).toEqual(['standard', 'batch', 'background-2h', 'background-8h', 'fast'])
  })

  it('background windows: every listed OpenAI model OpenAI names (6.3 Astra, 6.2 Sol, 6.1 Terra, 6 Luna)', () => {
    for (const id of ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']) {
      expect(ids(byId[id]), id).toContain('background-8h')
    }
  })

  it('Anthropic Fast mode only where a per-model price exists', () => {
    // Opus 5.6 Fast is sold only through Google Cloud, not Anthropic's own API
    expect(ids(byId['claude-opus-5-6'])).toEqual(['standard', 'batch'])
    expect(ids(byId['claude-fable-5-2'])).toEqual(['standard', 'batch', 'fast'])
    expect(ids(byId['claude-sonnet-5-6'])).toEqual(['standard', 'batch'])
  })

  it('Google: Batch, Flex, Priority.  DeepSeek: off-peak only', () => {
    expect(ids(byId['gemini-4-carbon'])).toEqual(['standard', 'batch', 'flex', 'priority'])
    expect(ids(byId['deepseek-v4-pro'])).toEqual(['standard', 'off-peak'])
  })

  it('every api_id an option names is a model in the list', () => {
    for (const options of Object.values(cfg.processing_tiers)) {
      for (const t of options) {
        for (const id of [...(t.models || []), ...Object.keys(t.prices || {}), ...Object.keys(t.model_multipliers || {})]) {
          expect(byId[id], `${t.id} names ${id}`).toBeTruthy()
        }
      }
    }
  })

  it('every provider with options has models', () => {
    const providers = new Set(cfg.models.map(m => m.provider))
    for (const p of Object.keys(cfg.processing_tiers)) expect(providers.has(p), p).toBe(true)
  })
})

describe('multiplier math', () => {
  it('Batch halves both rates', () => {
    expect(ratesFor(byId['gpt-6.3-astra'], tier(byId['gpt-6.3-astra'], 'batch'))).toEqual({ input: 4, output: 20 })
  })

  it('background windows: 0.7x and 0.6x', () => {
    const m = byId['gpt-6.2-sol'] // $2 / $10
    const r2 = ratesFor(m, tier(m, 'background-2h'))
    const r8 = ratesFor(m, tier(m, 'background-8h'))
    expect(r2.input).toBeCloseTo(1.4, 9)
    expect(r2.output).toBeCloseTo(7, 9)
    expect(r8.input).toBeCloseTo(1.2, 9)
    expect(r8.output).toBeCloseTo(6, 9)
  })

  it('OpenAI Fast is 2x', () => {
    expect(ratesFor(byId['gpt-6.3-astra'], tier(byId['gpt-6.3-astra'], 'fast'))).toEqual({ input: 16, output: 80 })
  })

  it('Anthropic Fast uses its own per-model prices, not a multiple', () => {
    expect(ratesFor(byId['claude-fable-5-2'], tier(byId['claude-fable-5-2'], 'fast'))).toEqual({ input: 16, output: 80 })
  })

  it('Google Priority 1.8x; DeepSeek off-peak matches the sheet off-peak price', () => {
    const p = ratesFor(byId['gemini-4-carbon'], tier(byId['gemini-4-carbon'], 'priority'))
    expect(p.input).toBeCloseTo(7.2, 9)
    expect(p.output).toBeCloseTo(36, 9)
    const off = ratesFor(byId['deepseek-v4-pro'], tier(byId['deepseek-v4-pro'], 'off-peak'))
    expect(off.input).toBeCloseTo(0.66, 9)
    expect(off.output).toBeCloseTo(1.98, 9)
  })

  it('llmCost: tokens x requests / 1M x rate, Standard by default', () => {
    const m = byId['claude-sonnet-5-6'] // $2 / $10
    const load = { inputTokens: 1000, outputTokens: 500, requests: 300 }
    const std = llmCost(m, load)
    expect(std.input).toBeCloseTo(0.6, 9)   // 300K in x $2/M
    expect(std.output).toBeCloseTo(1.5, 9)  // 150K out x $10/M
    expect(llmCost(m, load, tier(m, 'batch')).total).toBeCloseTo(std.total / 2, 9)
  })
})

describe('long-context rates', () => {
  const astra = () => byId['gpt-6.3-astra'] // $8 / $40; over 272K: $16 / $60

  it('apply to the whole request once input passes the threshold', () => {
    expect(isLongContext(astra(), 272000)).toBe(false)
    expect(isLongContext(astra(), 272001)).toBe(true)
    expect(ratesFor(astra(), STANDARD_TIER, 300000)).toEqual({ input: 16, output: 60 })
    const c = llmCost(astra(), { inputTokens: 300000, outputTokens: 1000, requests: 10 })
    expect(c.longContext).toBe(true)
    expect(c.input).toBeCloseTo(3 * 16, 9)        // 3M in x $16
    expect(c.output).toBeCloseTo(0.01 * 60, 9)    // 10K out x $60
  })

  it('processing multipliers scale the long-context rate', () => {
    expect(ratesFor(astra(), tier(astra(), 'batch'), 300000)).toEqual({ input: 8, output: 30 })
  })

  it('Haiku 5.5 switches at 100K', () => {
    expect(ratesFor(byId['claude-haiku-5-5'], STANDARD_TIER, 100001)).toEqual({ input: 0.5, output: 2.5 })
  })

  it('every long_context block is complete and costs more than the base rate', () => {
    for (const m of cfg.models.filter(x => x.long_context)) {
      const lc = m.long_context
      expect(lc.over > 0 && lc.input > m.input_per_million && lc.output > m.output_per_million, m.label).toBe(true)
    }
  })
})

describe('thinking tokens', () => {
  it('a level is a multiple of the visible output; custom is the user\'s number', () => {
    const levels = cfg.thinking_levels
    expect(thinkingTokensFor(levels, 'none', 500)).toBe(0)
    expect(thinkingTokensFor(levels, 'moderate', 500)).toBe(1000)
    expect(thinkingTokensFor(levels, 'heavy', 500)).toBe(2000)
    expect(thinkingTokensFor(levels, 'custom', 500, 1234)).toBe(1234)
  })

  it('Moderate is the default, and an unknown level falls back to it', () => {
    expect(defaultThinkingLevel(cfg.thinking_levels)).toBe('moderate')
    expect(thinkingTokensFor(cfg.thinking_levels, undefined, 500)).toBe(1000)
  })

  it('bill at the output rate', () => {
    const m = byId['claude-sonnet-5-6'] // $2 / $10
    const c = llmCost(m, { inputTokens: 1000, outputTokens: 500, thinkingTokens: 1000, requests: 1000 })
    expect(c.thinking).toBeCloseTo(10, 9) // 1M thinking x $10
    expect(c.total).toBeCloseTo(2 + 5 + 10, 9)
  })
})

describe('workload', () => {
  it('a fixed job is its total; a daily rate multiplies by the period', () => {
    expect(totalRequestsFor({ workload_mode: 'job', total_requests: 50000 }, cfg.time_periods)).toBe(50000)
    expect(totalRequestsFor({ workload_mode: 'rate', requests_per_day: 10, time_period: 'Monthly' }, cfg.time_periods)).toBe(300)
    expect(totalRequestsFor({ requests_per_day: 10, time_period: 'Grant period (custom)', custom_days: 730 }, cfg.time_periods)).toBe(7300)
  })

  it('llmLoad gathers tokens, thinking and requests from the inputs', () => {
    const load = llmLoad({ input_tokens: 1000, output_tokens: 500, thinking_level: 'light', workload_mode: 'job', total_requests: 20 }, cfg)
    expect(load).toEqual({ inputTokens: 1000, outputTokens: 500, thinkingTokens: 500, requests: 20, repeatTokens: 0, cacheRun: 1 })
  })

  it('no "Per request" period: it read as one day', () => {
    expect(cfg.time_periods.map(p => p.label)).not.toContain('Per request')
  })
})

describe('compare panel', () => {
  const load = { inputTokens: 1000, outputTokens: 500, thinkingTokens: 1000, requests: 10000 }

  it('prices every selectable model, cheapest Standard first', () => {
    const rows = compareModels(cfg.models, cfg.processing_tiers, load)
    expect(rows.length).toBe(cfg.models.filter(m => !m.disabled).length)
    for (let i = 1; i < rows.length; i++) expect(rows[i].standard).toBeGreaterThanOrEqual(rows[i - 1].standard)
  })

  it('a model\'s row matches llmCost, and "if it can wait" is its cheapest waiting option', () => {
    const rows = compareModels(cfg.models, cfg.processing_tiers, load)
    const astra = rows.find(r => r.model.api_id === 'gpt-6.3-astra')
    expect(astra.standard).toBeCloseTo(llmCost(byId['gpt-6.3-astra'], load).total, 9)
    expect(astra.cheapestWait.tier.id).toBe('batch') // 0.5x beats background's 0.6x
    const healthcare = rows.find(r => r.model.api_id === 'gpt-6.3-astra-healthcare')
    expect(healthcare.cheapestWait).toBeNull() // standard_only
  })
})

describe('model list', () => {
  it('current models only: older generations, previews and invitation-only models are out', () => {
    for (const gone of [
      'gpt-6.2-astra', 'gpt-6-astra', 'gpt-5.5', 'gpt-5.4-nano', 'gpt-6-rosalind', 'gpt-6-cyber',
      'gpt-6.2-astra-law', 'claude-mythos-5-2', 'claude-opus-4-8', 'claude-haiku-4-5-20251001',
      'gemini-3.1-pro-preview', 'gemini-4-argon'
    ]) {
      expect(byId[gone], gone).toBeUndefined()
    }
    expect(cfg.models.length).toBeLessThanOrEqual(24)
  })

  it('every model has an api_id and a provider that has options or is fine with Standard', () => {
    for (const m of cfg.models) {
      expect(m.api_id, m.label).toBeTruthy()
      expect(m.provider, m.label).toBeTruthy()
    }
  })

  it('prices_checked and per-model checked dates are real dates, never in the future', () => {
    const today = new Date().toISOString().slice(0, 10)
    expect(cfg.prices_checked).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    for (const d of [cfg.prices_checked, ...cfg.models.map(m => m.checked).filter(Boolean)]) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(d <= today, d).toBe(true)
      expect(d >= cfg.prices_checked, d).toBe(true)
    }
  })

  it('deprecated models carry a shutdown date', () => {
    for (const m of cfg.models.filter(x => x.status === 'deprecated')) {
      expect(m.shutdown, m.label).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it('no model is listed past its shutdown date', () => {
    // Red on the day a model retires, so the row comes out before a grant budgets it.
    const today = new Date().toISOString().slice(0, 10)
    for (const m of cfg.models.filter(x => x.shutdown)) {
      expect(m.shutdown > today, `${m.label} shut down ${m.shutdown}: remove it`).toBe(true)
    }
  })

  it('Healthcare configurations: base price and long-context rate, promo note, Standard only', () => {
    for (const [cfgId, base] of [
      ['gpt-6.3-astra-healthcare', 'gpt-6.3-astra'], ['gpt-6.2-sol-healthcare', 'gpt-6.2-sol']
    ]) {
      const m = byId[cfgId]
      expect(m.input_per_million, cfgId).toBe(byId[base].input_per_million)
      expect(m.output_per_million, cfgId).toBe(byId[base].output_per_million)
      expect(m.long_context, cfgId).toEqual(byId[base].long_context)
      expect(m.price_note, cfgId).toMatch(/2026-12-31/)
      expect(ids(m), cfgId).toEqual(['standard'])
    }
  })

  it('no Ultrafast: it is never recommended, so it is never offered', () => {
    for (const m of cfg.models) expect(ids(m), m.label).not.toContain('ultrafast')
  })

  it('labels and api_ids are unique', () => {
    const labels = cfg.models.map(m => m.label)
    expect(new Set(labels).size).toBe(labels.length)
    const apiIds = cfg.models.map(m => m.api_id)
    expect(new Set(apiIds).size).toBe(apiIds.length)
  })
})

describe('prompt caching', () => {
  const m = { input_per_million: 4, output_per_million: 20, cache: { read: 0.05, write: 1.25, min_tokens: 512 } }
  const load = { inputTokens: 10000, outputTokens: 0, requests: 100, repeatTokens: 8000, cacheRun: 10 }

  it('one write, then reads: worked by hand', () => {
    // per 10 requests the 8,000 cost 1.25 + 9 x 0.05 = 1.7 full sends, not 10
    const c = llmCost(m, load)
    const full = 100 * 10000 / 1e6 * 4
    expect(c.cacheSaving).toBeCloseTo(100 * 8000 / 1e6 * 4 * (1 - 0.17), 9)
    expect(c.input).toBeCloseTo(full - c.cacheSaving, 9)
    expect(c.total).toBeCloseTo(c.input, 9)
  })

  it('nothing repeats unless someone says so: old estimates are unchanged', () => {
    const inputs = { input_tokens: 1000, output_tokens: 500, workload_mode: 'job', total_requests: 50 }
    expect(llmLoad(inputs, cfg)).toMatchObject({ repeatTokens: 0, cacheRun: 1 })
    expect(llmCost(m, { ...load, repeatTokens: 0 }).cacheSaving).toBe(0)
  })

  it('full price when it is too short, sent once, or we have no source', () => {
    const why = (model, over) => { const e = cacheEffect(model, { ...load, ...over }); expect(e.factor).toBe(1); return e.reason }
    expect(why(m, { repeatTokens: 511 })).toBe('short')
    expect(why(m, { cacheRun: 1 })).toBe('single')
    expect(why(m, { requests: 1 })).toBe('single')
    expect(why({ ...m, cache: undefined })).toBe('unsourced')
    expect(why(m, { repeatTokens: 0 })).toBe('none')
  })

  it('a run can be no longer than the job', () => {
    expect(cacheEffect(m, { ...load, requests: 2, cacheRun: 1000 }).factor).toBeCloseTo((1.25 + 0.05) / 2, 9)
  })

  it('follows Batch and the long-context rate', () => {
    const lc = { ...m, long_context: { over: 5000, input: 8, output: 30 } }
    expect(llmCost(lc, load).cacheSaving).toBeCloseTo(2 * llmCost(m, load).cacheSaving, 9)
    expect(llmCost(m, load, { id: 'batch', multiplier: 0.5 }).total).toBeCloseTo(llmCost(m, load).total / 2, 9)
  })

  it('keeps the share between 0 and 100%', () => {
    const at = p => llmLoad({ input_tokens: 1000, repeat_percent: p, cache_run: 5 }, cfg).repeatTokens
    expect([at(-5), at(50), at(250), at('')]).toEqual([0, 500, 1000, 0])
  })

  it("the listed fractions give each provider's own cached price", () => {
    const read = id => byId[id].input_per_million * byId[id].cache.read
    for (const [id, price] of Object.entries({
      'gpt-6.3-astra': 0.40, 'gpt-6.2-sol': 0.10, 'gpt-6.1-terra': 0.05, 'gpt-6-luna': 0.01,
      'claude-fable-5-2': 0.20, 'claude-opus-5-6': 0.20, 'claude-sonnet-5-6': 0.10, 'claude-haiku-5-5': 0.01,
      'gemini-4-carbon': 0.20, 'gemini-4-neon': 0.15, 'gemini-4-hydrogen': 0.075,
      'deepseek-flash': 0.006, 'deepseek-v4-pro': 0.044
    })) expect(read(id), id).toBeCloseTo(price, 3)
    for (const x of cfg.models.filter(x => x.cache)) {
      expect(x.cache.read, x.label).toBeGreaterThan(0)
      expect(x.cache.read, x.label).toBeLessThan(1)
      expect(x.cache.write, x.label).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('where you buy it', () => {
  const on = (id) => configForRoute(cfg, id)
  const model = (route, id) => on(route).models.find(m => m.api_id === id)

  it('direct is the default and is exactly the price list', () => {
    expect(defaultRoute(cfg).id).toBe('direct')
    expect(on('direct').models).toEqual(cfg.models.filter(m => !m.route_only))
    expect(on('direct').processing_tiers).toBe(cfg.processing_tiers)
    // an estimate saved before routes existed, or a route a school removed
    expect(on(undefined).route.id).toBe('direct')
    expect(on('gone').route.id).toBe('direct')
    expect(configForRoute({ models: cfg.models }, 'azure').models).toEqual(on('direct').models)
  })

  it('a school can start everyone on its own contract', () => {
    const theirs = { ...cfg, buy_through: cfg.buy_through.map(r => r.id === 'azure-us' ? { ...r, default: true } : r) }
    expect(configForRoute(theirs, undefined).route.id).toBe('azure-us')
  })

  it("Azure matches Microsoft's meters (Retail Prices API, 2026-12-23)", () => {
    const meters = {
      azure: { 'gpt-6.3-astra': [8, 40], 'gpt-6.2-sol': [2, 10], 'gpt-6.1-terra': [1, 5], 'gpt-6-luna': [0.1, 0.5], 'deepseek-v4-pro': [1.74, 3.48], 'deepseek-flash': [0.3, 1.2], 'grok-4.7': [2, 6], 'kimi-k3.1-pro': [2.3, 11.5], 'mistral-large-4': [0.7, 2.1], 'command-a-plus': [0.8, 3.2], 'mai-thinking-1': [2, 8] },
      'azure-us': { 'gpt-6.3-astra': [8.8, 44], 'gpt-6.2-sol': [2.2, 11], 'gpt-6.1-terra': [1.1, 5.5], 'gpt-6-luna': [0.11, 0.55], 'deepseek-v4-pro': [1.91, 3.83], 'grok-4.7': [2.2, 6.6], 'mistral-large-4': [0.77, 2.31] }
    }
    for (const [route, rows] of Object.entries(meters)) {
      for (const [id, [input, output]] of Object.entries(rows)) {
        expect(model(route, id).input_per_million, `${route} ${id}`).toBeCloseTo(input, 2)
        expect(model(route, id).output_per_million, `${route} ${id}`).toBeCloseTo(output, 2)
      }
    }
    expect(model('azure-us', 'gpt-6.3-astra').long_context).toEqual({ over: 272000, input: 17.6, output: 66 })
    expect(model('azure', 'deepseek-v4-pro').cache.read * 1.74).toBeCloseTo(0.145, 3)
  })

  it('Claude kept in the US is 10% more, and only the two models that run inside Azure', () => {
    const claude = on('azure-us').models.filter(m => m.provider === 'Anthropic').map(m => m.api_id)
    expect(claude).toEqual(['claude-sonnet-5-6', 'claude-haiku-5-5'])
    expect(model('azure-us', 'claude-haiku-5-5').long_context).toEqual({ over: 100000, input: 0.55, output: 2.75 })
    for (const id of ['claude-opus-5-6', 'claude-fable-5-2']) expect(model('azure', id).route_note).toMatch(/leaves Azure/)
  })

  it("no Gemini or Healthcare models on Azure, and none of the providers' own discounts", () => {
    for (const route of ['azure', 'azure-us']) {
      const { models, processing_tiers } = on(route)
      expect(models.filter(m => m.provider === 'Google' || /healthcare/.test(m.api_id))).toEqual([])
      for (const m of models) {
        const offered = tiersForModel(m, processing_tiers).map(t => t.id)
        const flex = route === 'azure' && ['gpt-6.2-sol', 'gpt-6-luna'].includes(m.api_id)
        expect(offered, `${route} ${m.api_id}`).toEqual(flex ? ['standard', 'flex'] : ['standard'])
      }
    }
  })

  it('never changes the config it was given', () => {
    const before = JSON.stringify(cfg)
    for (const r of cfg.buy_through) on(r.id)
    expect(JSON.stringify(cfg)).toBe(before)
  })

  it('a route_only model is sold somewhere, and never direct', () => {
    for (const m of cfg.models.filter(m => m.route_only)) {
      expect(cfg.buy_through.some(r => r.models?.[m.api_id]), m.label).toBe(true)
      expect(model('direct', m.api_id), m.label).toBeUndefined()
    }
  })

  it('every model a route names is in the list', () => {
    for (const r of cfg.buy_through) for (const id of Object.keys(r.models || {})) expect(byId[id], `${r.id} ${id}`).toBeTruthy()
  })
})
