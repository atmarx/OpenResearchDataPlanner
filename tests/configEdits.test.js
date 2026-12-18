import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { marked } from 'marked'
import {
  identityOf, formatPath, parsePath, getAt, setAt, walkLeaves, labelFor, fileFor,
  squash, htmlToText, buildIndex, lookup, unitOf, corroborated, SHORT_TEXT,
  coerce, kindOf, applyChanges, buildChangeSet, summarize, parseChangeSet, spotOf,
  CHANGE_SET_FORMAT
} from '../src/lib/configEdits.js'

// Suggest-edits mode: a reviewer clicks text on the site, and the click has
// to land on the right value in the config.  Nothing on the page is tagged;
// the config is indexed by its own words.

const renderMarkdown = s => marked.parse(String(s), { breaks: false })

const config = {
  meta: { site: { title: 'Research Data Planner', tagline: 'Plan your data.' } },
  services: [
    { slug: 'hot', name: 'Hot Storage', category: 'storage', description: 'Storage you read every day', long_description: 'Fast object storage.\n\n**Pass-through** pricing, no markup.\n', cost_model: { type: 'unit', unit: 'TB', price: 23 } },
    { slug: 'cold', name: 'Cold Storage', category: 'storage', description: 'Storage you rarely read', cost_model: { type: 'unit', unit: 'TB', price: 4 } }
  ],
  mappings: [
    { service: 'hot', tier: 'low', approval: 'automatic', notes: 'Enable soft delete and access logging.' },
    { service: 'hot', tier: 'high', approval: 'review', notes: 'Private endpoints only.' }
  ],
  explainers: {
    'overhead': { title: 'Why does this cost money?', table: { columns: ['', 'What it costs'], rows: [['The commons', 'Free to you'], ['Your part', 'Our rate']] } }
  },
  dmpTemplates: { 'hot/default': 'Storage you read every day' }
}

describe('naming a value in the config', () => {
  it('tells list entries apart the way a layer file does', () => {
    expect(identityOf(config.services)).toBe('slug')
    expect(identityOf(config.mappings)).toBe('@')
    expect(identityOf([{ term: 'HPC' }, { term: 'GPU' }])).toBe('term')
    expect(identityOf([['a', 'b'], ['c', 'd']])).toBeNull()
    expect(identityOf([{ slug: 'a' }, { slug: 'a' }])).toBeNull()   // not unique: not an identity
    expect(identityOf([])).toBeNull()
  })

  it('writes a path as text and reads it back', () => {
    const cases = [
      [{ key: 'services' }, { by: 'slug', id: 'hot' }, { key: 'cost_model' }, { key: 'price' }],
      [{ key: 'mappings' }, { service: 'hot', tier: 'high' }, { key: 'notes' }],
      [{ key: 'explainers' }, { key: 'overhead' }, { key: 'table' }, { key: 'rows' }, { index: 1 }, { index: 0 }],
      [{ key: 'help' }, { key: 'a key. with [odd] bits' }, { key: 'text' }]
    ]
    expect(formatPath(cases[0])).toBe('services[slug=hot].cost_model.price')
    expect(formatPath(cases[1])).toBe('mappings[hot@high].notes')
    expect(formatPath(cases[2])).toBe('explainers.overhead.table.rows[1][0]')
    for (const segs of cases) expect(parsePath(formatPath(segs))).toEqual(segs)
    expect(parsePath('services[slug=hot')).toBeNull()
    expect(parsePath('')).toBeNull()
  })

  it('reads and writes the value a path names', () => {
    expect(getAt(config, 'services[slug=hot].cost_model.price')).toBe(23)
    expect(getAt(config, 'mappings[hot@high].notes')).toBe('Private endpoints only.')
    expect(getAt(config, 'explainers.overhead.table.rows[1][1]')).toBe('Our rate')
    expect(getAt(config, 'services[slug=gone].name')).toBeUndefined()
    const copy = JSON.parse(JSON.stringify(config))
    expect(setAt(copy, 'services[slug=cold].description', 'Cheap and slow')).toBe(true)
    expect(setAt(copy, 'explainers.overhead.table.rows[0][1]', 'Free')).toBe(true)
    expect(copy.services[1].description).toBe('Cheap and slow')
    expect(copy.explainers.overhead.table.rows[0][1]).toBe('Free')
    expect(setAt(copy, 'services[slug=gone].name', 'x')).toBe(false)
    expect(config.services[1].description).toBe('Storage you rarely read')   // the original is untouched
  })

  it('gives every leaf a path that leads back to it', () => {
    const seen = []
    walkLeaves(config, (segs, value) => seen.push([formatPath(segs), value]))
    expect(seen.length).toBeGreaterThan(15)
    for (const [path, value] of seen) expect(getAt(config, path)).toBe(value)
  })

  it('says where a value is in words, and which file it lives in', () => {
    expect(labelFor('services[slug=hot].long_description', config)).toBe('Services › Hot Storage › Long description')
    expect(labelFor('explainers.overhead.table.columns[1]', config)).toBe('Explainers › Overhead › Table › Columns › #2')
    expect(labelFor('mappings[hot@high].notes', config)).toBe('Mappings › hot at high › Notes')
    expect(fileFor('services[slug=hot].name')).toBe('services.yaml')
    expect(fileFor('tier_questionnaire.intro.title')).toBe('tier-questionnaire.yaml')
    expect(fileFor('aiGuidance.catalog.guides[id=data-check].title')).toBe('ai-guidance/catalog.yaml')
    expect(fileFor('clinicalGuidance.irb-amendment.meta.title')).toBe('clinical/irb-amendment.yaml')
  })
})

