// Header navigation — pure logic, no Vue, no DOM.
//
// config/navigation.yaml says what the menus hold; config/ai-guidance/
// catalog.yaml is the AI guide's table of contents, which the AI menu lays out
// as columns.  This module validates both (build-config calls it), resolves
// them into what the header renders (routes, live counts), and works out each
// lead card's one call to action.  The icon NAMES live here so the build can
// check them without importing Vue; the name → component map is
// src/components/layout/nav/icons.js, and tests/navigation.test.js holds the
// two lists together.

import { WALKTHROUGHS_ROUTE, readyVideos } from './walkthroughs.js'

export const NAV_ICON_NAMES = [
  'alert-triangle', 'book', 'book-open', 'calculator', 'clock', 'compass',
  'cpu', 'database', 'file-check', 'file-text', 'flask-conical', 'gauge',
  'graduation-cap', 'grid', 'hard-drive', 'help-circle', 'lightbulb',
  'message-square', 'microscope', 'package', 'play-circle', 'scale', 'server', 'shield',
  'shield-check', 'shield-question', 'sparkles', 'target', 'user-circle',
  'users', 'workflow', 'wrench'
]

// Card accents on the /ai home page.  Categorical, so they stay literal hues
// and don't follow the skin (see AiGuidanceHome's getColorClasses).
export const GUIDE_COLORS = [
  'amber', 'blue', 'purple', 'green', 'indigo', 'red', 'orange', 'slate',
  'cyan', 'violet', 'teal', 'rose', 'yellow', 'emerald', 'sky', 'lime', 'fuchsia'
]

export const COUNT_KEYS = ['services', 'categories', 'software', 'glossary', 'calculators', 'guides', 'walkthroughs']

// How a count reads beside its entry: "14 calculators", never a bare "14".
export const COUNT_NOUNS = {
  services: ['service', 'services'],
  categories: ['category', 'categories'],
  software: ['title', 'titles'],
  glossary: ['term', 'terms'],
  calculators: ['calculator', 'calculators'],
  guides: ['guide', 'guides'],
  walkthroughs: ['video', 'videos']
}

export function countText(key, n) {
  const [one, many] = COUNT_NOUNS[key] || ['', '']
  return `${n} ${n === 1 ? one : many}`.trim()
}
export const LIVE_KINDS = ['plan', 'guides']
export const CATALOGS = ['ai_guidance']

// ---------------------------------------------------------------- catalog

/** The AI catalog's sections, or [] when the file is absent. */
export function catalogSections(config) {
  return config?.aiGuidance?.catalog?.sections || []
}

/** Route for a guide: /ai/<section.path>/<guide.id>, path optional. */
export function guideRoute(section, guide) {
  return section?.path ? `/ai/${section.path}/${guide.id}` : `/ai/${guide.id}`
}

/**
 * The key the AI guidance store files a guide's completion under.  The general
 * track uses the route segment; the clinical applets prefix theirs (see
 * ClinicalGuidanceHome: APPLET_ID is `clinical-` + the route id).
 */
export function guideStoreKey(section, guide) {
  return section?.path ? `${section.path}-${guide.id}` : guide.id
}

/**
 * The core section's next step.  `isComplete(storeKey)` is the AI store's
 * check.  Returns { section, guide, to, done, total } — guide/to are null
 * once every core guide is done.
 */
export function nextCoreGuide(sections, isComplete = () => false) {
  const core = sections.find(s => s.core) || sections[0]
  if (!core) return null
  const guides = core.guides || []
  const done = guides.filter(g => isComplete(guideStoreKey(core, g))).length
  const next = guides.find(g => !isComplete(guideStoreKey(core, g))) || null
  return {
    section: core,
    guide: next,
    to: next ? guideRoute(core, next) : null,
    done,
    total: guides.length
  }
}

// ---------------------------------------------------------------- counts

