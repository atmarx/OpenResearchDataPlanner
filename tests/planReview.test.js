import { describe, it, expect } from 'vitest'
import { formatMoney, formatQuantity, reviewPlan, reviewReply, samplePlan } from '../src/lib/planReview.js'
import { loadConfigYaml } from './helpers/config.js'

// A small, self-contained catalog: the checks are about the rules, not about
// Northwinds' prices.
const config = {
  meta: { institution: { name: 'Test U' }, contact: { primary: { label: 'Research Computing' } }, indirect_costs: { default_rate: 0.5, rate_label: '50%' } },
  tiers: [
    { slug: 'low', name: 'Low Risk', short_name: 'L1', sort_order: 1 },
    { slug: 'high', name: 'High Risk', short_name: 'L3', sort_order: 3 },
    { slug: 'restricted', name: 'Restricted', short_name: 'L4', sort_order: 4 }
  ],
  services: [
    { slug: 'store', name: 'Project Storage', category: 'storage', cost_model: { type: 'unit', unit: 'TB', unit_label: 'Terabyte', price: 4, billing_period: 'month' } },
    { slug: 'vault', name: 'Secure Vault', category: 'storage', cost_model: { type: 'unit', unit: 'TB', unit_label: 'Terabyte', price: 10, billing_period: 'month' } },
    { slug: 'gpu', name: 'GPU Cluster', category: 'compute', fa_exempt: true, cost_model: { type: 'unit', unit_label: 'GPU Hour', price: 0.5, billing_period: 'month' } }
  ],
  mappings: [
    { service: 'store', tier: 'low', approval: 'automatic' },
    { service: 'gpu', tier: 'low', approval: 'automatic' },
    { service: 'vault', tier: 'low', approval: 'automatic' },
    { service: 'vault', tier: 'high', approval: 'review', notes: 'BAA on file' },
    { service: 'gpu', tier: 'high', approval: 'consultation' }
  ],
  tier_workflow: { workflows: {
    low: { name: 'Low Risk', process: 'self-service', steps: [{ step: 'Request', self_service: true }] },
    high: { name: 'High Risk', process: 'consultation', typical_time: '1-2 weeks', steps: [
      { step: 'Finish planner', self_service: true },
      { step: 'Consultation', self_service: false },
      { step: 'Export control review', self_service: false, show_if: 'fre' }
    ] }
  } },
  software: { software: [{ slug: 'matlab', name: 'MATLAB' }] }
}

const plan = (over = {}) => ({
  schema_version: '1.3', project_name: 'P', institution: 'Test U', tier: 'low', tier_name: 'Low Risk',
  slate: { items: [{ id: 'a', service: 'store', quantity: 50, unit: 'Terabyte', monthlyEstimate: 200, annualEstimate: 2400 }], software: [] },
  totals: { monthly: 200, annual: 2400 },
  ...over
})
const codes = r => r.findings.map(f => f.code)

describe('formatting', () => {
  it('shows whole dollars', () => {
    expect(formatMoney(83935.2)).toBe('$83,935')
    expect(formatMoney(0)).toBe('$0')
    expect(formatMoney(null)).toBe('TBD')
  })
  it('counts units the way a person would say them', () => {
    expect(formatQuantity(100000, 'Service Unit')).toBe('100,000 Service Units')
    expect(formatQuantity(1, 'GPU Hour')).toBe('1 GPU Hour')
    expect(formatQuantity(50, 'TB')).toBe('50 TB')
    expect(formatQuantity(2, 'Seats')).toBe('2 Seats')
  })
})