describe('finding the config value behind clicked text', () => {
  const index = buildIndex(config, { renderMarkdown })

  it('matches the words whatever the spacing', () => {
    expect(squash('  Storage you\n read   every day ')).toBe('Storageyoureadeveryday')
    expect(lookup(index, 'Storage you read  every day').map(e => e.path)).toEqual(['services[slug=hot].description'])
    expect(lookup(index, 'Hot Storage').map(e => e.path)).toEqual(['services[slug=hot].name'])
    expect(lookup(index, 'Nothing like this is in there')).toEqual([])
    expect(lookup(index, ' ')).toEqual([])
  })

  it('matches Markdown by what it renders to, and says it is Markdown', () => {
    expect(htmlToText('<p>Tom &amp; Jerry&#39;s <strong>fee</strong></p>').replace(/\s+/g, ' ').trim()).toBe("Tom & Jerry's fee")
    const hits = lookup(index, 'Fast object storage. Pass-through pricing, no markup.')
    expect(hits).toEqual([{ path: 'services[slug=hot].long_description', markdown: true }])
    expect(lookup(index, config.services[0].long_description)[0].path).toBe('services[slug=hot].long_description')
  })

  it('leaves out what nobody reads on a page: slugs, machine values, templates', () => {
    expect(lookup(index, 'hot')).toEqual([])
    expect(lookup(index, 'storage')).toEqual([])
    expect(lookup(index, 'automatic')).toEqual([])
    // the template repeats a description word for word; only the description is offered
    expect(lookup(index, 'Storage you read every day').length).toBe(1)
  })

  it('sees through the brackets and separators a template puts around a value', () => {
    expect(lookup(index, '(Hot Storage)').map(e => e.path)).toEqual(['services[slug=hot].name'])
    expect(lookup(index, '· Storage you rarely read').map(e => e.path)).toEqual(['services[slug=cold].description'])
    expect(lookup(index, 'Hot Storage:').map(e => e.path)).toEqual(['services[slug=hot].name'])
    expect(lookup(index, '(Hot Storage is nice)')).toEqual([])
  })

  it('offers every place the same words live', () => {
    const twice = { a: { one: { text: 'Ask research IT first.' }, two: { text: 'Ask research IT first.' } } }
    expect(lookup(buildIndex(twice), 'Ask research IT first.').map(e => e.path)).toEqual(['a.one.text', 'a.two.text'])
  })
})

