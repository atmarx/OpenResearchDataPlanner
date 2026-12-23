import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useSlateStore } from '@/stores/slateStore'
import { useWizard } from '@/composables/useWizard'
import { useDMPGenerator } from '@/composables/useDMPGenerator'
import { computeBudget, computeServiceCost, computeServiceLineItem, grantQuantity, sessionPricingContext } from '@/lib/pricing'
import { reviewPlan } from '@/lib/planReview'
import { quantityPeriod } from '@/lib/serviceInfo'
import { validateConfig } from '../scripts/build-config.js'

// billing_period used to be only a label: a one-time $150 consulting hour was
// billed every month of the grant ($5,400 over three years).
let config
beforeAll(() => {
  config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'public', 'config.json'), 'utf8'))
})

let configStore, session, slate, wizard
beforeEach(() => {
  setActivePinia(createPinia())
  configStore = useConfigStore()
  configStore.config = config
  session = useSessionStore()
  slate = useSlateStore()
  wizard = useWizard()
  session.setClassification('low', [])
  session.setGrantMonths(36)
})

const budget = () => computeBudget(session.session.selected_services, [], {
  servicesBySlug: configStore.servicesBySlug,
  ...sessionPricingContext(session.session, config.retention.schedules)
})

const once = { type: 'unit', price: 150, billing_period: 'one-time' }
const yearly = { type: 'unit', price: 1000, billing_period: 'year' }

describe('the engine', () => {
  it('charges a one-time service once, whatever the grant length', () => {
    for (const grantMonths of [7, 12, 36, 60]) {
      const li = computeServiceLineItem({ cost_model: once }, { estimate: 2 }, { grantMonths, archiveYears: 0, resolveService: () => null })
      expect(li.grant).toBe(300)
      expect(li.oneTime).toBe(300)
      expect(li.monthly * grantMonths).toBeCloseTo(300, 6)
    }
  })

  it('charges a yearly service once a year', () => {
    expect(computeServiceCost(yearly, [], 2)).toMatchObject({ annual: 2000, oneTime: null })
    const li = computeServiceLineItem({ cost_model: yearly }, { estimate: 1 }, { grantMonths: 36, archiveYears: 0, resolveService: () => null })
    expect(li.grant).toBeCloseTo(3000, 6)
  })

  it('leaves monthly services, and services that say nothing, alone', () => {
    for (const billing_period of ['month', undefined]) {
      expect(computeServiceCost({ type: 'unit', price: 4, billing_period }, [], 10)).toMatchObject({ monthly: 40, annual: 480, oneTime: null })
    }
  })

  it('takes subsidies off the charge, not off each month of it', () => {
    const subsidies = [{ auto_apply: true, discount_type: 'fixed', discount_value: 100 }]
    expect(computeServiceCost(once, subsidies, 2, { termMonths: 36 }).oneTime).toBe(200)
  })

  it('an archive service charged once is not charged again each year', () => {
    const li = computeServiceLineItem(
      { cost_model: { type: 'unit', price: 4 }, archive_option: { service_slug: 'vault' } },
      { estimate: 1, archive_estimate: 2 },
      { grantMonths: 36, archiveYears: 5, resolveService: () => ({ cost_model: once }) }
    )
    expect(li.archive.total).toBeCloseTo(300, 6)
  })

  it('a quantity covers the period it is billed for', () => {
    expect(grantQuantity(once, 5, 36)).toBe(5)
    expect(grantQuantity(yearly, 5, 36)).toBe(15)
    expect(grantQuantity({}, 5, 36)).toBe(180)
    expect([once, yearly, {}].map(quantityPeriod)).toEqual(['over the whole grant', '/year', '/month'])
  })
})

describe('every surface agrees (Northwinds consultation: first hour free, then $150)', () => {
  it('Results and the slate both come to $150 for two hours', () => {
    session.addService('rc-consultation', 2)
    wizard.syncToSlate()
    expect(budget().grantTotal).toBe(150)
    const [item] = slate.slate.items
    expect(item.oneTimeEstimate).toBe(150)
    expect(slate.totalAnnualCost * 3).toBeCloseTo(150, 6)
  })

  it('an item added outside the wizard follows a change of grant length', () => {
    slate.addItem({ service: 'rc-consultation', quantity: 2 })
    expect(slate.totalAnnualCost).toBeCloseTo(50, 6)
    session.setGrantMonths(12)
    expect(slate.totalAnnualCost).toBeCloseTo(150, 6)
    expect(slate.slate.items[0].oneTimeEstimate).toBe(150)
  })

  it('the DMP prints the charge and the credits once', () => {
    session.addService('rc-consultation', 2)
    session.addService('access-explore', 100000)
    const { buildServiceContext } = useDMPGenerator()
    expect(buildServiceContext('rc-consultation').service).toMatchObject({ total_cost: 150, one_time: true })
    expect(buildServiceContext('access-explore').service.total_estimate).toBe(100000)
  })

  it('the workbench reprices over the plan\'s own grant length', () => {
    session.setGrantMonths(60)
    slate.addItem({ service: 'rc-consultation', quantity: 11 })
    const review = reviewPlan({ tier: 'low', grant_period: { months: 60 }, slate: { items: slate.slate.items } }, config)
    expect(review.findings.some(f => f.code === 'price-moved')).toBe(false)
  })
})

it('the build warns about a billing period the engine would price as monthly', () => {
  const check = (billing_period) => validateConfig({
    tiers: [], categories: [{ slug: 'c' }], mappings: [], bundles: [], dmpTemplates: {}, retention: { schedules: [] },
    services: [{ slug: 'svc', category: 'c', cost_model: { type: 'unit', price: 1, billing_period } }]
  }).warnings.filter(w => w.includes('billing_period'))
  expect(check('onetime')).toHaveLength(1)
  expect(check('one-time')).toHaveLength(0)
  expect(check(undefined)).toHaveLength(0)
})
