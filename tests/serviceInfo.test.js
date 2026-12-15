import { describe, it, expect } from 'vitest'
import { indexMappings, availabilityFor, complianceFor, priceSummary, featuresFor } from '../src/lib/serviceInfo.js'

describe('priceSummary', () => {
  it('says a unit price in words, with how it is billed', () => {
    const p = priceSummary({ type: 'unit', unit: 'TB', unit_label: 'Terabyte', price: 4, billing_period: 'month' })
    expect(p.headline).toBe('$4 per terabyte')
    expect(p.billing).toBe('Billed monthly')
  })

  it('keeps acronyms in unit names', () => {
    expect(priceSummary({ type: 'unit', unit_label: 'GPU Hour', price: 0.2 }).headline).toBe('$0.20 per GPU hour')
  })

  it('leads tiered pricing with the cheapest band and lists every band', () => {
    const p = priceSummary({ type: 'tiered', unit_label: 'Service Unit', tiers: [
      { up_to: 10000, price: 0.08, label: 'Standard' },
      { up_to: null, price: 0.04, label: 'Volume' }
    ] })
    expect(p.headline).toBe('From $0.04 per service unit')
    expect(p.rows.map(r => r.range)).toEqual(['0–10,000', '10,000+'])
  })

  it('handles free, at-cost and consultation services', () => {
    expect(priceSummary({ type: 'unit', price: 0, billing_period: 'month' })).toMatchObject({ headline: 'Free', billing: null })
    expect(priceSummary({ type: 'unit', unit: 'USD', price: 1 }).headline).toBe('Billed at cost')
    expect(priceSummary({ type: 'consultation', note: 'n' })).toMatchObject({ headline: 'Priced by consultation', note: 'n' })
  })
})

describe('availability and compliance', () => {
  const index = indexMappings([
    { service: 's', tier: 'low', approval: 'automatic' },
    { service: 's', tier: 'high', approval: 'review', compliance: { baa_status: 'in_place', baa_reference: 'R', frameworks: ['hipaa'], timeline: '2 weeks' } },
    { service: 's', tier: 'restricted', approval: 'consultation', compliance: { frameworks: ['hipaa', 'cui'], timeline: '6 weeks' } }
  ])

  it('reads each tier from the mappings, unlisted means unavailable', () => {
    expect(availabilityFor('s', 'low', index).status).toBe('available')
    expect(availabilityFor('s', 'high', index).status).toBe('review')
    expect(availabilityFor('s', 'medium', index)).toMatchObject({ status: 'unavailable', mapping: null })
  })

  it('merges L3 and L4 compliance, restricted timeline last', () => {
    expect(complianceFor('s', index)).toMatchObject({ hasBaa: true, baaReference: 'R', frameworks: ['hipaa', 'cui'], timeline: '6 weeks' })
    expect(complianceFor('other', index)).toBeNull()
  })
})

describe('featuresFor', () => {
  it('fills the category features with the service values, skipping the unset', () => {
    const category = { comparison_features: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }] }
    const service = { comparison_features: { b: { value: 'partial', detail: 'd' } } }
    expect(featuresFor(service, category)).toEqual([{ key: 'b', label: 'B', description: undefined, value: 'partial', detail: 'd' }])
  })
})
