import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import plannerRoutes from '../src/router/planner.routes.js'
import guidanceRoutes from '../src/router/guidance.routes.js'
import {
  NAV_ICON_NAMES,
  validateNavigation,
  resolveNavigation,
  groupForPath,
  nextCoreGuide,
  leadView,
  guideRoute,
  guideStoreKey,
  countFor,
  doorColumns
} from '../src/lib/navigation.js'
import { NAV_ICONS } from '../src/components/layout/nav/icons.js'

// The header's menus come from config/navigation.yaml and the AI catalog
// (config/ai-guidance/catalog.yaml).  build-config checks their shape; these
// check what the build can't — that every link lands on a real page — and pin
// the resolver and lead-card logic the header draws from.

const shipped = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '..', 'public', 'config.json'), 'utf8')
)

// Every concrete path the router serves (no params in these route files).
function routePaths(routes, base = '') {
  return routes.flatMap((r) => {
    const full = r.path.startsWith('/') ? r.path : `${base.replace(/\/$/, '')}/${r.path}`
    const self = r.redirect ? [] : [full === '' ? '/' : full.replace(/\/$/, '') || '/']
    return [...self, ...routePaths(r.children || [], full)]
  })
}
const ROUTES = new Set(routePaths([...plannerRoutes, ...guidanceRoutes]))

describe('shipped navigation config', () => {
  it('validates with zero errors', () => {
    const { errors } = validateNavigation(shipped)
    expect(errors).toEqual([])
  })

  it('every menu link and guide is a real route', () => {
    const groups = resolveNavigation({ ...shipped, meta: { ...shipped.meta, ai_disclosure: { enabled: true } } })
    const links = groups.flatMap((g) => [
      g.to,
      g.lead?.to,
      ...g.items.map((i) => i.to),
      ...g.sections.flatMap((s) => [s.home, ...s.guides.map((x) => x.to)])
    ]).filter(Boolean)
    expect(links.length).toBeGreaterThan(20)
    expect(links.filter((l) => !ROUTES.has(l))).toEqual([])
  })

  it('the AI home page and the menu read the same catalog', () => {
    const home = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'ai-guidance', 'views', 'AiGuidanceHome.vue'), 'utf8')
    expect(home).toMatch(/catalogSections\(configStore\.config\)/)
    expect(home).not.toMatch(/const phases = \[/)
  })
})

describe('icon names', () => {
  it('the build-time list and the component map hold the same names', () => {
    expect(Object.keys(NAV_ICONS).sort()).toEqual([...NAV_ICON_NAMES].sort())
    for (const name of NAV_ICON_NAMES) expect(NAV_ICONS[name], name).toBeTruthy()
  })
})

describe('validateNavigation', () => {
  const base = () => ({
    navigation: {
      groups: [{ id: 'g', label: 'G', items: [{ to: '/x', label: 'X', blurb: 'b' }] }]
    }
  })

  it('accepts a minimal group', () => {
    expect(validateNavigation(base()).errors).toEqual([])
  })

  it('catches an unknown icon, count and live kind', () => {
    const c = base()
    Object.assign(c.navigation.groups[0].items[0], { icon: 'nope', count: 'widgets', live: 'weather' })
    const { errors } = validateNavigation(c)
    expect(errors.some((e) => e.includes('unknown icon "nope"'))).toBe(true)
    expect(errors.some((e) => e.includes('unknown count "widgets"'))).toBe(true)
    expect(errors.some((e) => e.includes('unknown live "weather"'))).toBe(true)
  })

  it('allows one lead per menu', () => {
    const c = base()
    c.navigation.groups[0].items = [
      { to: '/', label: 'A', live: 'plan' },
      { to: '/b', label: 'B', live: 'plan' }
    ]
    expect(validateNavigation(c).errors.some((e) => e.includes('one lead'))).toBe(true)
  })

  it('rejects a link that is not an app route', () => {
    const c = base()
    c.navigation.groups[0].items[0].to = 'https://example.org'
    expect(validateNavigation(c).errors.some((e) => e.includes('must be an app route'))).toBe(true)
  })

  it('needs the catalog file when a menu asks for it', () => {
    const c = base()
    c.navigation.groups[0].catalog = 'ai_guidance'
    expect(validateNavigation(c).errors.some((e) => e.includes('catalog.yaml'))).toBe(true)
  })

  it('catches a guide listed twice and an unknown card color', () => {
    const c = {
      aiGuidance: {
        catalog: {
          sections: [
            { id: 'a', title: 'A', guides: [{ id: 'x', title: 'X', question: 'q', color: 'plaid' }] },
            { id: 'b', title: 'B', guides: [{ id: 'x', title: 'X again', question: 'q' }] }
          ]
        }
      }
    }
    const { errors } = validateNavigation(c)
    expect(errors.some((e) => e.includes('/ai/x is listed twice'))).toBe(true)
    expect(errors.some((e) => e.includes('unknown color "plaid"'))).toBe(true)
  })
})