export function countFor(key, config) {
  switch (key) {
    case 'services': return config?.services?.length ?? 0
    case 'categories': return config?.categories?.length ?? 0
    case 'software': return config?.software?.software?.length ?? 0
    case 'glossary': return config?.acronyms?.acronyms?.length ?? 0
    case 'calculators':
      return Object.values(config?.calculators?.enabled_calculators || {}).flat().length
    case 'guides':
      return catalogSections(config).reduce((n, s) => n + (s.guides?.length || 0), 0)
    case 'walkthroughs': return readyVideos(config).length
    default: return null
  }
}

// ---------------------------------------------------------------- resolve

/**
 * Turn config into what the header draws.  AI content rides
 * meta.ai_disclosure.enabled, as the old AI Guide tab did: while it's off, the
 * AI catalog and any /ai entry drop out of the menus (/ai stays reachable by
 * URL).  The walkthroughs entry drops out while no video is ready.  A group
 * left with nothing in it drops too.
 */
export function resolveNavigation(config) {
  const groups = config?.navigation?.groups || []
  const aiOn = !!config?.meta?.ai_disclosure?.enabled
  const hasVideos = readyVideos(config).length > 0
  const isAi = (to) => typeof to === 'string' && (to === '/ai' || to.startsWith('/ai/'))

  return groups
    .map(g => {
      const items = (g.items || [])
        .filter(i => aiOn || !isAi(i.to))
        .filter(i => i.to !== WALKTHROUGHS_ROUTE || hasVideos)
        .map(i => {
          const countValue = i.count ? countFor(i.count, config) : null
          return { ...i, countValue, countLabel: countValue ? countText(i.count, countValue) : null }
        })
      const sections = g.catalog === 'ai_guidance' && aiOn
        ? catalogSections(config).map(s => ({
            ...s,
            guides: (s.guides || []).map(guide => ({ ...guide, to: guideRoute(s, guide), storeKey: guideStoreKey(s, guide) }))
          }))
        : []
      const to = !aiOn && isAi(g.to) ? null : g.to || null
      return {
        id: g.id,
        label: g.label,
        blurb: g.blurb || '',
        icon: g.icon || null,
        to,
        toLabel: g.to_label || 'See all',
        lead: items.find(i => i.live) || null,
        items: items.filter(i => !i.live),
        sections
      }
    })
    .filter(g => g.lead || g.items.length || g.sections.length)
}

/**
 * How many columns the home page's doors sit in, for a given number of doors.
 * Three is the shipped layout (Plan / AI in Research / Browse); with the AI
 * content off there are two, and a school can add or drop menus.  The point is
 * never to leave an empty column: 1 → 1, 2 → 2, 3 → 3, 4 → 2 (two rows of
 * two), 5 or more → 3.
 */
export function doorColumns(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0))
  if (n <= 1) return 1
  if (n === 2 || n === 4) return 2
  return 3
}

/** Every route a group reaches, for deciding which menu "you are in". */
function groupRoutes(group) {
  return [
    group.to,
    group.lead?.to,
    ...group.items.map(i => i.to),
    ...group.sections.flatMap(s => [s.home, ...s.guides.map(g => g.to)])
  ].filter(Boolean)
}

/**
 * Which group the current path belongs to.  '/' only matches exactly; other
 * routes match themselves and anything below them, longest match wins (so
 * /ai/clinical/... lands in the AI group even if another group lists /ai).
 */
export function groupForPath(groups, path) {
  let best = null
  let bestLen = -1
  for (const g of groups) {
    for (const r of groupRoutes(g)) {
      const hit = r === '/' ? path === '/' : path === r || path.startsWith(r + '/')
      if (hit && r.length > bestLen) { best = g.id; bestLen = r.length }
    }
  }
  return best
}

// ---------------------------------------------------------------- validate

/**
 * Shape checks for navigation.yaml and the AI catalog.  Route existence needs
 * the router, which build-config can't load (it imports Vue components), so
 * tests/navigation.test.js checks every `to` against the real routes.
 */
