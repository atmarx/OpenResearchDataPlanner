import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import jsYaml from 'js-yaml'
import { setInLayer, applyChangeSet, locate, blockText, wrap, deepEqual } from '../scripts/lib/applyEdits.js'
import { mergeLayer } from '../scripts/lib/layers.js'
import { parsePath, getAt } from '../src/lib/configEdits.js'
import { CONFIG_FILES } from '../scripts/build-config.js'

// Applying a suggested edit to a layer file.  The promise: one value changes,
// and every other character of the file (comments, spacing, quoting) is left
// exactly as its author wrote it.

const LAYER = `# Example University: what this layer changes in services.yaml.
services:

  # The free tier.  Do not rename: bundles point at this slug.
  - slug: hpc-free
    name: "HPC Free Tier"          # shown on the card
    description: Free access to HPC
    long_description: |
      Free time on the cluster.

      **Monthly cap** applies.
    summary: >-
      A short folded summary that
      wraps across two lines.
    cost_model:
      type: unit
      unit: "core-hour"
      price: 0.00   # dollars
      note: 'It''s free'
    tags: [cpu, gpu]
    archive_option: null
    subsidies: []

  - slug: hot
    name: Hot Storage
    cost_model:
      price: 23.00
`

/** Lines that differ between two texts, as [before, after] pairs by position. */
function changedLines(a, b) {
  const x = a.split('\n')
  const y = b.split('\n')
  return { removed: x.filter(l => !y.includes(l)), added: y.filter(l => !x.includes(l)), delta: y.length - x.length }
}
const set = (src, pathText, value, baseDoc = undefined, file = 'services.yaml') =>
  setInLayer({ src, segs: parsePath(pathText), value, baseDoc, file })
const read = (src, pathText, baseDoc = undefined, file = 'services.yaml') =>
  getAt(mergeLayer(baseDoc, jsYaml.load(src), file), pathText)

