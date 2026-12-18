import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import Handlebars from 'handlebars'
import {
  HOURS_PER_MONTH, familyOf, familyView, canSizeByRate,
  normalizeSizing, sizingMonthly, sizingLabel, defaultSizing, costExplainerIds, rateBasisOf, GB_PER_TB
} from '../src/lib/serviceFamilies.js'
import { validateConfig } from '../scripts/build-config.js'
import { formatQuantity, reviewPlan, reviewReply } from '../src/lib/planReview.js'

// Service families: services that are choices within one offering
// (service-families.yaml).  A cloud provider sells hundreds of sizes; the
// catalog lists three to budget with and says they are not a limit.

const usd = { type: 'unit', unit: 'USD', unit_label: 'Dollars', price: 1, billing_period: 'month' }
const config = {
  service_families: [
    { slug: 'cloud-vm', name: 'Cloud VMs', options_label: 'Sizes', open_choice: true, pricing_url: 'https://example.edu/prices', pricing_label: 'Price list' },
    { slug: 'desktops', name: 'Desktops', explainer: 'Three sizes.' }
  ],
  services: [
    { slug: 'vm-own', name: 'VM - Your own size', family: 'cloud-vm', option: { label: 'Your own size', own: true }, cost_model: usd },
    { slug: 'vm-s', name: 'VM - Small', family: 'cloud-vm', option: { label: 'Small', type: 'x.s2', specs: '2 vCPU', hourly_rate: 0.08 }, cost_model: usd },
    { slug: 'vm-l', name: 'VM - Large', family: 'cloud-vm', option: { label: 'Large', type: 'x.l32', specs: '32 vCPU', hourly_rate: 1.5 }, cost_model: usd },
    { slug: 'desk-a', name: 'Desktop A', family: 'desktops', option: { label: 'A', specs: '4 vCPU' }, cost_model: { type: 'unit', unit: 'VM-month', price: 75, billing_period: 'month' } },
    { slug: 'desk-b', name: 'Desktop B', family: 'desktops', cost_model: { type: 'unit', unit: 'VM-month', price: 150, billing_period: 'month' } },
    { slug: 'loner', name: 'Loner', cost_model: { type: 'unit', unit: 'TB', price: 4 } }
  ]
}
const bySlug = Object.fromEntries(config.services.map(s => [s.slug, s]))

describe('familyView', () => {
  it('is null for a service with no family, or a family that is not defined', () => {
    expect(familyView(bySlug.loner, config)).toBeNull()
    expect(familyOf({ family: 'nope' }, config)).toBeNull()
    expect(familyView({ slug: 'x', family: 'nope' }, config)).toBeNull()
  })

  it('lists every member with its reference size and rate, own size last', () => {
    const f = familyView(bySlug['vm-s'], config)
    expect(f.name).toBe('Cloud VMs')
    expect(f.optionsLabel).toBe('Sizes')
    expect(f.members.map(m => m.slug)).toEqual(['vm-s', 'vm-l', 'vm-own'])
    expect(f.members[0]).toMatchObject({ label: 'Small', type: 'x.s2', specs: '2 vCPU', hourlyRate: 0.08, current: true, own: false, price: 'about $0.08/hr' })
    expect(f.members[0].monthlyAlwaysOn).toBe(Math.round(0.08 * HOURS_PER_MONTH))
    expect(f.members[1]).toMatchObject({ current: false, price: 'about $1.50/hr' })
    expect(f.own.slug).toBe('vm-own')
    expect(f.own.price).toBe('Your rate')
  })

  it('says the listed sizes are not a limit when the family is open and has no wording of its own', () => {
    const f = familyView(bySlug['vm-l'], config)
    expect(f.openChoice).toBe(true)
    expect(f.explainer).toMatch(/not limited/)
    expect(f.pricingUrl).toBe('https://example.edu/prices')
  })

  it('uses the family wording when there is some, and prices fixed options from the cost model', () => {
    const f = familyView(bySlug['desk-a'], config)
    expect(f.explainer).toBe('Three sizes.')
    expect(f.optionsLabel).toBe('Options')
    expect(f.own).toBeNull()
    expect(f.members.map(m => m.price)).toEqual(['$75/mo', '$150/mo'])
    expect(f.members[1].label).toBe('Desktop B')   // no option block: the service name stands in
  })

  it('marks members the data tier cannot use', () => {
    const f = familyView(bySlug['vm-s'], config, { tierSlug: 'high', isAvailable: slug => slug !== 'vm-l' })
    expect(f.members.find(m => m.slug === 'vm-l').available).toBe(false)
    expect(f.members.find(m => m.slug === 'vm-s').available).toBe(true)
  })
})

