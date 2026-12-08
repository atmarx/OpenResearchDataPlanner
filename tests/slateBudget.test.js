import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useSlateStore } from '@/stores/slateStore'
import { useWizard } from '@/composables/useWizard'
import { computeBudget, sessionPricingContext, sessionSoftwareLines } from '@/lib/pricing'

// The slate and Results used to disagree on the same plan. These drive the real
// wizard → slate sync against the built config (npm run build:config, which CI
// runs before the suite) and check both sides land on one set of numbers.
let config

beforeAll(() => {
  const file = path.resolve(__dirname, '..', 'public', 'config.json')
  config = JSON.parse(fs.readFileSync(file, 'utf8'))
})

let configStore, session, slate, wizard

beforeEach(() => {
  setActivePinia(createPinia())
  configStore = useConfigStore()
  configStore.config = config
  session = useSessionStore()
  slate = useSlateStore()
  wizard = useWizard()
})

// What ResultsStep computes for the current session.
function resultsBudget() {
  return computeBudget(
    session.session.selected_services,
    sessionSoftwareLines(session.session.selected_software, config.software.software),
    {
      servicesBySlug: configStore.servicesBySlug,
      ...sessionPricingContext(session.session, config.retention.schedules),
      fandaRate: config.meta.indirect_costs.default_rate
    }
  )
}

// Video fixed point: Low tier, 3 years, Storage Only (Campus) bundle.
function storageOnlyCampus() {
  session.setClassification('low', [])
  session.setGrantMonths(36)
  session.addService('nwfiles', 10)
  wizard.syncToSlate()
}

describe('1. one archive figure: the slate keeps it out of the grant years', () => {
  it('Storage Only (Campus): Results $30/mo, $1,069 grant, $252 archive, $1,321 direct', () => {
    storageOnlyCampus()
    const b = resultsBudget()
    expect(Math.round(b.monthlyTotal)).toBe(30)
    expect(Math.round(b.grantTotal)).toBe(1069)
    expect(Math.round(b.archiveTotal)).toBe(252)
    expect(Math.round(b.directTotal)).toBe(1321)
  })

  it('slate per-year total is the grant run rate; the archive tail matches Results', () => {
    storageOnlyCampus()
    const b = resultsBudget()
    // Was $440/yr: $356.40 nwfiles + $84 archive folded into every grant year.
    expect(slate.totalAnnualCost).toBeCloseTo(b.grantTotal / 3, 6)
    expect(slate.archiveTotalCost).toBeCloseTo(b.archiveTotal, 6)
    expect(slate.archiveYears).toBe(3)
  })
})

describe('2. the opt-in subsidy reaches the slate and its F&A', () => {
  it('stratusquo-credits halves the slate line, and F&A is charged on the halved figure', () => {
    session.setClassification('medium', [])
    session.setGrantMonths(12)
    session.addService('stratusquo-compute-small', 100)
    session.updateServiceSubsidy('stratusquo-compute-small', 'stratusquo-credits')
    wizard.syncToSlate()

    const item = slate.slate.items.find(i => i.service === 'stratusquo-compute-small')
    const b = resultsBudget()
    expect(item.subsidy).toBe('stratusquo-credits')
    expect(item.monthlyEstimate).toBeCloseTo(b.monthlyTotal, 6) // 50, not 100
    const { perYear } = slate.computeSlateFanda(config.meta.indirect_costs.default_rate)
    expect(perYear.fandaAnnual).toBeCloseTo(b.fanda.amount, 6) // 12-month grant: one year
  })

  it('editing a subsidised slate quantity keeps the subsidy', () => {
    session.setClassification('medium', [])
    session.addService('stratusquo-compute-small', 100)
    session.updateServiceSubsidy('stratusquo-compute-small', 'stratusquo-credits')
    wizard.syncToSlate()
    const item = slate.slate.items.find(i => i.service === 'stratusquo-compute-small')
    slate.updateQuantity(item.id, 200)
    expect(item.monthlyEstimate).toBeCloseTo(100, 6) // 200 x $1 x 50%
  })
})

