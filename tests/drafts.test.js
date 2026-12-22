import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useSlateStore } from '@/stores/slateStore'
import { useDraftsStore } from '@/stores/draftsStore'
import { useWizard } from '@/composables/useWizard'
import { readPlanFile, writePlanFile, planFileName, summarizePlan } from '@/lib/planFile'
import { contactHref, progressText, supportEmailHref } from '@/lib/helpContact'

let config
beforeAll(() => {
  config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'public', 'config.json'), 'utf8'))
})

// A browser: one localStorage, and a sessionStorage per tab.
function storage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: (k) => { m.delete(k) }
  }
}
const local = () => JSON.parse(localStorage.getItem('odp-drafts'))?.drafts || []

function openTab(tabStorage = storage()) {
  const tab = { tabStorage }
  tab.focus = () => {
    vi.stubGlobal('sessionStorage', tabStorage)
    setActivePinia(tab.pinia)
  }
  tab.pinia = createPinia()
  tab.focus()
  useConfigStore().config = config
  tab.session = useSessionStore()
  tab.slate = useSlateStore()
  tab.session.loadFromLocalStorage()
  tab.drafts = useDraftsStore()
  tab.drafts.initialize()
  return tab
}

beforeEach(() => { vi.stubGlobal('localStorage', storage()) })
afterEach(() => { vi.unstubAllGlobals() })

function fill(tab, { tier = 'low', service = 'nwfiles', estimate = 10 } = {}) {
  tab.session.setClassification(tier, [])
  tab.session.addService(service, estimate)
}

describe('saved plans', () => {
  it('files a plan once it holds something, and keeps it current', async () => {
    const t = openTab()
    expect(local()).toEqual([])
    fill(t)
    await nextTick()
    expect(local()).toHaveLength(1)
    t.session.updateServiceEstimate('nwfiles', 25)
    await nextTick()
    expect(local()).toHaveLength(1)
    expect(local()[0].session.selected_services[0].estimate).toBe(25)
  })

  it('picks up the single plan people had before plans were saved', () => {
    localStorage.setItem('odp-session', JSON.stringify({
      id: 'old', tier: 'low', current_step: 'estimate',
      selected_services: [{ service_slug: 'onedrive', estimate: 2 }], selected_software: []
    }))
    const t = openTab()
    expect(t.drafts.drafts.map((d) => d.session.id)).toEqual(['old'])
    expect(t.session.session.selected_services[0].service_slug).toBe('owncloud')
    expect(localStorage.getItem('odp-session')).toBeTruthy() // an older version still finds it
  })

  it('starting a new plan keeps the old one, and nothing crosses over', async () => {
    const t = openTab()
    fill(t)
    t.slate.addItem({ service: 'hpc-compute', quantity: 1250, unit: 'SU', fromCalculator: 'statistics' })
    const first = t.drafts.activeId
    t.drafts.startNew()
    expect(t.session.session.tier).toBeNull()
    expect(t.slate.isEmpty).toBe(true)
    fill(t, { tier: 'high', service: 'owncloud', estimate: 3 })
    await nextTick()
    expect(local()).toHaveLength(2)

    t.drafts.open(first)
    expect(t.session.session.tier).toBe('low')
    expect(t.session.selectedServiceSlugs).toEqual(['nwfiles'])
    expect(t.slate.slate.items.map((i) => [i.service, i.quantity])).toEqual([['hpc-compute', 1250]])
    expect(t.slate.slate.items[0].annualEstimate).toBeCloseTo(1200) // priced again on the way in
  })

  it('a calculator item comes back in a new browser window', async () => {
    const t = openTab()
    t.slate.addItem({ service: 'hpc-compute', quantity: 1250, unit: 'SU', fromCalculator: 'statistics' })
    await nextTick()
    const later = openTab() // new tab: empty sessionStorage
    // odp-session is only written once the wizard is used; the plan is in the list either way
    later.drafts.open(t.session.session.id)
    expect(later.slate.slate.items.map((i) => i.quantity)).toEqual([1250])
  })

  it('renames, copies and deletes, the open plan included', async () => {
    const t = openTab()
    fill(t)
    await nextTick()
    const id = t.drafts.activeId
    t.drafts.rename(id, '  R01 genomics ')
    expect(t.drafts.activeName).toBe('R01 genomics')
    t.drafts.duplicate(id)
    expect(local().map((d) => d.session.name)).toEqual(['R01 genomics', 'R01 genomics (copy)'])
    expect(new Set(local().map((d) => d.session.id)).size).toBe(2)
    t.drafts.remove(id)
    await nextTick()
    expect(local().map((d) => d.session.name)).toEqual(['R01 genomics (copy)'])
    expect(t.session.session.tier).toBeNull()
  })
})