describe('budgeting from an hourly rate', () => {
  it('is offered only on pass-through members with a rate, or the own-size member', () => {
    expect(canSizeByRate(bySlug['vm-s'])).toBe(true)
    expect(canSizeByRate(bySlug['vm-own'])).toBe(true)
    expect(canSizeByRate(bySlug['desk-a'])).toBe(false)
    expect(canSizeByRate(bySlug.loner)).toBe(false)
    expect(canSizeByRate(null)).toBe(false)
  })

  it('works out rate x hours x machines, to the dollar', () => {
    expect(sizingMonthly({ hourly_rate: 0.42, hours_per_month: 730, count: 2 })).toBe(613)
    expect(sizingMonthly({ hourly_rate: 0.08, hours_per_month: 175, count: 1 })).toBe(14)
  })

  it('refuses a sizing that does not add up to a cost', () => {
    expect(normalizeSizing(null)).toBeNull()
    expect(normalizeSizing({ hourly_rate: 0, hours_per_month: 730, count: 1 })).toBeNull()
    expect(normalizeSizing({ hourly_rate: 1, hours_per_month: 0, count: 1 })).toBeNull()
    expect(normalizeSizing({ hourly_rate: 'abc', hours_per_month: 730, count: 1 })).toBeNull()
    expect(sizingMonthly({ hourly_rate: -1, hours_per_month: 730, count: 1 })).toBe(0)
    expect(sizingLabel(null)).toBe('')
  })

  it('caps hours at a month and keeps machines whole', () => {
    expect(normalizeSizing({ hourly_rate: 1, hours_per_month: 9000, count: 2.4, type: '  big.one  ' }))
      .toEqual({ type: 'big.one', hourly_rate: 1, hours_per_month: 744, count: 2 })
  })

  it('says what the figure stands for', () => {
    expect(sizingLabel({ type: 'x.c16', hourly_rate: 0.42, hours_per_month: 730, count: 2 })).toBe('2 x x.c16 at $0.42/hr, 730 hr/mo')
    expect(sizingLabel({ hourly_rate: 1.5, hours_per_month: 175, count: 1 })).toBe('machine at $1.50/hr, 175 hr/mo')
  })

  it('starts a reference size from the catalog, and the own size from nothing', () => {
    expect(defaultSizing(bySlug['vm-s'])).toEqual({ type: 'x.s2', hourly_rate: 0.08, hours_per_month: HOURS_PER_MONTH, count: 1 })
    expect(defaultSizing(bySlug['vm-own'])).toEqual({ type: '', hourly_rate: null, hours_per_month: HOURS_PER_MONTH, count: 1 })
    const kept = { type: 'mine', hourly_rate: 2, hours_per_month: 100, count: 3 }
    expect(defaultSizing(bySlug['vm-own'], kept)).toEqual(kept)
  })
})

