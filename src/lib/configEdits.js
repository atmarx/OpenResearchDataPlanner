// Suggest-edits mode: the pure logic.
//
// A reviewer clicks some text on the site.  If that text comes from the
// config (most of it does), we can say exactly which value it is, so their
// rewrite becomes a change someone can apply to the YAML without hunting for
// it.  If it is text written into the app itself, the suggestion still gets
// recorded, with the page and the words, for a person to apply by hand.
//
// Nothing on the page is tagged for this.  The config is indexed by its own
// text, and a click is matched against that index.  A few values that never
// appear as themselves (a price renders as "$23 per terabyte") carry an
// explicit `data-edit-path`.
//
// The store is src/stores/editsStore.js; the UI is src/components/edits/.

// Same identity rules as the layer merge (scripts/lib/layers.js), so a path
// here names the entry the way a layer file would.
export const ID_FIELDS = ['slug', 'id', 'term', 'key', 'value', 'name']

const isMap = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const uniq = vals => new Set(vals).size === vals.length

/**
 * How a list's entries are told apart: a field name, '@' for the mappings
 * list (service@tier), or null when entries have no identity (then: by index).
 */
export function identityOf(list) {
  if (!Array.isArray(list) || !list.length || !list.every(isMap)) return null
  if (list.every(x => x.service && x.tier) && uniq(list.map(x => `${x.service}@${x.tier}`))) return '@'
  for (const f of ID_FIELDS) {
    const vals = list.map(x => x[f])
    if (vals.every(v => typeof v === 'string' || typeof v === 'number') && uniq(vals.map(String))) return f
  }
  return null
}

// ------------------------------------------------------------------ paths
// A path is a list of steps: { key } into a map, { by, id } to a list entry
// with an identity, { service, tier } to a mapping, { index } otherwise.
// As text: services[slug=hot-storage].cost_model.price

const PLAIN_KEY = /^[A-Za-z0-9_\-/]+$/

export function formatPath(segs) {
  return segs.map((s, i) => {
    if ('index' in s) return `[${s.index}]`
    if ('service' in s) return `[${s.service}@${s.tier}]`
    if ('id' in s) return `[${s.by}=${s.id}]`
    if (PLAIN_KEY.test(s.key)) return (i ? '.' : '') + s.key
    return `[${JSON.stringify(s.key)}]`
  }).join('')
}

export function parsePath(text) {
  const segs = []
  const re = /\[("(?:[^"\\]|\\.)*")\]|\[(\d+)\]|\[([A-Za-z_]+)=([^\]]*)\]|\[([^\]@=]+)@([^\]]+)\]|\.?([A-Za-z0-9_\-/]+)/y
  let m
  re.lastIndex = 0
  while (re.lastIndex < text.length) {
    m = re.exec(text)
    if (!m) return null
    if (m[1] !== undefined) segs.push({ key: JSON.parse(m[1]) })
    else if (m[2] !== undefined) segs.push({ index: Number(m[2]) })
    else if (m[3] !== undefined) segs.push({ by: m[3], id: m[4] })
    else if (m[5] !== undefined) segs.push({ service: m[5], tier: m[6] })
    else segs.push({ key: m[7] })
  }
  return segs.length ? segs : null
}

function step(node, s) {
  if (node == null) return undefined
  if ('key' in s) return isMap(node) ? node[s.key] : undefined
  if (!Array.isArray(node)) return undefined
  if ('index' in s) return node[s.index]
  if ('service' in s) return node.find(x => x?.service === s.service && x?.tier === s.tier)
  return node.find(x => String(x?.[s.by]) === String(s.id))
}

/** The value at a path (segments or text), or undefined. */
export function getAt(config, path) {
  const segs = typeof path === 'string' ? parsePath(path) : path
  if (!segs) return undefined
  return segs.reduce(step, config)
}

/** Set the value at a path, in place.  False if the path doesn't lead anywhere. */
export function setAt(config, path, value) {
  const segs = typeof path === 'string' ? parsePath(path) : path
  if (!segs?.length) return false
  const parent = segs.slice(0, -1).reduce(step, config)
  const last = segs[segs.length - 1]
  if ('key' in last && isMap(parent)) { parent[last.key] = value; return true }
  if ('index' in last && Array.isArray(parent) && last.index < parent.length) { parent[last.index] = value; return true }
  return false
}