describe('changing a value the layer already holds', () => {
  it('rewrites a plain value and nothing else', () => {
    const r = set(LAYER, 'services[slug=hpc-free].description', 'Free HPC time for small jobs')
    expect(r.ok).toBe(true)
    expect(changedLines(LAYER, r.src)).toEqual({
      removed: ['    description: Free access to HPC'],
      added: ['    description: Free HPC time for small jobs'],
      delta: 0
    })
  })

  it('keeps the quotes and the comment beside a quoted value', () => {
    const r = set(LAYER, 'services[slug=hpc-free].name', 'HPC "Starter" Tier')
    expect(changedLines(LAYER, r.src).added).toEqual(['    name: "HPC \\"Starter\\" Tier"          # shown on the card'])
    expect(read(r.src, 'services[slug=hpc-free].name')).toBe('HPC "Starter" Tier')
    const single = set(LAYER, 'services[slug=hpc-free].cost_model.note', "It's capped")
    expect(changedLines(LAYER, single.src).added).toEqual(["      note: 'It''s capped'"])
  })

  it('quotes a plain value that would otherwise mean something else to YAML', () => {
    for (const tricky of ['yes: and no', 'ends with a colon:', '# not a comment', '- not a list', '{not: a map}', ' leading space', '12345', 'true', '']) {
      const r = set(LAYER, 'services[slug=hpc-free].description', tricky)
      expect(r.ok, tricky).toBe(true)
      expect(read(r.src, 'services[slug=hpc-free].description'), tricky).toBe(tricky)
      expect(changedLines(LAYER, r.src).delta, tricky).toBe(0)
    }
  })

  it('writes a price the way the file writes prices', () => {
    const r = set(LAYER, 'services[slug=hot].cost_model.price', 25)
    expect(changedLines(LAYER, r.src)).toEqual({ removed: ['      price: 23.00'], added: ['      price: 25.00'], delta: 0 })
    const cents = set(LAYER, 'services[slug=hot].cost_model.price', 12.5)
    expect(changedLines(LAYER, cents.src).added).toEqual(['      price: 12.50'])
    const fine = set(LAYER, 'services[slug=hot].cost_model.price', 0.004)
    expect(changedLines(LAYER, fine.src).added).toEqual(['      price: 0.004'])
    const kept = set(LAYER, 'services[slug=hpc-free].cost_model.price', 1)
    expect(changedLines(LAYER, kept.src).added).toEqual(['      price: 1.00   # dollars'])
  })

  it('rewrites a block of Markdown as a block, at the same indent', () => {
    const next = 'Free time on the cluster, for small jobs.\n\n- **Monthly cap** applies.\n- No GPUs.\n'
    const r = set(LAYER, 'services[slug=hpc-free].long_description', next)
    expect(read(r.src, 'services[slug=hpc-free].long_description')).toBe(next)
    expect(r.src).toContain('    long_description: |\n      Free time on the cluster, for small jobs.\n\n      - **Monthly cap** applies.\n      - No GPUs.\n    summary: >-')
    expect(changedLines(LAYER, r.src).removed).toEqual(['      Free time on the cluster.', '      **Monthly cap** applies.'])
  })

  it('rewrites a folded value as folded text, breaking lines only between words', () => {
    const next = 'A longer folded summary.  It has two spaces after its first sentence, and it runs on well past the width of one line so that it has to wrap somewhere sensible.'
    const r = set(LAYER, 'services[slug=hpc-free].summary', next)
    expect(read(r.src, 'services[slug=hpc-free].summary')).toBe(next)
    const body = r.src.slice(r.src.indexOf('summary: >-'), r.src.indexOf('    cost_model:'))
    expect(body.split('\n').length).toBeGreaterThan(3)
    expect(body.split('\n').every(l => l.length <= 82 && !/\s$/.test(l))).toBe(true)
  })

  it('turns a one-line value into a block when the new text has line breaks', () => {
    const r = set(LAYER, 'services[slug=hpc-free].description', 'Line one.\n\nLine two.')
    expect(read(r.src, 'services[slug=hpc-free].description')).toBe('Line one.\n\nLine two.')
    expect(r.src).toContain('    description: |-\n      Line one.\n\n      Line two.\n    long_description: |')
  })

  it('sets a value inside a list written on one line', () => {
    const r = set(LAYER, 'services[slug=hpc-free].tags[1]', 'gpu, shared')
    expect(read(r.src, 'services[slug=hpc-free].tags')).toEqual(['cpu', 'gpu, shared'])
    expect(changedLines(LAYER, r.src).delta).toBe(0)
  })

  it('says so when there is nothing to change', () => {
    const r = set(LAYER, 'services[slug=hot].name', 'Hot Storage')
    expect(r).toMatchObject({ ok: true, unchanged: true, src: LAYER })
  })

  it('keeps every comment in the file, whatever it changes', () => {
    const comments = t => t.split('\n').filter(l => l.includes('#')).map(l => l.slice(l.indexOf('#')))
    for (const [p, v] of [
      ['services[slug=hpc-free].name', 'Renamed'],
      ['services[slug=hpc-free].cost_model.price', 2],
      ['services[slug=hpc-free].long_description', 'One line.\n'],
      ['services[slug=hot].cost_model.price', 30]
    ]) {
      expect(comments(set(LAYER, p, v).src), p).toEqual(comments(LAYER))
    }
  })
})