describe('a storage family: tiers, budgeted by the GB-month', () => {
  const tb = { type: 'unit', unit: 'TB', unit_label: 'Terabyte', price: 23, billing_period: 'month' }
  const storage = {
    service_families: [{ slug: 'blobs', name: 'Blobs', options_label: 'Tiers', open_choice: true, rate_basis: 'gb_month' }],
    services: [
      { slug: 'blob-own', name: 'Blobs - Your own tier', family: 'blobs', option: { label: 'Your own tier', own: true }, cost_model: usd },
      { slug: 'blob-hot', name: 'Blobs - Hot', family: 'blobs', option: { label: 'Hot', specs: 'Read any time' }, cost_model: tb },
      { slug: 'blob-cold', name: 'Blobs - Archive', family: 'blobs', is_archive_tier: true, option: { label: 'Archive' }, cost_model: { ...tb, price: 1 } }
    ]
  }
  const s = Object.fromEntries(storage.services.map(x => [x.slug, x]))

  it('lists the archive tier with the others, own tier last, each priced per TB', () => {
    const f = familyView(s['blob-hot'], storage)
    expect(f.rateBasis).toBe('gb_month')
    expect(f.members.map(m => m.slug)).toEqual(['blob-hot', 'blob-cold', 'blob-own'])
    expect(f.members.map(m => m.price)).toEqual(['$23/TB/mo', '$1/TB/mo', 'Your rate'])
    expect(f.members.map(m => m.archive)).toEqual([false, true, false])
    expect(familyView(bySlug['vm-s'], config).rateBasis).toBe('hourly')
    expect(rateBasisOf(null)).toBe('hourly')
  })

  it('offers the rate helper on the own tier only: the listed tiers already have a price per TB', () => {
    expect(canSizeByRate(s['blob-own'])).toBe(true)
    expect(canSizeByRate(s['blob-hot'])).toBe(false)
  })

  it('works out price per GB x terabytes, to the dollar', () => {
    expect(GB_PER_TB).toBe(1000)
    expect(sizingMonthly({ basis: 'gb_month', gb_month_rate: 0.0125, tb: 20 })).toBe(250)
    expect(sizingMonthly({ basis: 'gb_month', gb_month_rate: 0.004, tb: 2.5 })).toBe(10)
    expect(sizingMonthly({ basis: 'gb_month', gb_month_rate: 0, tb: 20 })).toBe(0)
    expect(normalizeSizing({ basis: 'gb_month', gb_month_rate: 0.01, tb: 0 })).toBeNull()
    expect(normalizeSizing({ basis: 'gb_month', gb_month_rate: '0.0125', tb: '20', type: ' Cumulus Cold ' }))
      .toEqual({ basis: 'gb_month', type: 'Cumulus Cold', gb_month_rate: 0.0125, tb: 20 })
  })

  it('says what the figure stands for, down to fractions of a cent', () => {
    expect(sizingLabel({ basis: 'gb_month', type: 'Cumulus Cold', gb_month_rate: 0.0125, tb: 20 })).toBe('20 TB of Cumulus Cold at $0.0125/GB/mo')
    expect(sizingLabel({ basis: 'gb_month', gb_month_rate: 0.00099, tb: 1500 })).toBe('1,500 TB of storage at $0.00099/GB/mo')
  })

  it('starts the own tier from nothing, and never reuses a machine sizing for storage', () => {
    const blank = { basis: 'gb_month', type: '', gb_month_rate: null, tb: null }
    expect(defaultSizing(s['blob-own'], null, 'gb_month')).toEqual(blank)
    expect(defaultSizing(s['blob-own'], { type: 'x', hourly_rate: 1, hours_per_month: 730, count: 1 }, 'gb_month')).toEqual(blank)
    const kept = { basis: 'gb_month', type: 'Cold', gb_month_rate: 0.004, tb: 5 }
    expect(defaultSizing(s['blob-own'], kept, 'gb_month')).toEqual(kept)
    expect(defaultSizing(bySlug['vm-own'], kept)).toEqual({ type: '', hourly_rate: null, hours_per_month: HOURS_PER_MONTH, count: 1 })
  })
})