export function validateNavigation(config) {
  const errors = []
  const warnings = []
  const icon = (where, name) => {
    if (name != null && !NAV_ICON_NAMES.includes(name)) {
      errors.push(`${where}: unknown icon "${name}" (known: ${NAV_ICON_NAMES.join(', ')})`)
    }
  }
  const route = (where, to) => {
    if (to != null && (typeof to !== 'string' || !to.startsWith('/'))) {
      errors.push(`${where}: "to" must be an app route starting with "/", got ${JSON.stringify(to)}`)
    }
  }

  const nav = config?.navigation
  if (nav) {
    if (!Array.isArray(nav.groups) || nav.groups.length === 0) {
      errors.push('navigation: "groups" must be a non-empty list')
    }
    const groupIds = new Set()
    for (const [gi, g] of (nav.groups || []).entries()) {
      const where = `navigation group ${g?.id ? `"${g.id}"` : `#${gi + 1}`}`
      if (!g?.id) errors.push(`${where}: missing "id"`)
      else if (groupIds.has(g.id)) errors.push(`${where}: duplicate id`)
      else groupIds.add(g.id)
      if (!g?.label) errors.push(`${where}: missing "label"`)
      icon(where, g?.icon)
      route(where, g?.to)
      if (g?.catalog != null && !CATALOGS.includes(g.catalog)) {
        errors.push(`${where}: unknown catalog "${g.catalog}" (known: ${CATALOGS.join(', ')})`)
      }
      if (g?.catalog === 'ai_guidance' && catalogSections(config).length === 0) {
        errors.push(`${where}: catalog ai_guidance needs config/ai-guidance/catalog.yaml with sections`)
      }
      const items = g?.items || []
      if (!items.length && !g?.catalog) errors.push(`${where}: needs "items" or a "catalog"`)
      let live = 0
      for (const [ii, it] of items.entries()) {
        const iw = `${where} item ${it?.label ? `"${it.label}"` : `#${ii + 1}`}`
        if (!it?.to) errors.push(`${iw}: missing "to"`)
        route(iw, it?.to)
        if (!it?.label) errors.push(`${iw}: missing "label"`)
        if (!it?.blurb) warnings.push(`${iw}: no "blurb" — the menu reads best with one line on what it's for`)
        icon(iw, it?.icon)
        if (it?.count != null && !COUNT_KEYS.includes(it.count)) {
          errors.push(`${iw}: unknown count "${it.count}" (known: ${COUNT_KEYS.join(', ')})`)
        }
        if (it?.live != null) {
          live++
          if (!LIVE_KINDS.includes(it.live)) {
            errors.push(`${iw}: unknown live "${it.live}" (known: ${LIVE_KINDS.join(', ')})`)
          }
          if (it.live === 'guides' && catalogSections(config).length === 0) {
            errors.push(`${iw}: live "guides" needs config/ai-guidance/catalog.yaml`)
          }
        }
      }
      if (live > 1) errors.push(`${where}: ${live} items are "live"; a menu has one lead`)
    }
  }

  const sections = catalogSections(config)
  const sectionIds = new Set()
  const routes = new Set()
  for (const [si, s] of sections.entries()) {
    const where = `ai-guidance catalog section ${s?.id ? `"${s.id}"` : `#${si + 1}`}`
    if (!s?.id) errors.push(`${where}: missing "id"`)
    else if (sectionIds.has(s.id)) errors.push(`${where}: duplicate id`)
    else sectionIds.add(s.id)
    if (!s?.title) errors.push(`${where}: missing "title"`)
    route(where, s?.home)
    if (!Array.isArray(s?.guides) || !s.guides.length) errors.push(`${where}: "guides" must be a non-empty list`)
    for (const [gi, guide] of (s?.guides || []).entries()) {
      const gw = `${where} guide ${guide?.id ? `"${guide.id}"` : `#${gi + 1}`}`
      if (!guide?.id) { errors.push(`${gw}: missing "id"`); continue }
      const r = guideRoute(s, guide)
      if (routes.has(r)) errors.push(`${gw}: ${r} is listed twice`)
      routes.add(r)
      if (!guide.title) errors.push(`${gw}: missing "title"`)
      if (!guide.question) warnings.push(`${gw}: no "question" — it's the guide's blurb`)
      icon(gw, guide.icon)
      if (guide.color != null && !GUIDE_COLORS.includes(guide.color)) {
        errors.push(`${gw}: unknown color "${guide.color}" (known: ${GUIDE_COLORS.join(', ')})`)
      }
      if (guide.reviewed != null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(guide.reviewed))) {
        errors.push(`${gw}: "reviewed" must be a quoted "YYYY-MM" (got ${JSON.stringify(guide.reviewed)})`)
      }
    }
  }
  const rw = config?.aiGuidance?.catalog?.review_window_months
  if (rw != null && !(Number.isInteger(rw) && rw >= 0)) {
    errors.push(`ai-guidance catalog: review_window_months must be a whole number of months (0 turns the check off), got ${JSON.stringify(rw)}`)
  }
  if (sections.length && sections.filter(s => s.core).length > 1) {
    errors.push('ai-guidance catalog: more than one section is "core"')
  }

  return { errors, warnings }
}