describe('adding an override the layer does not have yet', () => {
  const BASE = jsYaml.load(`
services:
  - slug: hpc-free
    name: HPC Free Tier
    description: Free access to HPC
    cost_model: { type: unit, unit: core-hour, price: 0 }
  - slug: archive
    name: Archive
    description: Cold storage
    cost_model: { type: unit, unit: TB, price: 1 }
`)

  it('adds one key to an entry the layer already overrides', () => {
    const layer = '# ours\nservices:\n  - slug: hpc-free\n    name: "Free Tier"   # our name for it\n  - slug: archive\n    name: Vault\n'
    const r = set(layer, 'services[slug=hpc-free].description', 'Free time for small jobs', BASE)
    expect(r.ok).toBe(true)
    expect(r.src).toBe('# ours\nservices:\n  - slug: hpc-free\n    name: "Free Tier"   # our name for it\n    description: Free time for small jobs\n  - slug: archive\n    name: Vault\n')
  })

  it('adds a nested key, creating the map it lives in', () => {
    const layer = 'services:\n  - slug: archive\n    name: Vault\n'
    const r = set(layer, 'services[slug=archive].cost_model.price', 2, BASE)
    expect(r.src).toBe('services:\n  - slug: archive\n    name: Vault\n    cost_model:\n      price: 2\n')
    expect(read(r.src, 'services[slug=archive].cost_model', BASE)).toEqual({ type: 'unit', unit: 'TB', price: 2 })
  })

  it('adds an entry for a base service the layer has not touched, with only its identity and the change', () => {
    const layer = '# ours\nservices:\n  - slug: archive\n    name: Vault\n\n# end of file\n'
    const r = set(layer, 'services[slug=hpc-free].description', 'Free time for small jobs', BASE)
    expect(r.src).toBe('# ours\nservices:\n  - slug: archive\n    name: Vault\n  - slug: hpc-free\n    description: Free time for small jobs\n\n# end of file\n')
    expect(read(r.src, 'services[slug=hpc-free].name', BASE)).toBe('HPC Free Tier')
    expect(read(r.src, 'services', BASE).map(s => s.slug)).toEqual(['hpc-free', 'archive'])   // base order holds
  })

  it('starts the section when the layer file has none, and the file when there is no file', () => {
    const r = set('# ours: nothing yet\n', 'services[slug=archive].name', 'Vault', BASE)
    expect(r.src).toBe('# ours: nothing yet\nservices:\n  - slug: archive\n    name: Vault\n')
    const fresh = set('', 'services[slug=archive].name', 'Vault', BASE)
    expect(fresh.src).toBe('services:\n  - slug: archive\n    name: Vault\n')
    const other = set('meta:\n  x: 1\n', 'services[slug=archive].name', 'Vault', { ...BASE, meta: { x: 0 } })
    expect(other.src).toBe('meta:\n  x: 1\nservices:\n  - slug: archive\n    name: Vault\n')
  })

  it('names a mapping by its service and tier', () => {
    const base = { mappings: [{ service: 'hot', tier: 'low', approval: 'automatic', notes: 'Old note.' }, { service: 'hot', tier: 'high', approval: 'review', notes: 'Private endpoints only.' }] }
    const r = setInLayer({ src: 'mappings:\n  - service: hot\n    tier: low\n    approval: review\n', segs: parsePath('mappings[hot@high].notes'), value: 'Private endpoints and our own keys.', baseDoc: base, file: 'mappings.yaml' })
    expect(r.src).toBe('mappings:\n  - service: hot\n    tier: low\n    approval: review\n  - service: hot\n    tier: high\n    notes: Private endpoints and our own keys.\n')
  })

  it('carries a whole list when its entries have no identity, because a layer replaces such a list whole', () => {
    const base = { explainers: { overhead: { title: 'Why?', table: { columns: ['', 'Cost'], rows: [['The commons', 'Free to you'], ['Your part', 'Our rate']] } } } }
    const r = setInLayer({ src: '', segs: parsePath('explainers.overhead.table.rows[1][1]'), value: '$48 a terabyte a year', baseDoc: base, file: 'explainers.yaml' })
    expect(r.ok).toBe(true)
    expect(jsYaml.load(r.src)).toEqual({ explainers: { overhead: { table: { rows: [['The commons', 'Free to you'], ['Your part', '$48 a terabyte a year']] } } } })
    // and once the layer holds the list, the next change is one cell
    const again = setInLayer({ src: r.src, segs: parsePath('explainers.overhead.table.rows[0][1]'), value: 'Free', baseDoc: base, file: 'explainers.yaml' })
    expect(changedLines(r.src, again.src).delta).toBe(0)
    expect(getAt(mergeLayer(base, jsYaml.load(again.src), 'explainers.yaml'), 'explainers.overhead.table.rows')).toEqual([['The commons', 'Free'], ['Your part', '$48 a terabyte a year']])
  })

  it('opens up `key: null` into a block', () => {
    const base = { services: [{ slug: 'hpc-free', archive_option: { service_slug: 'archive', description: 'Move it to the archive.' } }] }
    const layer = 'services:\n  - slug: hpc-free\n    archive_option: null\n    name: Free\n'
    // the merged value is null, so there is nothing to set inside it: refused, not guessed
    expect(set(layer, 'services[slug=hpc-free].archive_option.description', 'x', base).ok).toBe(false)
  })
})