describe('cost explainers on a family', () => {
  const explainers = { 'spend-less': { title: 'Spend less' }, 'wait': { title: 'Wait' } }
  const withAdvice = {
    ...config,
    explainers,
    service_families: [{ ...config.service_families[0], explainers: ['spend-less', 'gone', 'spend-less'] }, config.service_families[1]]
  }

  it('lists the ones explainers.yaml has, once each', () => {
    expect(familyView(bySlug['vm-s'], withAdvice).explainers).toEqual(['spend-less'])
    expect(familyView(bySlug['vm-s'], config).explainers).toEqual([])
  })

  it("puts the family's advice ahead of the service's own pricing explainer", () => {
    expect(costExplainerIds({ ...bySlug['vm-s'], pricing_explainer: 'wait' }, withAdvice)).toEqual(['spend-less', 'wait'])
    expect(costExplainerIds({ ...bySlug.loner, pricing_explainer: 'wait' }, withAdvice)).toEqual(['wait'])
    expect(costExplainerIds(bySlug.loner, withAdvice)).toEqual([])
  })
})

describe('service family validation (build-config validateConfig)', () => {
  const base = (over = {}) => ({
    tiers: [{ slug: 'low' }],
    categories: [{ slug: 'compute' }],
    dmpTemplates: {},
    bundles: [],
    retention: { schedules: [] },
    explainers: {},
    service_families: [{ slug: 'cloud-vm', name: 'Cloud VMs' }],
    services: [{ slug: 'vm-s', category: 'compute', family: 'cloud-vm', option: { label: 'Small', hourly_rate: 0.08 }, cost_model: usd }],
    mappings: [{ service: 'vm-s', tier: 'low' }],
    ...over
  })
  const errorsOf = c => validateConfig(c).errors.join('\n')

  it('accepts a family with a member', () => {
    expect(validateConfig(base()).errors).toEqual([])
  })

  it('accepts a config with no families at all', () => {
    const c = base({ services: [{ slug: 'vm-s', category: 'compute', cost_model: usd }] })
    delete c.service_families
    expect(validateConfig(c).errors).toEqual([])
  })

  it('rejects a service naming a family that does not exist', () => {
    expect(errorsOf(base({ service_families: [] }))).toMatch(/unknown family: "cloud-vm"/)
  })

  it('rejects a family nobody belongs to', () => {
    expect(errorsOf(base({ service_families: [{ slug: 'cloud-vm', name: 'x' }, { slug: 'empty', name: 'Empty' }] }))).toMatch(/"empty" has no members/)
  })

  it('rejects a family pointing at an explainer that does not exist', () => {
    const service_families = [{ slug: 'cloud-vm', name: 'Cloud VMs', explainers: ['nope'] }]
    expect(errorsOf(base({ service_families }))).toMatch(/"cloud-vm" explainers references unknown explainer: "nope"/)
    expect(validateConfig(base({ service_families, explainers: { nope: { title: 'x' } } })).errors).toEqual([])
    expect(errorsOf(base({ service_families: [{ slug: 'cloud-vm', name: 'Cloud VMs', explainers: 'nope' }] }))).toMatch(/must be a list/)
  })

  it('rejects a rate basis it does not know, and hourly rates in a family budgeted by the GB-month', () => {
    expect(errorsOf(base({ service_families: [{ slug: 'cloud-vm', name: 'Cloud VMs', rate_basis: 'weekly' }] }))).toMatch(/rate_basis must be "hourly" or "gb_month"/)
    expect(errorsOf(base({ service_families: [{ slug: 'cloud-vm', name: 'Cloud VMs', rate_basis: 'gb_month' }] }))).toMatch(/budgeted by the GB-month/)
    const services = [{ slug: 'vm-s', category: 'compute', family: 'cloud-vm', option: { label: 'Own', own: true }, cost_model: usd }]
    expect(validateConfig(base({ services, service_families: [{ slug: 'cloud-vm', name: 'x', rate_basis: 'gb_month' }] })).errors).toEqual([])
  })

  it('rejects an hourly rate on a service that is not budgeted in dollars', () => {
    const services = [{ slug: 'vm-s', category: 'compute', family: 'cloud-vm', option: { hourly_rate: 0.08 }, cost_model: { type: 'unit', unit: 'TB', price: 4 } }]
    expect(errorsOf(base({ services }))).toMatch(/option\.hourly_rate needs a pass-through cost model/)
  })

  it('rejects a bad rate, an option without a family, two own-size members, and a non-web price list', () => {
    expect(errorsOf(base({ services: [{ slug: 'vm-s', category: 'compute', family: 'cloud-vm', option: { hourly_rate: -1 }, cost_model: usd }] }))).toMatch(/hourly_rate must be a number above 0/)
    expect(errorsOf(base({ service_families: [], services: [{ slug: 'vm-s', category: 'compute', option: { label: 'S' }, cost_model: usd }] }))).toMatch(/has an option but no family/)
    const two = [
      { slug: 'vm-s', category: 'compute', family: 'cloud-vm', option: { own: true }, cost_model: usd },
      { slug: 'vm-t', category: 'compute', family: 'cloud-vm', option: { own: true }, cost_model: usd }
    ]
    expect(errorsOf(base({ services: two, mappings: [] }))).toMatch(/more than one member marked option\.own/)
    expect(errorsOf(base({ service_families: [{ slug: 'cloud-vm', name: 'x', pricing_url: 'javascript:alert(1)' }] }))).toMatch(/pricing_url must start with http/)
  })
})

