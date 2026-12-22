import { describe, it, expect, beforeAll } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { resolveCalculatorTarget, calculatorsForService, monthlyQuantity } from '../src/lib/calculatorTargets.js'
import { computeServiceCost } from '../src/lib/pricing.js'
import { validateConfig } from '../scripts/build-config.js'
import { loadConfigYaml, reader } from './helpers/config.js'

// The CPU calculators used to default to 'hpc-cpu', a slug that never existed.
// The slate priced the unknown service at $0, so every SU estimate read as free.

let services
let calculators

beforeAll(() => {
  const load = (f) => loadConfigYaml(f)
  services = load('services.yaml').services
  calculators = load('calculators.yaml')
})

const bySlug = () => Object.fromEntries(services.map((s) => [s.slug, s]))

describe('calculator slate targets', () => {
  it('every enabled calculator lands on a real service (or none, for api)', () => {
    const known = bySlug()
    for (const [category, ids] of Object.entries(calculators.enabled_calculators)) {
      for (const id of ids) {
        const target = resolveCalculatorTarget(calculators.calculator_config?.[id], category, calculators.default_targets)
        if (category === 'api') {
          expect(target, id).toBeNull() // dollars-over-a-period has no matching service
        } else {
          expect(known[target], `${id} -> ${target}`).toBeDefined()
        }
      }
    }
  })

  it('a CPU calculator result costs more than $0 on its target service', () => {
    const target = bySlug()[calculators.default_targets.cpu]
    expect(target.cost_model.unit_label).toBe('Service Unit') // calculators output SU
    expect(computeServiceCost(target.cost_model, target.subsidies, 50000).monthly).toBeGreaterThan(0)
  })

  it('build-config rejects a calculator pointed at an unknown service', () => {
    const { errors } = validateConfig({
      services: [{ slug: 'hpc-storage' }],
      calculators: {
        enabled_calculators: { cpu: ['simulations'], storage: ['video'] },
        default_targets: { cpu: 'hpc-compute', storage: 'hpc-storage' },
        calculator_config: {}
      }
    })
    expect(errors).toContain('Calculator "simulations" targets unknown service: "hpc-compute"')
    expect(errors.some((e) => e.includes('"video"'))).toBe(false)
  })
})

describe('calculators a service offers on the Estimate step', () => {
  const ids = (slug) => calculatorsForService(bySlug()[slug], calculators).map((c) => c.id)

  it('offers the calculators that count in the unit the service is priced in', () => {
    expect(ids('hpc-storage')).toEqual(calculators.enabled_calculators.storage)
    expect(ids('hpc-compute')).toEqual(calculators.enabled_calculators.cpu)
    expect(ids('hpc-gpu')).toEqual(calculators.enabled_calculators.gpu)
  })

  it('offers none where the units differ, even when they look alike', () => {
    expect(ids('fauxbus-transfer')).toEqual([]) // TB transferred, not TB held
    expect(ids('stratusquo-compute-small')).toEqual([]) // dollars
    expect(calculatorsForService(null, calculators)).toEqual([])
    expect(calculatorsForService(bySlug()['hpc-storage'], null)).toEqual([])
  })

  it('every default target offers its own calculators', () => {
    for (const [category, slug] of Object.entries(calculators.default_targets)) {
      expect(ids(slug), slug).toEqual(calculators.enabled_calculators[category])
    }
  })
})

describe('a job total becomes a monthly quantity', () => {
  it('spreads compute over the period the work happens in', () => {
    expect(monthlyQuantity(45000, 'cpu', 'grant', 36)).toBe(1250)
    expect(monthlyQuantity(45000, 'cpu', 'year', 36)).toBe(3750)
    expect(monthlyQuantity(45000, 'cpu', 'month', 36)).toBe(45000)
  })

  it('rounds up to whole SU and tenths of a GPU-hour', () => {
    expect(monthlyQuantity(100, 'cpu', 'grant', 36)).toBe(3)
    expect(monthlyQuantity(100, 'gpu', 'grant', 36)).toBe(2.8)
    expect(monthlyQuantity(0.3, 'gpu', 'month', 36)).toBe(0.3) // no float creep to 0.4
  })

  it('leaves storage alone: it is a size held all along, not a total', () => {
    expect(monthlyQuantity(2.5, 'storage', 'grant', 36)).toBe(2.5)
  })

  // 100 whole-genome alignments (300 SU each, 1.5x buffer), once, on a 3-year
  // grant.  The slate used to bill all 45,000 SU every month: $104,400.
  it('a one-time job costs about its own price over the grant, not 36 times it', () => {
    const { cost_model, subsidies } = bySlug()['hpc-compute']
    const once = computeServiceCost(cost_model, subsidies, monthlyQuantity(45000, 'cpu', 'grant', 36)).monthly * 36
    const allInOneMonth = computeServiceCost(cost_model, subsidies, 45000).monthly
    expect(allInOneMonth).toBeCloseTo(2900)
    expect(once).toBeCloseTo(3600) // spread out, it misses the volume rate
  })
})