describe('two tabs', () => {
  it('on two plans, neither overwrites the other, and a reload stays put', async () => {
    const a = openTab()
    fill(a)
    await nextTick()
    const b = openTab()
    b.drafts.startNew()
    fill(b, { tier: 'high', service: 'owncloud', estimate: 3 })
    await nextTick()

    a.focus()
    a.session.updateServiceEstimate('nwfiles', 99)
    await nextTick()
    expect(local().map((d) => d.session.selected_services[0].estimate).sort()).toEqual([3, 99])

    // odp-session now holds A's plan; reloading B must still bring back B's
    const id = b.drafts.activeId
    const again = openTab(b.tabStorage)
    expect(again.drafts.activeId).toBe(id)
    expect(again.session.selectedServiceSlugs).toEqual(['owncloud'])
  })

  it('on one plan, they follow each other without echoing forever', async () => {
    const a = openTab()
    fill(a)
    await nextTick()
    const b = openTab()
    expect(b.drafts.activeId).toBe(a.drafts.activeId)
    b.session.setStep('results')
    b.session.updateServiceEstimate('nwfiles', 42)
    await nextTick()

    const tabs = [a, b]
    let writes = 0
    const setItem = localStorage.setItem
    localStorage.setItem = (k, v) => { if (k === 'odp-drafts') writes++; setItem(k, v) }
    for (let i = 0; i < 10; i++) {
      const before = writes
      const tab = tabs[i % 2]
      tab.focus()
      tab.drafts.onStorage({ key: 'odp-drafts' })
      await nextTick()
      if (i > 1 && writes === before) break
    }
    expect(a.session.session.selected_services[0].estimate).toBe(42)
    expect(a.session.currentStep).not.toBe('results') // each tab keeps its own step
    expect(writes).toBeLessThan(4)
  })
})

describe('when the browser misbehaves', () => {
  it('says so when plans cannot be stored, and recovers', async () => {
    const t = openTab()
    const setItem = localStorage.setItem
    localStorage.setItem = () => { throw new Error('QuotaExceededError') }
    fill(t)
    await nextTick()
    expect(t.drafts.saveFailed).toBe(true)
    localStorage.setItem = setItem
    t.drafts.saveActive()
    expect(t.drafts.saveFailed).toBe(false)
    expect(local()).toHaveLength(1)
  })

  it('keeps a damaged list aside instead of wiping it', async () => {
    localStorage.setItem('odp-drafts', '{"drafts": [tru')
    const t = openTab()
    fill(t)
    await nextTick()
    expect(localStorage.getItem('odp-drafts-unreadable')).toBe('{"drafts": [tru')
    expect(local()).toHaveLength(1)
  })
})