describe('the sizing travels with the plan', () => {
  it('reads a dollar budget as money, not "200 Dollars"', () => {
    expect(formatQuantity(200, 'Dollars')).toBe('$200 a month')
    expect(formatQuantity(1500, 'USD')).toBe('$1,500 a month')
    expect(formatQuantity(50, 'TB')).toBe('50 TB')
  })

  it('shows the reviewer and the reply what the figure stands for', () => {
    const cfg = {
      ...config,
      tiers: [{ slug: 'low', name: 'Low', short_name: 'L1' }],
      mappings: [{ service: 'vm-own', tier: 'low', approval: 'automatic' }]
    }
    const data = {
      tier: 'low',
      project_name: 'P',
      slate: { items: [{ id: 'i1', service: 'vm-own', quantity: 613, unit: 'Dollars', monthlyEstimate: 613, annualEstimate: 7356, sizing: { type: 'x.c16', hourly_rate: 0.42, hours_per_month: 730, count: 2 } }] }
    }
    const r = reviewPlan(data, cfg)
    expect(r.items[0].quantityLabel).toBe('$613 a month')
    expect(r.items[0].sizingLabel).toBe('2 x x.c16 at $0.42/hr, 730 hr/mo')
    expect(reviewReply({ data }, cfg, {})).toContain('($613 a month; 2 x x.c16 at $0.42/hr, 730 hr/mo)')
  })

  it('prints it in the exported plan', () => {
    const tpl = readFileSync(new URL('../config/export-templates/slate-export.md.hbs', import.meta.url), 'utf8')
    expect(tpl).toMatch(/\{\{#if sizingLabel\}\}\| Budgeted as \| \{\{sizingLabel\}\} \|/)
  })
})

describe('the Northwinds demo shows both kinds of family', () => {
  const built = JSON.parse(readFileSync(new URL('../public/config.json', import.meta.url), 'utf8'))
  const northwinds = built.meta?.institution?.name?.includes('Northwinds')

  it.runIf(northwinds)('an open-choice cloud family with reference sizes, an own-size line and a price list', () => {
    const svc = built.services.find(s => s.slug === 'stratusquo-compute-small')
    const f = familyView(svc, built)
    expect(f.openChoice).toBe(true)
    expect(f.members.filter(m => m.hourlyRate).length).toBe(3)
    expect(f.own?.slug).toBe('stratusquo-compute-own')
    expect(f.pricingUrl).toMatch(/^https:\/\//)
    expect(f.explainer).toMatch(/not a limit/i)
  })

  it('the base ships the keep-the-bill-down explainer, leading with turning the machine off', () => {
    const e = built.explainers['keeping-cloud-costs-down']
    expect(e.jit.link_text).toBeTruthy()
    expect(e.short).toMatch(/turn it off/i)
    expect(e.table.rows.every(r => r.length === e.table.columns.length)).toBe(true)
    expect(e.table.rows[0][0]).toMatch(/turn it off/i)
  })

  it.runIf(northwinds)('the open-choice cloud family carries that advice; the fixed desktops do not', () => {
    const cloud = familyView(built.services.find(s => s.slug === 'stratusquo-compute-own'), built)
    expect(cloud.explainers).toContain('keeping-cloud-costs-down')
    expect(familyView(built.services.find(s => s.slug === 'research-vdi-gold'), built).explainers).toEqual([])
  })

  it('the base ships the keep-the-storage-bill-down explainer, with the way out in it', () => {
    const e = built.explainers['keeping-storage-costs-down']
    expect(e.jit.link_text).toBeTruthy()
    expect(e.table.rows.every(r => r.length === e.table.columns.length)).toBe(true)
    expect(JSON.stringify(e.table.rows)).toMatch(/transfer-out/i)
  })

  it.runIf(northwinds)('an open-choice storage family: three tiers to budget with, and your own', () => {
    const f = familyView(built.services.find(x => x.slug === 'stratusquo-storage-cool'), built)
    expect(f.optionsLabel).toBe('Tiers')
    expect(f.rateBasis).toBe('gb_month')
    expect(f.members.map(m => m.label)).toEqual(['Hot', 'Cool', 'Archive (Permafrost)', 'Your own tier'])
    expect(f.members.map(m => m.price)).toEqual(['$23/TB/mo', '$12.50/TB/mo', '$1/TB/mo', 'Your rate'])
    expect(f.explainers).toEqual(['keeping-storage-costs-down'])
    expect(f.explainer).toMatch(/not a limit/i)
    const tiersOf = slug => built.mappings.filter(m => m.service === slug).map(m => `${m.tier}:${m.approval}`).sort()
    expect(tiersOf('stratusquo-storage-own')).toEqual(tiersOf('stratusquo-storage-hot'))
  })

  it.runIf(northwinds)('the storage DMP text never prints a dollar budget as terabytes', () => {
    const tpl = Handlebars.compile(built.dmpTemplates['cloud-storage/default'])
    Handlebars.registerHelper('number', n => String(n))
    Handlebars.registerHelper('currency', n => `$${n}`)
    const ctx = over => ({ institution: { name: 'X' }, service: { estimate: 250, monthly_cost: 250, total_cost: 9000, ...over } })
    expect(tpl(ctx({}))).toMatch(/Storage requested: 250 TB/)
    const own = tpl(ctx({ in_dollars: true, sizing_label: '20 TB of Cumulus Cold at $0.0125/GB/mo' }))
    expect(own).toMatch(/Storage budgeted: 20 TB of Cumulus Cold at \$0\.0125\/GB\/mo/)
    expect(own).not.toMatch(/250 TB/)
    expect(tpl(ctx({ in_dollars: true }))).toMatch(/Storage budgeted: a tier chosen from the provider/)
  })

  it.runIf(northwinds)('a fixed-choice family that just puts the sizes side by side', () => {
    const f = familyView(built.services.find(s => s.slug === 'research-vdi-gold'), built)
    expect(f.openChoice).toBe(false)
    expect(f.own).toBeNull()
    expect(f.members.length).toBe(3)
  })

  it.runIf(northwinds)('gives the own-size line the same data tiers as the largest reference size', () => {
    const tiersOf = slug => built.mappings.filter(m => m.service === slug).map(m => `${m.tier}:${m.approval}`).sort()
    expect(tiersOf('stratusquo-compute-own')).toEqual(tiersOf('stratusquo-compute-large'))
  })
})
