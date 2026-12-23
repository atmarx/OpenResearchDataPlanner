import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { cloudValue, roundDown, formatPrice } from '../src/lib/cloudValue.js'
import { validateConfig } from '../scripts/build-config.js'

const root = path.resolve(import.meta.dirname, '..')
const load = f => yaml.load(fs.readFileSync(path.join(root, f), 'utf8'))
const prices = load('config/cloud-prices.yaml').cloud_prices
const services = load('layers/northwinds/services.yaml').services
const bySlug = Object.fromEntries(services.map(s => [s.slug, s]))

const ref = (over = {}) => ({
  slug: 'x', name: 'X', per: 'hour', as_of: '2026-01-02', low_basis: 'a', high_basis: 'b', excludes: 'Power.',
  providers: [{ name: 'A', what: 'a1', low: 1, high: 3, url: 'https://a.example' }, { name: 'B', what: 'b1', low: 2, high: 4, url: 'https://b.example' }],
  ...over
})
const svc = (price, eq = { items: [{ price: 'x' }] }) => ({ cost_model: { type: 'unit', price }, cloud_equivalent: eq })

describe('rounding always goes down', () => {
  it('to two significant figures', () => {
    expect(roundDown(3.673)).toBe(3.6)
    expect(roundDown(102.42)).toBe(100)
    expect(roundDown(0.0559)).toBe(0.055)
    expect(roundDown(0.056)).toBe(0.056)
    expect(roundDown(23)).toBe(23)
    expect(roundDown(0)).toBe(0)
  })
  it('and reads as money', () => {
    expect(formatPrice(1.7)).toBe('$1.70')
    expect(formatPrice(0.022)).toBe('$0.022')
    expect(formatPrice(1200)).toBe('$1,200')
  })
})

describe('cloudValue', () => {
  it('runs from the lowest low to the highest high', () => {
    const v = cloudValue(svc(0.1), [ref()])
    expect([v.low, v.high]).toEqual([1, 4])
    expect(v.range).toBe('$1 to $4')
    expect(v.per).toBe('hour')
  })

  it('says nothing for a service with no equivalent, or one with a missing price', () => {
    expect(cloudValue({ cost_model: { type: 'unit', price: 1 } }, [ref()])).toBeNull()
    expect(cloudValue(svc(1, { per: 'month', items: [{ price: 'x' }, { price: 'gone' }] }), [ref()])).toBeNull()
    expect(cloudValue(svc(1), undefined)).toBeNull()
  })

  it('compares its lowest price with our highest, and admits when the cloud wins', () => {
    const say = price => cloudValue(svc(price), [ref()]).comparison
    expect(say(0)).toBe('You pay nothing for it here.')
    expect(say(0.3)).toBe("That's at least 3 times the price here.")
    expect(say(0.5)).toBe("That's at least twice the price here.")
    expect(say(0.9)).toBe("That's more than the price here.")
    expect(say(2)).toBe("That's about the same as the price here.")
    expect(say(5)).toBe("That's less than the price here.")
  })

  it('adds up a bundle, and dates it by its stalest price', () => {
    const v = cloudValue(
      svc(0, { per: 'month', items: [{ price: 'x', quantity: 10 }, { price: 'y', quantity: 2 }] }),
      [ref(), ref({ slug: 'y', as_of: '2025-06-01' })]
    )
    expect([v.low, v.high]).toEqual([12, 48])
    expect(v.per).toBe('month')
    expect(v.asOf).toBe('2025-06-01')
    expect(v.excludes).toEqual(['Power.'])
  })
})

it("the working shows the provider's figure, to a sensible number of places", () => {
  const p = [{ name: 'A', what: 'a', low: 1.7401, high: 2.7447, url: 'https://a.example' }, { name: 'B', what: 'b', low: 0.0225, high: 0.03, url: 'https://b.example' }]
  const shown = cloudValue(svc(1), [ref({ providers: p })]).items[0].providers
  expect(shown.map(x => x.price)).toEqual(['$1.74 to $2.74', '$0.0225 to $0.0300'])
  const flat = cloudValue(svc(1), [ref({ providers: [{ ...p[0], high: p[0].low }] })])
  expect([flat.range, flat.items[0].providers[0].price]).toEqual(['$1.70', '$1.74'])
})

