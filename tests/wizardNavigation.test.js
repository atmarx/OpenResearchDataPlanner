import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { createPinia, setActivePinia } from 'pinia'
import { planTierChange, planRemovesSomething, resolveStep } from '../src/lib/tierChange.js'
import { useSessionStore } from '../src/stores/sessionStore.js'

// Real config, so a mappings.yaml / retention.yaml change that breaks the
// tier-change rules fails here rather than in a researcher's session.
let mappings
let schedules

function load(file) {
  return yaml.load(fs.readFileSync(path.resolve(__dirname, '..', 'config', file), 'utf8'))
}

beforeAll(() => {
  mappings = load('mappings.yaml').mappings
  schedules = load('retention.yaml').schedules
})

const FULL_FLOW = ['welcome', 'tier-select', 'grant-period', 'retention', 'service-select', 'software', 'estimate', 'results']
const NO_RETENTION = FULL_FLOW.filter(s => s !== 'retention')
const RESTRICTED_FLOW = ['welcome', 'tier-select', 'consultation']

function session(overrides = {}) {
  return {
    tier: 'medium',
    selected_services: [],
    selected_software: [],
    retention: { schedules: [], longest_years: 3, archive_ratio: 0.7 },
    ...overrides
  }
}

describe('planTierChange — only what the new tier does not offer', () => {
  it('L2 → L3 drops HPC services L3 has no mapping for, keeps the StratusQuo ones', () => {
    const s = session({
      selected_services: [
        { service_slug: 'hpc-compute', estimate: 1000 },
        { service_slug: 'hpc-storage', estimate: 10 },
        { service_slug: 'stratusquo-compute-small', estimate: 100 }
      ]
    })
    const plan = planTierChange(s, 'high', mappings, schedules)
    expect(plan.services.sort()).toEqual(['hpc-compute', 'hpc-storage'])
    expect(planRemovesSomething(plan)).toBe(true)
  })

  it('a switch that keeps every service removes nothing', () => {
    const s = session({ selected_services: [{ service_slug: 'stratusquo-compute-small', estimate: 100 }] })
    const plan = planTierChange(s, 'high', mappings, schedules)
    expect(plan.services).toEqual([])
    expect(planRemovesSomething(plan)).toBe(false)
  })

  it('drops retention schedules the new tier does not list, recomputing the horizon', () => {
    const s = session({
      tier: 'high',
      retention: { schedules: ['irb-human-subjects', 'federal-grant-standard'], longest_years: 20 }
    })
    const plan = planTierChange(s, 'medium', mappings, schedules)
    expect(plan.schedules).toEqual(['irb-human-subjects']) // IRB is high-only
    expect(plan.longestYears).toBe(3)                      // federal standard survives
  })
})

describe('resolveStep — a stale step lands somewhere the flow has', () => {
  it('restricted flow sends a post-tier step (questionnaire landing) to consultation', () => {
    expect(resolveStep('grant-period', RESTRICTED_FLOW, FULL_FLOW)).toBe('consultation')
    expect(resolveStep('results', RESTRICTED_FLOW, FULL_FLOW)).toBe('consultation')
  })

  it('leaving the restricted flow sends consultation back to tier-select', () => {
    expect(resolveStep('consultation', NO_RETENTION, FULL_FLOW)).toBe('tier-select')
  })

  it('a dropped retention step falls back to grant-period', () => {
    expect(resolveStep('retention', NO_RETENTION, FULL_FLOW)).toBe('grant-period')
  })

  it('leaves a valid step alone', () => {
    expect(resolveStep('estimate', NO_RETENTION, FULL_FLOW)).toBe('estimate')
  })
})

describe('sessionStore — navigation keeps selections, tier change prunes only the invalid', () => {
  beforeEach(() => setActivePinia(createPinia()))

  function seeded(store) {
    store.setClassification('medium', [])
    store.addService('hpc-compute', 1000)
    store.addService('stratusquo-compute-small', 100)
    store.addSoftware('matlab')
    store.setGrantMonths(24)
    for (const s of ['welcome', 'tier-select', 'grant-period', 'service-select', 'software', 'estimate']) {
      store.completeStep(s)
    }
  }

  it('back-navigation is a view change only — nothing to clear', () => {
    const store = useSessionStore()
    seeded(store)
    // The old destructive path is gone; going back is just setStep.
    expect(store.clearStepsFrom).toBeUndefined()
    store.setStep('software')
    store.setStep('service-select')
    store.setStep('grant-period')
    expect(store.session.selected_services).toHaveLength(2)
    expect(store.session.selected_software).toHaveLength(1)
  })

  it('changing grant length keeps services and software', () => {
    const store = useSessionStore()
    seeded(store)
    store.setGrantMonths(60)
    expect(store.session.grant_period.months).toBe(60)
    expect(store.session.selected_services).toHaveLength(2)
    expect(store.session.selected_software).toHaveLength(1)
  })

  it('applyTierChange removes only the planned services and resets later progress', () => {
    const store = useSessionStore()
    seeded(store)
    const plan = planTierChange(store.session, 'high', mappings, schedules)
    store.applyTierChange('high', ['hipaa'], plan)

    expect(store.session.tier).toBe('high')
    expect(store.session.classification_flags).toEqual(['hipaa'])
    expect(store.session.selected_services.map(s => s.service_slug)).toEqual(['stratusquo-compute-small'])
    expect(store.session.selected_services[0].estimate).toBe(100) // estimate survives
    expect(store.session.selected_software).toHaveLength(1)
    expect(store.session.grant_period.months).toBe(24)
    // High adds a retention step — progress past tier-select resets so the
    // stepper can't jump over it.
    expect(store.session.completed_steps.sort()).toEqual(['tier-select', 'welcome'])
  })

  it('re-applying the same tier (questionnaire flags) keeps progress', () => {
    const store = useSessionStore()
    seeded(store)
    store.applyTierChange('medium', ['ferpa'], null)
    expect(store.session.classification_flags).toEqual(['ferpa'])
    expect(store.session.completed_steps).toContain('estimate')
  })
})