// ---------------------------------------------------------------- lead card

/**
 * What a lead card says, given its item and the live state: one heading, one
 * detail line, one call to action, and the segmented strip.  The header menus
 * and the home page's front doors both draw from this, so "where am I" and
 * "what next" never disagree between them.
 *
 * plan:   { started, step, total, stepLabel, tierLabel }
 * guides: nextCoreGuide()'s result
 */
export function leadView(item, { plan = null, guides = null } = {}) {
  if (!item) return null
  if (item.live === 'plan') {
    if (!plan?.started) {
      return {
        eyebrow: item.label,
        heading: 'Start a plan',
        detail: item.blurb,
        cta: 'Get started',
        to: item.to,
        segments: null
      }
    }
    // Back on Welcome with choices made: the wizard doesn't remember how far
    // you got, so say "in progress" rather than "Step 1 of 7 · Welcome".
    const atStart = !plan.step || plan.step <= 1
    return {
      eyebrow: item.label,
      heading: atStart || !plan.stepLabel ? 'Plan in progress' : `Step ${plan.step} of ${plan.total} · ${plan.stepLabel}`,
      detail: plan.tierLabel ? `Data tier ${plan.tierLabel}` : 'No data tier chosen yet',
      cta: 'Continue your plan',
      to: item.to,
      segments: atStart ? null : { total: plan.total, done: Math.max(plan.step - 1, 0), current: plan.step }
    }
  }
  if (item.live === 'guides') {
    const g = guides
    if (!g) return null
    if (!g.done) {
      return {
        eyebrow: item.label,
        heading: g.guide ? `Start with ${g.guide.title}` : item.label,
        detail: g.guide?.question || item.blurb,
        cta: 'Start here',
        to: g.to || item.to,
        segments: { total: g.total, done: 0, current: 1 }
      }
    }
    if (g.guide) {
      return {
        eyebrow: item.label,
        heading: `${g.done} of ${g.total} core guides done`,
        detail: `Next: ${g.guide.title} — ${g.guide.question}`,
        cta: `Next: ${g.guide.title}`,
        to: g.to,
        segments: { total: g.total, done: g.done, current: g.done + 1 }
      }
    }
    return {
      eyebrow: item.label,
      heading: `All ${g.total} core guides done`,
      detail: 'The rest are here for when a question comes up.',
      cta: 'See all AI guidance',
      to: item.to,
      segments: { total: g.total, done: g.total, current: 0 }
    }
  }
  return null
}