describe('believing a short match only when it has company', () => {
  it('knows which entry a value belongs to', () => {
    expect(formatPath(unitOf('services[slug=hot].cost_model.price'))).toBe('services[slug=hot]')
    expect(formatPath(unitOf('explainers.overhead.table.columns[1]'))).toBe('explainers.overhead')
    expect(formatPath(unitOf('meta.site.title'))).toBe('meta.site')
    expect(unitOf('')).toBeNull()
  })

  it('believes a service name when the service description is on the page too', () => {
    const page = squash('Browse Services  Hot Storage  Storage you read every day  Details  Add')
    expect('Hot Storage'.length).toBeLessThan(SHORT_TEXT)
    expect(corroborated(config, 'services[slug=hot].name', page)).toBe(true)
  })

  it('does not believe "What it costs" is an explainer column on a page with nothing else from that explainer', () => {
    const page = squash('Hot Storage  What it costs  $23 per terabyte  Where you can use it')
    expect(corroborated(config, 'explainers.overhead.table.columns[1]', page)).toBe(false)
    const inExplainer = squash('Why does this cost money?  What it costs  The commons  Free to you')
    expect(corroborated(config, 'explainers.overhead.table.columns[1]', inExplainer)).toBe(true)
  })

  it('finds its company in rendered Markdown as well', () => {
    const page = squash('Hot Storage  Fast object storage.  Pass-through pricing, no markup.')
    expect(corroborated({ services: [{ slug: 'hot', name: 'Hot Storage', long_description: config.services[0].long_description }] },
      'services[slug=hot].name', page, { renderMarkdown })).toBe(true)
  })
})

describe('suggestions', () => {
  const rewrite = { id: 'a', kind: 'config', path: 'services[slug=hot].description', was: 'Storage you read every day', now: 'Storage for data in daily use' }
  const price = { id: 'b', kind: 'config', path: 'services[slug=hot].cost_model.price', was: 23, now: 25 }
  const flag = { id: 'c', kind: 'config', path: 'mappings[hot@high].notes', was: 'Private endpoints only.', now: null, note: 'Is this still true?' }
  const pageText = { id: 'd', kind: 'text', page: '/services', was: 'Browse Services', now: 'Our services', label: 'Page text on /services' }

  it('keeps a typed price a number', () => {
    expect(coerce('25', 23)).toBe(25)
    expect(coerce('12.5', 23)).toBe(12.5)
    expect(coerce('abc', 23)).toBe(23)
    expect(coerce('25', 'twenty-three')).toBe('25')
  })

  it('tells a rewrite from a flag', () => {
    expect(kindOf(rewrite)).toBe('rewrite')
    expect(kindOf(flag)).toBe('flag')
  })

  it('shows the site with the rewrites in place, and leaves the real config alone', () => {
    const { config: shown, stale } = applyChanges(config, [rewrite, price, flag, pageText])
    expect(shown.services[0].description).toBe('Storage for data in daily use')
    expect(shown.services[0].cost_model.price).toBe(25)
    expect(shown.mappings[1].notes).toBe('Private endpoints only.')   // a flag changes nothing on the page
    expect(stale).toEqual([])
    expect(config.services[0].description).toBe('Storage you read every day')
    expect(config.services[0].cost_model.price).toBe(23)
  })

  it('hands back the same config when there is nothing to show', () => {
    expect(applyChanges(config, []).config).toBe(config)
    expect(applyChanges(config, [flag, pageText]).config).toBe(config)
  })

  it('holds back a suggestion made against text that has since changed', () => {
    const old = { ...rewrite, id: 'x', was: 'Storage you read daily' }
    const { config: shown, stale } = applyChanges(config, [old, price])
    expect(stale).toEqual(['x'])
    expect(shown.services[0].description).toBe('Storage you read every day')
    expect(shown.services[0].cost_model.price).toBe(25)
  })

  it('treats a second suggestion at the same spot as replacing the first', () => {
    expect(spotOf(rewrite)).toBe(spotOf({ ...rewrite, id: 'z', now: 'Something else' }))
    expect(spotOf(pageText)).toBe(spotOf({ kind: 'text', page: '/services', was: 'Browse   Services' }))
    expect(spotOf(pageText)).not.toBe(spotOf({ ...pageText, page: '/ai' }))
    expect(spotOf(rewrite)).not.toBe(spotOf(price))
  })
})