describe('refusing instead of guessing', () => {
  it('will not touch a value that is not in the config', () => {
    expect(set(LAYER, 'services[slug=gone].name', 'x')).toMatchObject({ ok: false, reason: 'this value is not in the config any more' })
    expect(set(LAYER, 'services[slug=hot].nope.deeper', 'x').ok).toBe(false)
  })

  it('will not add to a map or list the layer wrote on one line', () => {
    const base = { services: [{ slug: 'a', name: 'A', cost_model: { type: 'unit', price: 1 } }] }
    const r = set('services:\n  - slug: a\n    cost_model: { type: unit }\n', 'services[slug=a].cost_model.price', 2, base)
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/one line/)
  })

  it('will not touch a layer file that does not parse', () => {
    expect(set('services:\n  - slug: a\n   name: bad indent\n', 'services[slug=a].name', 'x', { services: [{ slug: 'a', name: 'A' }] }).ok).toBe(false)
  })
})

describe('the pieces', () => {
  it('wraps only where one space sits between two words', () => {
    const text = 'First sentence.  Second sentence follows after two spaces and keeps going for a while.'
    const lines = wrap(text, 30)
    expect(lines.join(' ')).toBe(text)
    expect(lines.every(l => !/^\s|\s$/.test(l))).toBe(true)
    expect(wrap('short', 30)).toEqual(['short'])
    expect(wrap('unbreakablewordthatislongerthanthewidth', 10)).toEqual(['unbreakablewordthatislongerthanthewidth'])
  })

  it('writes block text that reads back as the same string', () => {
    for (const [value, folded] of [
      ['One line.', false], ['One line.\n', false], ['Two\nlines.\n', false], ['Para one.\n\nPara two.\n', false],
      ['One line.', true], ['Para one.\nPara two.', true], ['Para one.\n\nPara two.\n', true],
      ['- a list\n- in folded text\n', true], ['Trailing space \nnext', true]
    ]) {
      const text = blockText(value, folded, 4)
      expect(jsYaml.load(`k: ${text}`).k, JSON.stringify(value)).toBe(value)
    }
    expect(blockText(' starts with a space', false, 2)).toBeNull()
    expect(blockText('two trailing breaks\n\n', false, 2)).toBeNull()
    expect(blockText('', false, 2)).toBeNull()
  })

  it('compares values without minding the order of a map', () => {
    expect(deepEqual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true)
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(deepEqual([1, 2], [2, 1])).toBe(false)
    expect(deepEqual(new Date(0), new Date(0))).toBe(true)
    expect(deepEqual(1, '1')).toBe(false)
  })

  it('knows which file a config path lives in, and the path inside it', () => {
    const docs = { 'services.yaml': { services: [] }, 'meta.yaml': { site: { title: 'x' } }, 'acronyms.yaml': { acronyms: [], annotation_config: {} }, 'tier-questionnaire.yaml': { intro: {} } }
    const opts = { readMerged: rel => docs[rel], configFiles: Object.keys(docs) }
    const at = p => { const w = locate(p, opts); return w && [w.rel, w.segs.map(s => s.key ?? s.id ?? s.index).join('.')] }
    expect(at('services[slug=hot].name')).toEqual(['services.yaml', 'services.hot.name'])            // the file has a root key
    expect(at('meta.site.title')).toEqual(['meta.yaml', 'site.title'])                                // the file is the value
    expect(at('acronyms.acronyms[term=HPC].short_def')).toEqual(['acronyms.yaml', 'acronyms.HPC.short_def'])   // kept whole
    expect(at('tier_questionnaire.intro.title')).toEqual(['tier-questionnaire.yaml', 'intro.title'])
    expect(at('aiGuidance.catalog.sections[id=core].title')).toEqual(['ai-guidance/catalog.yaml', 'sections.core.title'])
    expect(at('clinicalGuidance.irb-amendment.meta.title')).toEqual(['clinical/irb-amendment.yaml', 'meta.title'])
    expect(at('dmpTemplates.hot/default')).toBeNull()
    expect(at('nonsense.key')).toBeNull()
  })
})