describe('3. the wizard session is the source of truth for wizard items', () => {
  it('a slate edit reaches Results and survives the next sync', () => {
    storageOnlyCampus()
    const item = slate.slate.items.find(i => i.fromCalculator === 'wizard')
    wizard.updateSlateQuantity(item.id, 20)
    expect(session.session.selected_services[0].estimate).toBe(20)
    wizard.syncToSlate() // what WizardView's watcher does next
    const again = slate.slate.items.find(i => i.fromCalculator === 'wizard')
    expect(again.quantity).toBe(20)
    expect(slate.totalAnnualCost).toBeCloseTo(resultsBudget().grantTotal / 3, 6)
  })

  it('editing the archive line writes the parent service archive_estimate', () => {
    storageOnlyCampus()
    const arch = slate.slate.items.find(i => i.fromCalculator === 'wizard-archive')
    wizard.updateSlateQuantity(arch.id, 2)
    expect(session.session.selected_services[0].archive_estimate).toBe(2)
    wizard.syncToSlate()
    expect(slate.archiveTotalCost).toBeCloseTo(resultsBudget().archiveTotal, 6)
  })

  it('wizard items never merge into an explore item for the same service', () => {
    slate.addItem({ service: 'nwfiles', quantity: 5, fromCalculator: 'documents' })
    storageOnlyCampus()
    wizard.syncToSlate()
    wizard.syncToSlate()
    const nw = slate.slate.items.filter(i => i.service === 'nwfiles')
    expect(nw.map(i => i.quantity).sort((a, b) => a - b)).toEqual([5, 10]) // no ballooning
  })
})

describe('4. Results carries F&A and software, on the slate export base', () => {
  it('F&A: exempt campus storage carries none, the cloud archive it hands off to does', () => {
    storageOnlyCampus()
    const b = resultsBudget()
    // nwfiles is fa_exempt; stratusquo-storage-archive is not.
    expect(b.fanda.amount).toBeCloseTo(b.archiveTotal * 0.54, 6)
    expect(Math.round(b.totalWithFanda)).toBe(1457) // $1,321 + $136
  })

  it('a priced BYOL licence counts over the grant and in the F&A base', () => {
    session.setClassification('medium', [])
    session.setGrantMonths(24)
    session.addSoftware('ls-dyna') // $15,000/yr
    session.addSoftware('cadence') // range estimate — listed, not summed
    wizard.syncToSlate()
    const b = resultsBudget()
    expect(b.softwareTotal).toBe(30000)
    expect(b.fanda.amount).toBeCloseTo(30000 * 0.54, 6)
    expect(b.software.find(s => s.id.toLowerCase().includes('cadence')).grant).toBe(0)
    expect(slate.totalAnnualCost).toBe(15000) // slate per-year total includes it too
  })

  it('slate export F&A (per year x grant years + archive) equals Results F&A', () => {
    session.setClassification('medium', [])
    session.setGrantMonths(36)
    session.addService('nwfiles', 10)
    session.addService('stratusquo-compute-small', 100)
    session.addSoftware('ls-dyna')
    wizard.syncToSlate()
    const b = resultsBudget()
    const { perYear, archive } = slate.computeSlateFanda(0.54)
    expect(perYear.fandaAnnual * 3 + archive.fandaAnnual).toBeCloseTo(b.fanda.amount, 6)
  })
})

describe('video fixed point, locked 2026-11-29 for the IVaC re-capture', () => {
  it('Storage Only (Campus): archive is the F&A-bearing share; total with F&A $1,457', () => {
    storageOnlyCampus()
    const b = resultsBudget()
    // NWFiles is fa_exempt; the Permafrost archive it hands off to is not, so the
    // whole $252 archive is F&A base and Results labels it "carries F&A".
    expect(Math.round(b.fanda.archiveBase)).toBe(252)
    expect(Math.round(b.fanda.amount)).toBe(136)
    expect(Math.round(b.totalWithFanda)).toBe(1457)
  })
})

describe('slate bar count matches Results (one service, its archive alongside)', () => {
  it('Storage Only (Campus) is 1 grant item + 1 archive item', () => {
    storageOnlyCampus()
    expect(slate.grantItems.length).toBe(1)
    expect(slate.archiveItems.length).toBe(1)
  })
})