describe('the file a reviewer sends in', () => {
  const changes = [
    { id: 'a', kind: 'config', path: 'services[slug=hot].description', label: 'Services › Hot Storage › Description', page: '/services', was: 'Storage you read every day', now: 'Storage for data in daily use', note: 'Plainer.' },
    { id: 'c', kind: 'config', path: 'mappings[hot@high].notes', label: 'Mappings › hot at high › Notes', page: '/services', was: 'Private endpoints only.', now: null, note: 'Is this still true?' },
    { id: 'd', kind: 'text', page: '/services', label: 'Page text on /services', was: 'Browse Services', now: 'Our services' }
  ]
  const set = buildChangeSet({
    changes,
    author: { name: ' Jane Doe ', office: 'Privacy Office' },
    site: { institution: 'Example University', version: '1.0.7', url: 'https://planner.example.edu' },
    createdAt: '2026-12-18T15:00:00.000Z'
  })

  it('opens with a sentence a person can read in an email', () => {
    expect(set.format).toBe(CHANGE_SET_FORMAT)
    expect(set.summary).toBe('3 suggestions from Jane Doe (Privacy Office) on 2026-12-18: 2 rewrites, 1 flagged without a rewrite.')
    expect(buildChangeSet({ changes: changes.slice(0, 1), createdAt: '2026-12-18T15:00:00.000Z' }).summary)
      .toBe('1 suggestion from someone who left no name on 2026-12-18: 1 rewrite.')
  })

  it('carries what the reviewer saw, what they want, why, and where it lives', () => {
    expect(set.author).toEqual({ name: 'Jane Doe', office: 'Privacy Office' })
    expect(set.changes[0]).toMatchObject({ kind: 'config', path: 'services[slug=hot].description', file: 'services.yaml', was: 'Storage you read every day', now: 'Storage for data in daily use', note: 'Plainer.' })
    expect(set.changes[1]).toMatchObject({ file: 'mappings.yaml', now: null, note: 'Is this still true?' })
    expect(set.changes[2]).toMatchObject({ kind: 'text', page: '/services', was: 'Browse Services' })
    expect(set.changes[2]).not.toHaveProperty('path')
    expect(JSON.stringify(set)).not.toMatch(/"id":/)   // the browser's own ids stay in the browser
  })

  it('reads as plain text too', () => {
    const text = summarize(set)
    expect(text).toMatch(/^Suggested edits for Example University\n3 suggestions from Jane Doe/)
    expect(text).toMatch(/1\. Services › Hot Storage › Description {2}\(services\.yaml\)\n {3}Was: Storage you read every day\n {3}Now: Storage for data in daily use\n {3}Why: Plainer\./)
    expect(text).toMatch(/2\. .*\n {3}Was: Private endpoints only\.\n {3}Flagged, no rewrite\.\n {3}Why: Is this still true\?/)
    expect(text).toMatch(/3\. Page text on \/services/)
  })

  it('round-trips through the file', () => {
    const back = parseChangeSet(JSON.stringify(set))
    expect(back.ok).toBe(true)
    expect(back.set.changes).toEqual(set.changes)
    const { config: shown } = applyChanges(config, back.set.changes.map((c, i) => ({ ...c, id: String(i) })))
    expect(shown.services[0].description).toBe('Storage for data in daily use')
  })

  it('refuses a file it cannot trust, in plain words', () => {
    expect(parseChangeSet('not json')).toEqual({ ok: false, error: 'This file is not a suggested-edits file (it is not JSON).' })
    expect(parseChangeSet('{"schema_version":"1.3"}').error).toBe('This file is not a suggested-edits file.')
    expect(parseChangeSet({ ...set, version: 99 }).error).toMatch(/newer version/)
    expect(parseChangeSet({ ...set, changes: 'x' }).error).toMatch(/no list of changes/)
    expect(parseChangeSet({ ...set, changes: [{ kind: 'config', path: 'services[slug=hot' }] }).error).toBe("Change 1 in this file can't be read.")
    expect(parseChangeSet({ ...set, changes: [set.changes[0], { kind: 'text' }] }).error).toBe("Change 2 in this file can't be read.")
  })
})