/** Every leaf value in the config, with the path that names it. */
export function walkLeaves(node, cb, segs = []) {
  if (Array.isArray(node)) {
    const by = identityOf(node)
    node.forEach((item, index) => {
      const seg = by === '@' ? { service: item.service, tier: item.tier }
        : by ? { by, id: String(item[by]) }
          : { index }
      walkLeaves(item, cb, [...segs, seg])
    })
  } else if (isMap(node)) {
    for (const [key, v] of Object.entries(node)) walkLeaves(v, cb, [...segs, { key }])
  } else {
    cb(segs, node)
  }
}

// ------------------------------------------------------------------ naming

const words = k => String(k).replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase())

/** "Services › StratusQuo Storage - Hot › Description" */
export function labelFor(path, config) {
  const segs = typeof path === 'string' ? parsePath(path) : path
  if (!segs) return String(path)
  const parts = []
  let node = config
  for (const s of segs) {
    node = step(node, s)
    if ('key' in s) parts.push(words(s.key))
    else if ('index' in s) parts.push(String(node?.label || node?.title || node?.name || `#${s.index + 1}`))
    else if ('service' in s) parts.push(`${s.service} at ${s.tier}`)
    else parts.push(String(node?.name || node?.title || node?.label || node?.term || s.id))
  }
  return parts.join(' › ')
}

// Config keys that are folders of files, not one file each.
const FOLDERS = { aiGuidance: 'ai-guidance', clinicalGuidance: 'clinical' }

/** The YAML file a path lives in (base or layer: the same name in both). */
export function fileFor(path) {
  const segs = typeof path === 'string' ? parsePath(path) : path
  const top = segs?.[0]?.key
  if (!top) return null
  if (FOLDERS[top]) return segs[1]?.key ? `${FOLDERS[top]}/${segs[1].key}.yaml` : `${FOLDERS[top]}/`
  if (top === 'dmpTemplates') return segs[1]?.key ? `dmp-templates/${segs[1].key}.md` : 'dmp-templates/'
  if (top === 'exportTemplates') return segs[1]?.key ? `export-templates/${segs[1].key}.md.hbs` : 'export-templates/'
  return `${top.replace(/_/g, '-')}.yaml`
}

// ------------------------------------------------------------------ the text index