describe('plan files', () => {
  function plan() {
    const t = openTab()
    t.session.setClassification('medium', ['ferpa'])
    t.session.setGrantPeriod('2027-01-01', '2030-01-01')
    t.session.addService('hpc-compute', 5000)
    t.session.addService('nwfiles', 10)
    t.session.addSoftware(config.software.software[0].slug)
    t.session.setName('Coastal: R01/A')
    t.slate.addItem({ service: 'hpc-gpu', quantity: 20, unit: 'GPU-hour', fromCalculator: 'ml-training', calculatorInputs: { training_runs: 4 } })
    return t
  }

  it('goes out and comes back the same', () => {
    const t = plan()
    const before = t.drafts.activeId
    const file = writePlanFile({ session: t.session.session, slate: t.slate.planSnapshot() }, { institution: 'X' })
    const r = t.drafts.importFile(file)
    expect(r).toMatchObject({ ok: true, name: 'Coastal: R01/A', left_out: [] })
    expect(t.drafts.activeId).toBe(before) // joins the list, doesn't take over
    expect(r.id).not.toBe(before)
    const strip = ({ id, created_at, updated_at, template_version, cost_summary, ...s }) => s
    const got = t.drafts.drafts.find((d) => d.session.id === r.id)
    expect(strip(got.session)).toEqual(strip(JSON.parse(JSON.stringify(t.session.session))))
    t.drafts.open(r.id)
    expect(t.slate.slate.items.map((i) => [i.service, i.quantity])).toEqual([['hpc-gpu', 20]])
    expect(planFileName({ session: t.session.session }, new Date('2026-12-22'))).toBe('coastal-r01-a-2026-12-22.plan.json')
  })

  it('leaves out what this site does not list, and says what', () => {
    const r = readPlanFile(JSON.stringify({ session: {
      tier: 'low',
      selected_services: [{ service_slug: 'nwfiles', estimate: 5 }, { service_slug: 'other-school-disk', estimate: 5 }],
      selected_software: [{ software_slug: 'made-up' }]
    } }), config)
    expect(r.session.selected_services.map((s) => s.service_slug)).toEqual(['nwfiles'])
    expect(r.left_out).toEqual(['other-school-disk', 'made-up'])
  })

  // The DMP preview prints dates and flags as HTML.
  it('lets no markup through from a hostile file', () => {
    const x = '<img src=x onerror=alert(1)>'
    const r = readPlanFile(JSON.stringify({ session: {
      tier: x, current_step: x, completed_steps: [x], classification_flags: [x, 'ferpa'],
      grant_period: { start_date: x, end_date: x, months: x },
      retention: { schedules: [x], longest_years: x, archive_ratio: x },
      selected_services: [{ service_slug: 'nwfiles', estimate: x, use_subsidy: x, archive_estimate: x,
        sizing: { type: x, hourly_rate: 1, hours_per_month: 10, count: 1 } }, { service_slug: '__proto__' }, { service_slug: 'constructor' }, null, 7],
      selected_software: 'no', extra: x
    }, slate: { items: [{ service: 'nwfiles', quantity: x, unit: x, fromCalculator: x, calculatorInputs: { [x]: x } }], contact: x } }), config)
    expect(r.ok).toBe(true)
    expect(JSON.stringify(r)).not.toMatch(/[<>]/)
    expect(r.session.selected_services).toHaveLength(1)
    expect(r.session.classification_flags).toEqual(['ferpa'])
    expect(r.session.grant_period).toEqual({ start_date: null, end_date: null, months: 36 })
    expect(r.session.selected_services[0]).toMatchObject({ estimate: null, use_subsidy: null })
  })

  it('turns away what is not a plan, in words', () => {
    for (const bad of ['', 'hello', '[]', 'null', '{"a":1}', '{"schema_version":"1.3","slate":{}}']) {
      const r = readPlanFile(bad, config)
      expect(r.ok, bad).toBe(false)
      expect(r.error).toMatch(/\w+/)
    }
  })

  it('the list shows the yearly cost the slate shows', () => {
    const t = plan()
    useWizard().syncToSlate()
    const s = summarizePlan({ session: t.session.session, slate: t.slate.planSnapshot() }, config, useConfigStore().servicesBySlug)
    expect(s.annual).toBeCloseTo(t.slate.totalAnnualCost)
    expect(s.services).toBe(3)
  })
})

describe('Get Help contacts', () => {
  const email = { action: { type: 'email', address: 'rc@school.edu', subject_template: 'Help & more', include_state: true } }

  it('writes an email with the researcher\'s progress', () => {
    const progress = progressText(
      { tier: 'low', selected_services: [{ service_slug: 'a', estimate: 5 }] },
      { stepLabel: 'Estimates', tiersBySlug: { low: { name: 'Low Risk' } }, servicesBySlug: { a: { name: 'Disk', cost_model: { unit_label: 'TB' } } } }
    )
    const href = contactHref(email, progress)
    expect(href).toMatch(/^mailto:rc@school\.edu\?subject=Help%20%26%20more&body=/)
    expect(decodeURIComponent(href)).toContain('- Disk: 5 TB')
    expect(contactHref(email, 'x'.repeat(9000)).length).toBeLessThan(2500)
  })

  it('has no button for a contact that leads nowhere', () => {
    expect(contactHref({ action: { type: 'external_link', url: 'https://school.edu/book' } })).toBe('https://school.edu/book')
    for (const url of ['javascript:alert(1)', '//evil.example', '', null]) {
      expect(contactHref({ action: { type: 'external_link', url } })).toBeNull()
    }
    expect(contactHref({ action: { type: 'email', address: '' } })).toBeNull()
    expect(contactHref({})).toBeNull()
    expect(supportEmailHref({}, 's', 'b')).toBeNull()
  })

  it('only the demo layer is a demo site', () => {
    expect(config.meta.demo_site).toBe(true)
    expect(fs.readFileSync(path.resolve(__dirname, '..', 'config', 'meta.yaml'), 'utf8')).toMatch(/^demo_site: false$/m)
  })
})