describe('a whole suggestions file', () => {
  let dir
  const base = () => path.join(dir, 'config')
  const layer = () => path.join(dir, 'layers', 'example')
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ordp-apply-'))
    fs.mkdirSync(base(), { recursive: true })
    fs.mkdirSync(layer(), { recursive: true })
    fs.writeFileSync(path.join(base(), 'services.yaml'), 'services:\n  - slug: hpc-free\n    name: HPC Free Tier\n    description: Free access to HPC\n')
    fs.writeFileSync(path.join(base(), 'meta.yaml'), 'site:\n  title: Research Data Planner\n  tagline: Plan your data.\n')
    fs.writeFileSync(path.join(layer(), 'services.yaml'), LAYER)
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  const run = (changes, opts = {}) => applyChangeSet({ set: { changes }, baseDir: base(), layerDir: layer(), configFiles: ['services.yaml', 'meta.yaml'], ...opts })
  const cfg = (pathText, was, now, extra = {}) => ({ kind: 'config', path: pathText, was, now, ...extra })

  it('applies what it can, lists the rest for a person, and writes nothing itself', () => {
    const before = fs.readFileSync(path.join(layer(), 'services.yaml'), 'utf8')
    const r = run([
      cfg('services[slug=hpc-free].description', 'Free access to HPC', 'Free HPC time for small jobs'),
      cfg('services[slug=hot].cost_model.price', 23, 25),
      cfg('meta.site.tagline', 'Plan your data.', 'Plan your research data.'),
      cfg('services[slug=hpc-free].long_description', 'Free time on the cluster.\n\n**Monthly cap** applies.\n', null, { note: 'Is the cap still monthly?' }),
      { kind: 'text', page: '/services', was: 'Browse Services', now: 'Our services' }
    ])
    expect(r.applied.map(a => a.rel)).toEqual(['services.yaml', 'services.yaml', 'meta.yaml'])
    expect(r.manual.map(m => m.why)).toEqual(['flag', 'page text'])
    expect(r.skipped).toEqual([])
    expect(r.files.map(f => [f.rel, f.before === null])).toEqual([['services.yaml', false], ['meta.yaml', true]])
    expect(r.files[1].after).toBe('site:\n  tagline: Plan your research data.\n')
    expect(changedLines(before, r.files[0].after).added).toEqual(['    description: Free HPC time for small jobs', '      price: 25.00'])
    expect(fs.readFileSync(path.join(layer(), 'services.yaml'), 'utf8')).toBe(before)
    expect(fs.existsSync(path.join(layer(), 'meta.yaml'))).toBe(false)
  })

  it('holds back a suggestion made against text that has since changed, unless forced', () => {
    const stale = cfg('services[slug=hpc-free].description', 'Free HPC', 'Free HPC time')
    const r = run([stale])
    expect(r.applied).toEqual([])
    expect(r.skipped).toEqual([{ change: stale, why: 'stale', current: 'Free access to HPC' }])
    expect(r.files).toEqual([])
    const forced = run([stale], { force: true })
    expect(forced.applied.length).toBe(1)
    expect(forced.files[0].after).toContain('description: Free HPC time\n')
  })

  it('skips what is already done and what is no longer there', () => {
    const r = run([
      cfg('services[slug=hot].name', 'Warm Storage', 'Hot Storage'),
      cfg('services[slug=retired].name', 'Old', 'New'),
      cfg('dmpTemplates.hot/default', 'x', 'y')
    ])
    expect(r.skipped.map(s => s.why)).toEqual(['already', 'gone'])
    expect(r.manual.map(m => m.why)).toEqual(["it isn't a value in one of the YAML files"])
    expect(r.files).toEqual([])
  })

  it('applies two changes to the same file one after the other', () => {
    const r = run([
      cfg('services[slug=hpc-free].name', 'HPC Free Tier', 'Starter Tier'),
      cfg('services[slug=hpc-free].cost_model.note', "It's free", 'Free, with a cap')
    ])
    const after = jsYaml.load(r.files[0].after).services[0]
    expect([after.name, after.cost_model.note]).toEqual(['Starter Tier', 'Free, with a cap'])
    expect(r.files.length).toBe(1)
  })
})