describe('resolveNavigation', () => {
  it('drops AI from the menus while ai_disclosure is off, as the old tab did', () => {
    const off = resolveNavigation({ ...shipped, meta: { ...shipped.meta, ai_disclosure: { enabled: false } } })
    const links = off.flatMap((g) => [g.to, g.lead?.to, ...g.items.map((i) => i.to)]).filter(Boolean)
    expect(links.some((l) => l === '/ai' || l.startsWith('/ai/'))).toBe(false)
    expect(off.some((g) => g.sections.length)).toBe(false)
    expect(off.map((g) => g.id)).toEqual(['plan', 'browse'])
  })

  it('lays the home page doors out with no empty column, whatever their number', () => {
    const on = resolveNavigation({ ...shipped, meta: { ...shipped.meta, ai_disclosure: { enabled: true } } })
    const off = resolveNavigation({ ...shipped, meta: { ...shipped.meta, ai_disclosure: { enabled: false } } })
    expect(doorColumns(on.length)).toBe(3)
    expect(doorColumns(off.length)).toBe(2)
    expect([0, 1, 2, 3, 4, 5, 6].map(doorColumns)).toEqual([1, 1, 2, 3, 2, 3, 3])
    // The home page asks the rule rather than assuming three.
    const home = fs.readFileSync(path.resolve(__dirname, '../src/components/wizard/WelcomeStep.vue'), 'utf8')
    expect(home).toMatch(/doorColumns\(doors\.value\.length\)/)
    expect(home).not.toMatch(/class="grid[^"]*lg:grid-cols-3/)
  })

  it('fills live counts from the institution config', () => {
    const groups = resolveNavigation({ ...shipped, meta: { ...shipped.meta, ai_disclosure: { enabled: true } } })
    const services = groups.flatMap((g) => g.items).find((i) => i.to === '/services')
    expect(services.countValue).toBe(shipped.services.length)
    expect(countFor('guides', shipped)).toBe(
      shipped.aiGuidance.catalog.sections.reduce((n, s) => n + s.guides.length, 0)
    )
  })
})

describe('groupForPath', () => {
  const groups = resolveNavigation({ ...shipped, meta: { ...shipped.meta, ai_disclosure: { enabled: true } } })

  it.each([
    ['/', 'plan'],
    ['/tier-check', 'plan'],
    ['/calculators', 'plan'],
    ['/ai', 'ai'],
    ['/ai/data-check', 'ai'],
    ['/ai/clinical/hipaa-deident', 'ai'],
    ['/services', 'browse'],
    ['/glossary', 'browse'],
    ['/about', null]
  ])('%s → %s', (p, id) => {
    expect(groupForPath(groups, p)).toBe(id)
  })
})

describe('nextCoreGuide', () => {
  const sections = [
    { id: 'core', core: true, guides: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }] },
    { id: 'clin', path: 'clinical', guides: [{ id: 'z', title: 'Z' }] }
  ]

  it('starts at the first core guide', () => {
    const n = nextCoreGuide(sections, () => false)
    expect([n.guide.id, n.to, n.done, n.total]).toEqual(['a', '/ai/a', 0, 3])
  })

  it('skips what is done, in any order', () => {
    const done = new Set(['a', 'c'])
    const n = nextCoreGuide(sections, (k) => done.has(k))
    expect([n.guide.id, n.done]).toEqual(['b', 2])
  })

  it('says so when the core is finished', () => {
    const n = nextCoreGuide(sections, () => true)
    expect([n.guide, n.to, n.done]).toEqual([null, null, 3])
  })

  it('routes and keys prefixed sections the way the clinical applets file them', () => {
    expect(guideRoute(sections[1], sections[1].guides[0])).toBe('/ai/clinical/z')
    expect(guideStoreKey(sections[1], sections[1].guides[0])).toBe('clinical-z')
  })
})

describe('leadView', () => {
  const planItem = { live: 'plan', label: 'Your plan', blurb: 'b', to: '/' }
  const guideItem = { live: 'guides', label: 'AI guidance', blurb: 'b', to: '/ai' }

  it('offers to start a plan, then to continue it at the step the stepper shows', () => {
    expect(leadView(planItem, { plan: { started: false } }).cta).toBe('Get started')
    const v = leadView(planItem, { plan: { started: true, step: 4, total: 7, stepLabel: 'Services', tierLabel: 'L2 · Medium Risk' } })
    expect(v.heading).toBe('Step 4 of 7 · Services')
    expect(v.cta).toBe('Continue your plan')
    expect(v.segments).toEqual({ total: 7, done: 3, current: 4 })
  })

  it('says "in progress", not "Step 1 · Welcome", when a started plan is back at the start', () => {
    const v = leadView(planItem, { plan: { started: true, step: 1, total: 7, stepLabel: 'Welcome', tierLabel: 'L2 · Medium Risk' } })
    expect(v.heading).toBe('Plan in progress')
    expect(v.detail).toBe('Data tier L2 · Medium Risk')
    expect(v.segments).toBeNull()
  })

  it('walks the core guides: first, next, all done', () => {
    const guide = { title: 'Data Check', question: 'q?' }
    expect(leadView(guideItem, { guides: { done: 0, total: 6, guide, to: '/ai/data-check' } }).heading).toBe('Start with Data Check')
    expect(leadView(guideItem, { guides: { done: 2, total: 6, guide, to: '/ai/data-check' } }).cta).toBe('Next: Data Check')
    expect(leadView(guideItem, { guides: { done: 6, total: 6, guide: null } }).cta).toBe('See all AI guidance')
  })

  it('draws nothing for an entry that is not a lead', () => {
    expect(leadView({ to: '/glossary' })).toBeNull()
    expect(leadView(null)).toBeNull()
  })
})