describe('against the built config', () => {
  const built = JSON.parse(readFileSync(new URL('../public/config.json', import.meta.url), 'utf8'))
  const index = buildIndex(built, { renderMarkdown })

  it('every indexed path leads back to a string in the config', () => {
    let n = 0
    for (const entries of index.values()) {
      for (const e of entries) { n++; expect(typeof getAt(built, e.path)).toBe('string') }
    }
    expect(n).toBeGreaterThan(500)
  })

  it('finds each tier name and each explainer title from its own words', () => {
    for (const t of built.tiers) expect(lookup(index, t.name).map(e => e.path)).toContain(`tiers[slug=${t.slug}].name`)
    for (const [id, e] of Object.entries(built.explainers)) expect(lookup(index, e.title).map(x => x.path)).toContain(`explainers.${id}.title`)
  })
})

// ---------------------------------------------------------------- shown for review
import { showHiddenForReview } from '../src/lib/configEdits.js'
import { resolveNavigation } from '../src/lib/navigation.js'
import { createPinia, setActivePinia } from 'pinia'
import { useConfigStore } from '../src/stores/configStore.js'
import { useEditsStore } from '../src/stores/editsStore.js'

describe('what suggest-edits mode shows that the live site hides', () => {
  const shipped = JSON.parse(readFileSync(new URL('../public/config.json', import.meta.url), 'utf8'))
  const aiOff = { ...shipped, meta: { ...shipped.meta, ai_disclosure: { ...shipped.meta.ai_disclosure, enabled: false } } }
  const hasAiMenu = (config) => resolveNavigation(config).some(g => g.sections.length)

  it('leaves a site with AI on exactly as it is', () => {
    const on = { ...shipped, meta: { ...shipped.meta, ai_disclosure: { ...shipped.meta.ai_disclosure, enabled: true } } }
    const out = showHiddenForReview(on)
    expect(out.config).toBe(on)
    expect(out.shown).toEqual([])
  })

  it('puts the AI section back for looking at, without touching the real config', () => {
    const out = showHiddenForReview(aiOff)
    expect(out.shown).toEqual(['ai'])
    expect(out.config.meta.ai_disclosure.enabled).toBe(true)
    expect(out.config.meta.ai_disclosure.banner).toEqual(aiOff.meta.ai_disclosure.banner)
    expect(aiOff.meta.ai_disclosure.enabled).toBe(false)
    expect(hasAiMenu(aiOff)).toBe(false)
    expect(hasAiMenu(out.config)).toBe(true)
  })

  it('the store shows it only while the mode is on, and keeps rewrites working', () => {
    setActivePinia(createPinia())
    const configStore = useConfigStore()
    const edits = useEditsStore()
    configStore.config = aiOff

    expect(hasAiMenu(configStore.config)).toBe(false)
    expect(configStore.shownForReview).toEqual([])

    edits.setEnabled(true)
    expect(hasAiMenu(configStore.config)).toBe(true)
    expect(configStore.shownForReview).toEqual(['ai'])
    expect(configStore.baseConfig.meta.ai_disclosure.enabled).toBe(false)

    const svc = aiOff.services[0]
    edits.save({ kind: 'config', path: `services[slug=${svc.slug}].name`, label: 'x', page: '/', was: svc.name, now: 'Renamed for review' })
    expect(configStore.config.services[0].name).toBe('Renamed for review')
    expect(hasAiMenu(configStore.config)).toBe(true)
    expect(configStore.staleEdits).toEqual([])

    edits.setEnabled(false)
    expect(hasAiMenu(configStore.config)).toBe(false)
    expect(configStore.config.services[0].name).toBe(svc.name)
    expect(configStore.shownForReview).toEqual([])
  })
})
