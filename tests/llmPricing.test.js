import { describe, it, expect, beforeAll } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { tiersForModel, ratesFor, llmCost, STANDARD_TIER } from '../src/lib/llmPricing.js'

// Real calculators.yaml, so a price-sheet refresh that breaks the processing
// options (a typo'd api_id, a provider key that doesn't match) fails here.
let cfg
let byId

beforeAll(() => {
  const file = path.resolve(__dirname, '..', 'config', 'calculators.yaml')
  cfg = yaml.load(fs.readFileSync(file, 'utf8')).calculator_config['llm-api-costs']
  byId = Object.fromEntries(cfg.models.filter(m => m.api_id).map(m => [m.api_id, m]))
})

const ids = (model) => tiersForModel(model, cfg.processing_tiers).map(t => t.id)
const tier = (model, id) => tiersForModel(model, cfg.processing_tiers).find(t => t.id === id)

describe('processing options are filtered by provider (and model)', () => {
  it('Standard is always first and always offered', () => {
    for (const m of cfg.models) expect(ids(m)[0]).toBe('standard')
    expect(tiersForModel(null, cfg.processing_tiers)).toEqual([STANDARD_TIER])
  })

  it('OpenAI 6.x gets Batch, both background windows, Fast and Ultrafast; no Flex', () => {
    expect(ids(byId['gpt-6.2-astra'])).toEqual(['standard', 'batch', 'background-2h', 'background-8h', 'fast', 'ultrafast'])
  })

  it('background windows stay on the four models OpenAI lists them for', () => {
    expect(ids(byId['gpt-5.5'])).toEqual(['standard', 'batch', 'fast'])
    expect(ids(byId['gpt-6-astra'])).not.toContain('background-2h')
  })

  it('Anthropic Fast mode only where a per-model price exists', () => {
    expect(ids(byId['claude-opus-5-5'])).toEqual(['standard', 'batch', 'fast'])
    expect(ids(byId['claude-fable-5-2'])).toEqual(['standard', 'batch', 'fast'])
    expect(ids(byId['claude-sonnet-5-5'])).toEqual(['standard', 'batch'])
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
    expect(ratesFor(byId['gpt-6.2-astra'], tier(byId['gpt-6.2-astra'], 'batch'))).toEqual({ input: 4, output: 20 })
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

  it('OpenAI Fast is 2x, but 2.5x on gpt-5.5', () => {
    expect(ratesFor(byId['gpt-6.2-astra'], tier(byId['gpt-6.2-astra'], 'fast'))).toEqual({ input: 16, output: 80 })
    expect(ratesFor(byId['gpt-5.5'], tier(byId['gpt-5.5'], 'fast'))).toEqual({ input: 12.5, output: 75 })
  })

  it('Anthropic Fast uses its own per-model prices, not a multiple', () => {
    expect(ratesFor(byId['claude-opus-5-5'], tier(byId['claude-opus-5-5'], 'fast'))).toEqual({ input: 8, output: 40 })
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
    const m = byId['claude-sonnet-5-5'] // $2 / $10
    const load = { inputTokens: 1000, outputTokens: 500, requests: 300 }
    const std = llmCost(m, load)
    expect(std.input).toBeCloseTo(0.6, 9)   // 300K in x $2/M
    expect(std.output).toBeCloseTo(1.5, 9)  // 150K out x $10/M
    expect(llmCost(m, load, tier(m, 'batch')).total).toBeCloseTo(std.total / 2, 9)
  })
})

describe('model list hygiene (2026-11-29 refresh)', () => {
  it('no export-controlled or withdrawn flags; discontinued models gone', () => {
    const labels = cfg.models.map(m => m.label)
    expect(cfg.models.some(m => m.status === 'export-controlled')).toBe(false)
    for (const gone of ['DeepSeek R1', 'DeepSeek V3', 'Gemini 3.5 Flash', 'Gemini 3.5 Pro']) {
      expect(labels).not.toContain(gone)
    }
  })

  it('GPT-5.6 Sol and Fable 5 are selectable', () => {
    expect(byId['gpt-5.6-sol'].disabled).toBeFalsy()
    expect(byId['claude-fable-5'].disabled).toBeFalsy()
  })

  it('deprecated models carry a shutdown date; Mythos is shown but disabled', () => {
    for (const m of cfg.models.filter(x => x.status === 'deprecated')) {
      expect(m.shutdown, m.label).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
    expect(byId['claude-mythos-5-2'].disabled).toBe(true)
    expect(byId['claude-mythos-5-2'].status).toBe('limited')
  })

  it('12-04 addendum: Sol settled, Argon deprecated 2026-12-15, Carbon unchanged', () => {
    expect(byId['gpt-5.6-sol'].price_note).toBeUndefined()
    expect(byId['gemini-4-carbon'].price_note).toBeUndefined()
    expect(byId['gemini-4-argon'].status).toBe('deprecated')
    expect(byId['gemini-4-argon'].shutdown).toBe('2026-12-15')
    expect(byId['gemini-4-argon'].input_per_million).toBe(byId['gemini-4-carbon'].input_per_million)
    expect(byId['gemini-4-argon'].output_per_million).toBe(byId['gemini-4-carbon'].output_per_million)
  })

  it('OpenAI specialized models: Healthcare and Law selectable at base price, Rosalind and Cyber disabled', () => {
    for (const [cfgId, base] of [
      ['gpt-6.2-astra-healthcare', 'gpt-6.2-astra'], ['gpt-6.2-sol-healthcare', 'gpt-6.2-sol'],
      ['gpt-6-astra-healthcare', 'gpt-6-astra'], ['gpt-6.1-sol-healthcare', 'gpt-6.1-sol'],
      ['gpt-6.2-astra-law', 'gpt-6.2-astra'], ['gpt-6-astra-law', 'gpt-6-astra']
    ]) {
      const m = byId[cfgId]
      expect(m.disabled, cfgId).toBeFalsy()
      expect(m.input_per_million, cfgId).toBe(byId[base].input_per_million)
      expect(m.output_per_million, cfgId).toBe(byId[base].output_per_million)
      expect(m.price_note, cfgId).toMatch(/2026-12-31/)
    }
    for (const id of ['gpt-6-rosalind', 'gpt-6-cyber']) {
      expect(byId[id].disabled, id).toBe(true)
      expect(byId[id].status, id).toBe('limited')
    }
  })

  it('standard_only models get Standard and nothing else', () => {
    const only = cfg.models.filter(m => m.standard_only)
    expect(only.length).toBeGreaterThan(0)
    for (const m of only) {
      expect(tiersForModel(m, cfg.processing_tiers).map(t => t.id), m.label).toEqual(['standard'])
    }
    // the base model still gets its options
    expect(tiersForModel(byId['gpt-6.2-astra'], cfg.processing_tiers).length).toBeGreaterThan(1)
  })

  it('Ultrafast: 6x, only on the four models OpenAI lists', () => {
    const uf = m => tiersForModel(m, cfg.processing_tiers).find(t => t.id === 'ultrafast')
    for (const id of ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-astra', 'gpt-6.1-sol']) {
      const m = byId[id]
      expect(ratesFor(m, uf(m)).input, id).toBeCloseTo(m.input_per_million * 6, 9)
    }
    expect(uf(byId['gpt-6-luna'])).toBeUndefined()
    expect(uf(byId['gpt-5.5'])).toBeUndefined()
  })

  it('labels and api_ids are unique', () => {
    const labels = cfg.models.map(m => m.label)
    expect(new Set(labels).size).toBe(labels.length)
    const apiIds = cfg.models.filter(m => m.api_id).map(m => m.api_id)
    expect(new Set(apiIds).size).toBe(apiIds.length)
  })
})