describe('against the real base and the Northwinds layer', () => {
  const root = path.resolve(__dirname, '..')
  const built = JSON.parse(fs.readFileSync(path.join(root, 'public', 'config.json'), 'utf8'))
  const northwinds = built.meta?.institution?.name?.includes('Northwinds')
  const run = changes => applyChangeSet({ set: { changes }, baseDir: path.join(root, 'config'), layerDir: path.join(root, 'layers', 'northwinds'), configFiles: CONFIG_FILES })

  it.runIf(northwinds)('changes one line of a 2,600-line file for a description, and one for a price', () => {
    const svc = built.services.find(s => s.slug === 'hpc-free')
    const hot = built.services.find(s => s.slug === 'stratusquo-storage-hot')
    const r = run([
      { kind: 'config', path: 'services[slug=hpc-free].description', was: svc.description, now: 'Free HPC time for small jobs, with a monthly cap' },
      { kind: 'config', path: 'services[slug=stratusquo-storage-hot].cost_model.price', was: hot.cost_model.price, now: 25 }
    ])
    expect(r.applied.length).toBe(2)
    expect(r.files.length).toBe(1)
    const d = changedLines(r.files[0].before, r.files[0].after)
    expect(d.delta).toBe(0)
    expect(d.added.length).toBe(2)
    expect(d.removed.length).toBe(2)
  })

  it.runIf(northwinds)('reaches a value the layer does not override: a base glossary definition', () => {
    const term = built.acronyms.acronyms.find(a => a.term === 'HPC')
    const r = run([{ kind: 'config', path: 'acronyms.acronyms[term=HPC].short_def', was: term.short_def, now: 'Large shared computers for research' }])
    expect(r.applied.length).toBe(1)
    const f = r.files[0]
    expect(f.rel).toBe('acronyms.yaml')
    const merged = mergeLayer(jsYaml.load(fs.readFileSync(path.join(root, 'config', 'acronyms.yaml'), 'utf8')), jsYaml.load(f.after), 'acronyms.yaml')
    expect(merged.acronyms.find(a => a.term === 'HPC').short_def).toBe('Large shared computers for research')
    expect(merged.acronyms.length).toBe(built.acronyms.acronyms.length)
  })

  it.runIf(northwinds)('can set every text value the site shows from the service catalog', () => {
    // one representative of each shape: name, description, long description, a pricing note, a mapping note
    const hot = built.services.find(s => s.slug === 'stratusquo-storage-hot')
    const mapping = built.mappings.find(m => m.service === 'stratusquo-storage-hot' && m.tier === 'medium')
    const r = run([
      { kind: 'config', path: 'services[slug=stratusquo-storage-hot].name', was: hot.name, now: 'StratusQuo Storage: Hot' },
      { kind: 'config', path: 'services[slug=stratusquo-storage-hot].long_description', was: hot.long_description, now: 'Hot storage for data you read every day.\n\nPass-through pricing with no markup.\n' },
      { kind: 'config', path: 'services[slug=stratusquo-storage-hot].cost_model.note', was: hot.cost_model.note, now: 'Billed at StratusQuo\'s list price.' },
      { kind: 'config', path: 'mappings[stratusquo-storage-hot@medium].notes', was: mapping.notes, now: 'Turn on soft delete and access logging.\n' }
    ])
    expect(r.manual).toEqual([])
    expect(r.skipped).toEqual([])
    expect(r.applied.length).toBe(4)
  })
})