it('for scale: prices one thing inside a service, and only compares when ours is free', () => {
  const eq = { for_scale: true, items: [{ price: 'x' }] }
  expect(cloudValue(svc(0, eq), [ref()])).toMatchObject({ forScale: 'X', comparison: 'You pay nothing for it here.' })
  expect(cloudValue(svc(2, eq), [ref()]).comparison).toBeNull()
  expect(cloudValue(svc(2), [ref()]).forScale).toBeNull()
})

describe('the Northwinds catalog', () => {
  it('Kubernetes is priced per namespace, so its GPUs are shown for scale', () => {
    expect(cloudValue(bySlug['k8s-cluster'], prices)).toMatchObject({ forScale: 'One NVIDIA H200 GPU', comparison: 'You pay nothing for it here.' })
  })

  it('GPU and storage beat the cloud; CPU time only matches it', () => {
    expect(cloudValue(bySlug['hpc-gpu'], prices).comparison).toMatch(/at least \d+ times/)
    expect(cloudValue(bySlug['nwfiles'], prices).comparison).toMatch(/at least (twice|\d+ times)/)
    expect(cloudValue(bySlug['hpc-compute'], prices).comparison).toMatch(/about the same/)
  })

  it('the free tier is preemptible, so it is compared with interruptible prices', () => {
    for (const i of bySlug['hpc-free'].cloud_equivalent.items) expect(i.price).toMatch(/-interruptible$/)
  })

  it('every reference to a price resolves, and no pass-through service has one', () => {
    for (const s of services.filter(x => x.cloud_equivalent)) {
      expect(cloudValue(s, prices), s.slug).not.toBeNull()
      expect(s.cost_model.unit, s.slug).not.toBe('USD')
    }
  })
})

// Funders restrict dollar values on campus resources (NSF PAPPG II.D.2.g).
// The comparison helps someone choose; it must not reach what they submit.
it('the comparison stays out of budgets, exports and DMP text', () => {
  const files = ['src/composables/useExport.js', 'src/composables/useDMPGenerator.js', 'src/composables/usePdfExport.js', 'src/lib/planFile.js', 'src/lib/pricing.js', 'src/stores/slateStore.js']
  for (const f of files.filter(f => fs.existsSync(path.join(root, f)))) {
    expect(fs.readFileSync(path.join(root, f), 'utf8'), f).not.toMatch(/cloudValue|cloud_equivalent|cloud_prices/)
  }
})

describe('build validation', () => {
  const cfg = (over = {}) => ({
    tiers: [], categories: [{ slug: 'compute' }], mappings: [], bundles: [], dmpTemplates: {},
    services: [{ slug: 's', category: 'compute', cost_model: { type: 'unit', unit: 'TB', price: 1 }, cloud_equivalent: { items: [{ price: 'x' }] } }],
    cloud_prices: [ref()], ...over
  })
  const errs = c => validateConfig(c).errors.filter(e => /cloud/i.test(e)).join('\n')

  it('accepts a good one', () => expect(errs(cfg())).toBe(''))
  it('catches an unknown price, a bundle with no "per", and a pass-through service', () => {
    const s = (cost_model, eq) => [{ slug: 's', category: 'compute', cost_model, cloud_equivalent: eq }]
    expect(errs(cfg({ services: s({ type: 'unit', unit: 'TB' }, { items: [{ price: 'nope' }] }) }))).toMatch(/unknown cloud price: "nope"/)
    expect(errs(cfg({ services: s({ type: 'unit', unit: 'TB' }, { items: [{ price: 'x' }, { price: 'x' }] }) }))).toMatch(/needs its own "per"/)
    expect(errs(cfg({ services: s({ type: 'unit', unit: 'USD' }, { items: [{ price: 'x' }] }) }))).toMatch(/nothing to compare/)
  })
  it('catches a backwards range, a missing date and a missing source', () => {
    const bad = ref({ as_of: null, providers: [{ name: 'A', low: 3, high: 1, url: 'nope' }] })
    const e = errs(cfg({ cloud_prices: [bad] }))
    expect(e).toMatch(/low must be above 0/)
    expect(e).toMatch(/as_of must be/)
    expect(e).toMatch(/provider's own price page/)
  })
})