describe('reviewPlan', () => {
  it('says so when everything fits', () => {
    const r = reviewPlan(plan(), config)
    expect(codes(r)).toEqual(['all-clear'])
    expect(r.items[0].verdict).toMatchObject({ status: 'available', level: 'ok' })
    expect(r.items[0].quantityLabel).toBe('50 Terabytes')
  })

  it('blocks a service the tier does not offer, and leads with it', () => {
    const r = reviewPlan(plan({ tier: 'high', tier_name: 'High Risk' }), config)
    expect(r.findings[0]).toMatchObject({ level: 'block', code: 'not-offered', item: 'a' })
    expect(r.findings[0].text).toContain('Project Storage isn\'t offered for High Risk (L3) data')
    expect(r.items[0].verdict.level).toBe('block')
  })

  it('flags review and consultation, with the mapping note', () => {
    const r = reviewPlan(plan({ tier: 'high', slate: { items: [
      { id: 'v', service: 'vault', quantity: 1, annualEstimate: 120 },
      { id: 'g', service: 'gpu', quantity: 10, annualEstimate: 60 }
    ] } }), config)
    expect(codes(r)).toEqual(expect.arrayContaining(['needs-review', 'needs-consultation', 'tier-process']))
    expect(r.items[0].verdict.notes).toBe('BAA on file')
    expect(codes(r)).not.toContain('all-clear')
  })

  it('notices a price that has moved since the export', () => {
    const r = reviewPlan(plan({ slate: { items: [{ id: 'a', service: 'store', quantity: 50, annualEstimate: 2000 }] } }), config)
    const f = r.findings.find(x => x.code === 'price-moved')
    expect(f.text).toBe('Project Storage prices at $2,400/yr today; the plan says $2,000/yr.')
    expect(r.items[0].priceChanged).toBe(true)
  })

  it('does not guess about a plan with no tier, a tier it does not know, or a retired service', () => {
    expect(codes(reviewPlan(plan({ tier: null }), config))).toContain('no-tier')
    expect(codes(reviewPlan(plan({ tier: 'l9' }), config))).toContain('unknown-tier')
    const r = reviewPlan(plan({ slate: { items: [{ id: 'x', service: 'gone', quantity: 1 }] } }), config)
    expect(codes(r)).toContain('unknown-service')
    expect(r.items[0]).toMatchObject({ known: false, name: 'gone' })
  })

  it('says when the plan came from somewhere else', () => {
    expect(codes(reviewPlan(plan({ institution: 'Other U' }), config))).toContain('other-institution')
  })

  it('walks the tier\'s approval path, with the plan\'s flags deciding conditional steps', () => {
    const base = { tier: 'high', slate: { items: [{ id: 'v', service: 'vault', quantity: 1, annualEstimate: 120 }] } }
    expect(reviewPlan(plan(base), config).workflow.steps.map(s => s.step)).toEqual(['Finish planner', 'Consultation'])
    const fre = reviewPlan(plan({ ...base, classification_flags: ['fre'] }), config)
    expect(fre.workflow.steps.map(s => s.step)).toContain('Export control review')
    expect(fre.workflow.steps.filter(s => s.staff)).toHaveLength(2)
  })

  it('carries the answers a 1.3 export adds, and copes with a 1.2 file that lacks them', () => {
    const r = reviewPlan(plan({ grant_period: { months: 36 }, retention: { longest_years: 5 }, classification_flags: ['hipaa'] }), config)
    expect(r.context).toEqual({ grantPeriod: '36 months', retentionYears: 5, flags: ['hipaa'] })
    expect(reviewPlan(plan(), config).context).toEqual({ grantPeriod: null, retentionYears: null, flags: [] })
  })

  it('names software and points out bring-your-own licences', () => {
    const r = reviewPlan(plan({ slate: { items: [], software: [{ id: 'matlab', licenseModel: 'byol' }] } }), config)
    expect(r.software[0]).toMatchObject({ name: 'MATLAB', cost: 'Vendor quote needed' })
    expect(codes(r)).toContain('byol')
  })
})

describe('reviewReply', () => {
  it('writes the reviewer\'s side of the conversation in plain words', () => {
    const data = plan({ tier: 'high', contact: { name: 'Dr. Vex' } })
    data.slate.items[0].itStatus = 'flagged'
    data.slate.items[0].itNotes = 'Use the Secure Vault for this data.'
    const text = reviewReply({ projectName: 'P', status: 'needs_revision', data }, config, { staffName: 'Sam' })
    expect(text).toContain('Hi Dr. Vex,')
    expect(text).toContain('Overall: Needs changes before we can go ahead')
    expect(text).toContain('- Project Storage (50 Terabytes): Needs a change\n  Use the Secure Vault for this data.')
    expect(text).toContain('Things to talk through:\n- Project Storage isn\'t offered for High Risk (L3) data, so we\'ll need to find a different service or approach together.')
    expect(text).not.toContain('The researcher needs')
    expect(text).toContain('start the conversation')
    expect(text.endsWith('Sam\nResearch Computing')).toBe(true)
  })
})

describe('samplePlan', () => {
  it('builds a labelled sample from the catalog, with something for the checks to find', () => {
    const s = samplePlan(config, new Date('2026-12-16T12:00:00Z'))
    expect(s.sample).toBe(true)
    expect(s.project_name).toMatch(/^Sample:/)
    expect(s.tier).toBe('high')
    const r = reviewPlan(s, config)
    expect(r.counts.block).toBeGreaterThan(0)
    expect(r.items.every(i => i.known)).toBe(true)
  })

  it('charges overhead the way the planner does (exempt services excluded)', () => {
    const s = samplePlan(config)
    const gpu = s.slate.items.find(i => i.service === 'gpu')
    expect(s.totals.fandaAnnual).toBeCloseTo((s.totals.annual - (gpu?.annualEstimate || 0)) * 0.5)
  })

  it('works against the real Northwinds catalog and returns null with no catalog', () => {
    const nw = {
      meta: loadConfigYaml('meta.yaml'),
      tiers: loadConfigYaml('tiers.yaml').tiers,
      services: loadConfigYaml('services.yaml').services,
      mappings: loadConfigYaml('mappings.yaml').mappings,
      tier_workflow: loadConfigYaml('tier-workflow.yaml')
    }
    const s = samplePlan(nw)
    expect(s.slate.items.length).toBeGreaterThanOrEqual(3)
    expect(reviewPlan(s, nw).findings.length).toBeGreaterThan(0)
    expect(samplePlan({ tiers: [], services: [] })).toBeNull()
  })
})