/** Text with every space and line break removed: what two renderings of the same words share. */
export const squash = t => String(t ?? '').replace(/\s+/g, '')

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** Rendered HTML down to its words. */
export function htmlToText(html) {
  return String(html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
}

// Templates aren't shown as written, and nobody reads these keys on a page.
const SKIP_TOP = new Set(['dmpTemplates', 'exportTemplates'])
const MACHINE_KEYS = new Set(['slug', 'id', 'icon', 'color', 'category', 'family', 'service', 'service_slug', 'tier', 'to', 'url', 'href', 'image', 'path', 'anchor', 'corpus_path', 'corpus_ref', 'dmp_template'])
const MACHINE_VALUE = /^[a-z0-9_\-./:@#]+$/
const LOOKS_LIKE_MARKDOWN = /[*_`#>[\]]|\n/

/**
 * Index the config by its own words.  Each string is filed under its squashed
 * text, and (when it is Markdown) under the squashed text it renders to.
 * @param {object} config
 * @param {{ renderMarkdown?: (s: string) => string }} [opts]
 * @returns {Map<string, { path: string, markdown: boolean }[]>}
 */
export function buildIndex(config, { renderMarkdown = null } = {}) {
  const index = new Map()
  const file = (key, entry) => {
    if (key.length < 2) return
    const list = index.get(key)
    if (!list) index.set(key, [entry])
    else if (!list.some(e => e.path === entry.path)) list.push(entry)
  }
  walkLeaves(config, (segs, value) => {
    if (typeof value !== 'string' || !value.trim()) return
    if (SKIP_TOP.has(segs[0]?.key)) return
    const last = segs[segs.length - 1]
    if ('key' in last && MACHINE_KEYS.has(last.key)) return
    if (MACHINE_VALUE.test(value)) return
    const markdown = LOOKS_LIKE_MARKDOWN.test(value)
    const entry = { path: formatPath(segs), markdown }
    file(squash(value), entry)
    if (markdown && renderMarkdown) file(squash(htmlToText(renderMarkdown(value))), entry)
  })
  return index
}

// What a template wraps around a value: "(High-Performance Computing)", "· Billed monthly", "Notes:"
const WRAPPING = /^[\s([{"'“‘·•:–—-]+|[\s)\]}"'”’·•:,;–—-]+$/g

/**
 * The config values whose text is exactly this (ignoring spacing), or failing
 * that, this without the brackets and separators around it.  Empty when none.
 */
export function lookup(index, text) {
  const key = squash(text)
  if (key.length < 2) return []
  const hits = index.get(key)
  if (hits) return hits
  const bare = squash(String(text).replace(WRAPPING, ''))
  return bare.length >= 2 && bare !== key ? (index.get(bare) || []) : []
}

// ------------------------------------------------------------------ is it really this one?
// A long sentence is its own proof.  Three words are not: "What it costs" is a
// heading in the app and also a column title in an explainer.  For short text
// we look for company: a value is believed only if something else from the
// same entry (the service's description, the explainer's title) is on the
// page too.

/** Shorter than this (squashed), a match needs corroborating. */
export const SHORT_TEXT = 40

/** The entry a value belongs to: its nearest list entry, else its top two map keys. */
export function unitOf(path) {
  const segs = typeof path === 'string' ? parsePath(path) : path
  if (!segs) return null
  let end = -1
  segs.forEach((s, i) => { if ('id' in s || 'service' in s) end = i })
  return segs.slice(0, end >= 0 ? end + 1 : Math.min(2, segs.length))
}

/**
 * Is some other text from this value's entry on the page?
 * @param {string} pageKey  the page's text, squashed
 */
export function corroborated(config, path, pageKey, { renderMarkdown = null } = {}) {
  const unit = unitOf(path)
  const node = unit && getAt(config, unit)
  if (node === undefined || node === null || typeof node !== 'object') return false
  const self = typeof path === 'string' ? path : formatPath(path)
  let found = false
  walkLeaves(node, (segs, value) => {
    if (found || typeof value !== 'string' || MACHINE_VALUE.test(value)) return
    if (formatPath(segs) === self) return
    const last = segs[segs.length - 1]
    if ('key' in last && MACHINE_KEYS.has(last.key)) return
    const keys = [squash(value)]
    if (renderMarkdown && LOOKS_LIKE_MARKDOWN.test(value)) keys.push(squash(htmlToText(renderMarkdown(value))))
    if (keys.some(k => k.length >= 8 && pageKey.includes(k))) found = true
  }, unit)
  return found
}

// ------------------------------------------------------------------ changes

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** A typed value in the type the config holds: "25" for a price becomes 25. */
export function coerce(input, was) {
  if (typeof was === 'number') {
    const n = Number(input)
    return Number.isFinite(n) ? n : was
  }
  return input
}

/** What the reviewer did: 'rewrite', or 'flag' (a note, no new wording). */
export const kindOf = change => (change.now === null || change.now === undefined ? 'flag' : 'rewrite')

/**
 * What suggest-edits mode shows a reviewer that the live site hides.  A school
 * can switch its AI content off (meta.ai_disclosure.enabled) until it has been
 * approved, and the people approving it still need to see it where it will
 * sit: in the menus, on the home page, with its banner and footer line.  So
 * for looking at, the switch reads as on.  The pages were always reachable by
 * URL; this only puts back the way in.
 * @returns {{ config: object, shown: string[] }}  shown = what was unhidden ('ai')
 */
export function showHiddenForReview(config) {
  if (!config || config.meta?.ai_disclosure?.enabled) return { config, shown: [] }
  return {
    config: { ...config, meta: { ...config.meta, ai_disclosure: { ...config.meta?.ai_disclosure, enabled: true } } },
    shown: ['ai']
  }
}

/**
 * The config with the suggested rewrites laid over it, for looking at.
 * A change whose "was" no longer matches the config is left out and reported
 * as stale: the text moved on since it was suggested.
 * @returns {{ config: object, stale: string[] }}  stale = change ids
 */
export function applyChanges(config, changes) {
  const rewrites = (changes || []).filter(c => c.kind === 'config' && kindOf(c) === 'rewrite')
  const stale = (changes || [])
    .filter(c => c.kind === 'config' && !same(getAt(config, c.path), c.was))
    .map(c => c.id)
  const live = rewrites.filter(c => !stale.includes(c.id))
  if (!live.length) return { config, stale }
  const next = JSON.parse(JSON.stringify(config))
  for (const c of live) setAt(next, c.path, c.now)
  return { config: next, stale }
}

// ------------------------------------------------------------------ the file

export const CHANGE_SET_FORMAT = 'ordp-suggested-edits'
export const CHANGE_SET_VERSION = 1

const day = iso => String(iso || '').slice(0, 10)
const who = a => [a?.name?.trim(), a?.office?.trim() && `(${a.office.trim()})`].filter(Boolean).join(' ') || 'someone who left no name'
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function headline(changes, author, createdAt) {
  const flags = changes.filter(c => kindOf(c) === 'flag').length
  const rewrites = changes.length - flags
  const parts = [rewrites && plural(rewrites, 'rewrite'), flags && `${flags} flagged without a rewrite`].filter(Boolean)
  return `${plural(changes.length, 'suggestion')} from ${who(author)} on ${day(createdAt)}${parts.length ? `: ${parts.join(', ')}` : ''}.`
}

/** The file a reviewer downloads and sends in. */
export function buildChangeSet({ changes, author = {}, site = {}, createdAt = new Date().toISOString() }) {
  const list = (changes || []).map(c => ({
    kind: c.kind,
    ...(c.kind === 'config' ? { path: c.path, file: c.file || fileFor(c.path) } : {}),
    label: c.label,
    page: c.page || null,
    was: c.was ?? null,
    now: c.now ?? null,
    note: c.note || null,
    at: c.at || createdAt,
    ...(c.by ? { by: c.by } : {})
  }))
  return {
    format: CHANGE_SET_FORMAT,
    version: CHANGE_SET_VERSION,
    summary: headline(list, author, createdAt),
    created_at: createdAt,
    author: { name: author.name?.trim() || null, office: author.office?.trim() || null },
    site: { institution: site.institution || null, version: site.version || null, url: site.url || null },
    changes: list
  }
}

const quote = v => (typeof v === 'string' ? v.trim().replace(/\s*\n\s*/g, ' ⏎ ') : JSON.stringify(v))

/** The same file as words, for the body of an email. */
export function summarize(set) {
  const lines = [
    `Suggested edits${set.site?.institution ? ` for ${set.site.institution}` : ''}`,
    set.summary,
    ''
  ]
  set.changes.forEach((c, i) => {
    const where = c.kind === 'config' ? `${c.label}  (${c.file})` : `Page text on ${c.page || 'the site'}`
    lines.push(`${i + 1}. ${where}`)
    lines.push(`   Was: ${quote(c.was)}`)
    if (kindOf(c) === 'rewrite') lines.push(`   Now: ${quote(c.now)}`)
    else lines.push('   Flagged, no rewrite.')
    if (c.note) lines.push(`   Why: ${quote(c.note)}`)
    if (c.by) lines.push(`   From: ${c.by}`)
  })
  return lines.join('\n')
}

/**
 * Read a file someone sent in.
 * @returns {{ ok: true, set: object } | { ok: false, error: string }}
 */
export function parseChangeSet(input) {
  let set = input
  if (typeof input === 'string') {
    try { set = JSON.parse(input) } catch { return { ok: false, error: 'This file is not a suggested-edits file (it is not JSON).' } }
  }
  if (!isMap(set) || set.format !== CHANGE_SET_FORMAT) return { ok: false, error: 'This file is not a suggested-edits file.' }
  if (set.version > CHANGE_SET_VERSION) return { ok: false, error: 'This file was made by a newer version of the planner.' }
  if (!Array.isArray(set.changes)) return { ok: false, error: 'This file has no list of changes.' }
  const bad = set.changes.findIndex(c => !isMap(c)
    || !['config', 'text'].includes(c.kind)
    || (c.kind === 'config' && (typeof c.path !== 'string' || !parsePath(c.path)))
    || (c.kind === 'text' && typeof c.was !== 'string'))
  if (bad !== -1) return { ok: false, error: `Change ${bad + 1} in this file can't be read.` }
  return { ok: true, set }
}

/** What makes two suggestions "the same spot": the second replaces the first. */
export const spotOf = c => (c.kind === 'config' ? `config:${c.path}` : `text:${c.page || ''}:${squash(c.was)}`)
