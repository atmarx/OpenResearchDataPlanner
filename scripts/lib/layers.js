// Config layers: the base config/ (what upstream ships — sensible, generic
// defaults) plus one school's layer, layers/<name>/, laid over it at build
// time.  A layer holds only what the school changes: same file names, same
// shape, partial content.  Upstream updates land in config/ and flow through
// wherever the school hasn't spoken; where it has, the layer wins — and the
// review queue (scripts/review-upstream.js) says when the base moved under it.
//
// Merge rules, file by file (YAML; any other file in a layer replaces the
// base file of the same path, or adds a new one):
//
//   maps          merged key by key; the layer's value wins
//   lists of      entries with an identity (slug, id, term, ... or a composite
//   entries       like service@tier for mappings) merge entry by entry: a
//                 layer entry with a known identity merges into it, a new one
//                 is added at the end
//   other lists   the layer's list replaces the base list
//
// Directives (stripped from the output):
//
//   _replace: true          on a map or list entry: use mine, don't merge
//   _replace: [key, ...]    on a map: these children are mine wholesale
//   _remove: true           on a list entry: we don't offer this — drop it
//   _remove: [key, ...]     on a map: drop these keys

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import yaml from 'js-yaml'

export const ID_FIELDS = ['slug', 'id', 'term', 'key', 'value', 'name']

// Lists whose entries have no single identity field.  Keyed "file:path", path
// with list positions written as [].
export const COMPOSITE_IDENTITY = {
  'mappings.yaml:mappings': ['service', 'tier'],
  'navigation.yaml:navigation.groups[].items': ['to']
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const DIRECTIVES = new Set(['_replace', '_remove'])

// ------------------------------------------------------------------ select

/**
 * Which layer to build with: ORDP_LAYER, else the name in .ordp-layer at the
 * repo root (a fork commits that file; upstream doesn't ship one, so it never
 * conflicts), else "northwinds" — the demo, and the reference layer.
 * ORDP_LAYER=none builds the bare base.
 */
export function selectLayer(root, env = process.env) {
  let name = env.ORDP_LAYER?.trim()
  let from = 'ORDP_LAYER'
  if (!name) {
    const f = path.join(root, '.ordp-layer')
    if (fs.existsSync(f)) { name = fs.readFileSync(f, 'utf8').trim(); from = '.ordp-layer' }
  }
  if (!name) { name = 'northwinds'; from = 'default' }
  if (name === 'none') return null
  const dir = path.join(root, 'layers', name)
  if (!fs.existsSync(dir)) {
    throw new Error(`Layer "${name}" (from ${from}) not found: expected ${dir}`)
  }
  return { name, dir, from }
}

// ------------------------------------------------------------------ review mode

export const REVIEW_MODES = ['audit', 'enforce', 'off']

/**
 * How strictly the build holds a layer to its review queue — layer.yaml's
 * `review:` (ORDP_REVIEW overrides it):
 *
 *   audit    (default) the build prints what's waiting for review
 *   enforce  the build FAILS in CI (CI is set, as Woodpecker, GitHub Actions
 *            and GitLab all do) while anything needs a decision; locally it
 *            warns, so a work in progress still runs
 *   off      say nothing
 */
export function reviewMode(layer, env = process.env) {
  let mode = env.ORDP_REVIEW?.trim()
  if (!mode && layer?.dir) {
    const f = path.join(layer.dir, 'layer.yaml')
    if (fs.existsSync(f)) mode = yaml.load(fs.readFileSync(f, 'utf8'))?.review
  }
  mode = mode || 'audit'
  if (!REVIEW_MODES.includes(mode)) {
    throw new Error(`Unknown review mode "${mode}" (layer.yaml review: or ORDP_REVIEW) — use ${REVIEW_MODES.join(', ')}`)
  }
  return mode
}

export const inCI = (env = process.env) => !!env.CI && env.CI !== 'false' && env.CI !== '0'

// ------------------------------------------------------------------ merge

/** "path" for identity lookup: map keys joined by '.', list steps as []. */
function shapePath(segs) {
  let out = ''
  for (const s of segs) {
    if (typeof s === 'object') out += '[]'
    else out += (out ? '.' : '') + s
  }
  return out
}

/**
 * The identity function for a list, or null if its entries don't have one.
 * An identity must exist on every entry and be unique across them.
 */
export function identityFields(file, segs, items) {
  const objs = items.filter(isMap)
  if (!objs.length || objs.length !== items.length) return null
  const composite = COMPOSITE_IDENTITY[`${file}:${shapePath(segs)}`]
  const candidates = composite ? [composite] : ID_FIELDS.map(f => [f])
  for (const fields of candidates) {
    if (!objs.every(o => fields.every(f => o[f] != null))) continue
    const ids = objs.map(o => fields.map(f => String(o[f])).join('@'))
    if (new Set(ids).size === ids.length) return fields
  }
  return null
}

export function identityFor(file, segs, items) {
  const fields = identityFields(file, segs, items)
  return fields ? (o) => fields.map(f => String(o?.[f])).join('@') : null
}

/** A layer value with its directives removed, for when it lands as-is. */
export function stripDirectives(v) {
  if (Array.isArray(v)) return v.filter(x => !(isMap(x) && x._remove === true)).map(stripDirectives)
  if (!isMap(v)) return v
  const out = {}
  for (const [k, x] of Object.entries(v)) if (!DIRECTIVES.has(k)) out[k] = stripDirectives(x)
  return out
}

/** Lay `layer` over `base`.  `file` and `segs` locate us, for list identity. */
export function mergeLayer(base, layer, file = '', segs = []) {
  if (layer === undefined) return base
  if (base === undefined) return stripDirectives(layer)

  if (isMap(layer)) {
    if (layer._replace === true || !isMap(base)) return stripDirectives(layer)
    const replace = new Set(Array.isArray(layer._replace) ? layer._replace : [])
    const remove = new Set(Array.isArray(layer._remove) ? layer._remove : [])
    const out = {}
    for (const [k, v] of Object.entries(base)) if (!remove.has(k)) out[k] = v
    for (const [k, v] of Object.entries(layer)) {
      if (DIRECTIVES.has(k) || remove.has(k)) continue
      out[k] = replace.has(k) ? stripDirectives(v) : mergeLayer(base[k], v, file, [...segs, k])
    }
    return out
  }

  if (Array.isArray(layer) && Array.isArray(base)) {
    // Identity comes from the base list (the layer's entries repeat its ids).
    const idOf = identityFor(file, segs, base.length ? base : layer)
    if (!idOf) return stripDirectives(layer)
    const out = base.map(x => ({ id: idOf(x), v: x }))
    layer.forEach((item, i) => {
      const id = isMap(item) ? idOf(item) : null
      if (!id || id.split('@').includes('undefined')) {
        throw new Error(`${file}: entry ${i + 1} of ${shapePath(segs) || 'the list'} has no identity (${(identityFields(file, segs, base.length ? base : layer) || ['an id']).join(' + ')}), so it can't say which base entry it changes`)
      }
      const at = out.findIndex(e => e.id === id)
      if (item._remove === true) { if (at >= 0) out.splice(at, 1); return }
      if (at < 0) { out.push({ id, v: stripDirectives(item) }); return }
      out[at].v = item._replace === true ? stripDirectives(item) : mergeLayer(out[at].v, item, file, [...segs, { id }])
    })
    return out.map(e => e.v)
  }

  return stripDirectives(layer)
}

// ------------------------------------------------------------------ files

function walk(dir, rel = '') {
  if (!fs.existsSync(dir)) return []
  const out = []
  for (const f of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, f)
    const r = rel ? `${rel}/${f}` : f
    if (fs.statSync(p).isDirectory()) out.push(...walk(p, r))
    else out.push(r)
  }
  return out
}

// Files in a layer that aren't config: its own bookkeeping.
const LAYER_META = new Set(['reviewed.yaml', 'README.md', 'layer.yaml'])

/**
 * Reads config through a layer.  `files(sub)` lists relative paths under a
 * config subdirectory (base ∪ layer); `yaml(rel)` and `text(rel)` read one,
 * merged.  `layerFiles()` is what the layer itself holds.
 */
export function createConfigReader({ baseDir, layer = null }) {
  const layerDir = layer?.dir || null
  const readYaml = (p) => (fs.existsSync(p) ? yaml.load(fs.readFileSync(p, 'utf8')) : undefined)

  return {
    layer,
    files(sub = '') {
      const prefix = sub ? `${sub}/` : ''
      const all = new Set([
        ...walk(path.join(baseDir, sub)).map(r => prefix + r),
        ...(layerDir ? walk(path.join(layerDir, sub)).map(r => prefix + r) : [])
      ])
      return [...all].filter(r => sub || !LAYER_META.has(r)).sort()
    },
    exists(rel) {
      return fs.existsSync(path.join(baseDir, rel)) || (layerDir && fs.existsSync(path.join(layerDir, rel)))
    },
    yaml(rel) {
      const base = readYaml(path.join(baseDir, rel))
      const over = layerDir ? readYaml(path.join(layerDir, rel)) : undefined
      if (base === undefined && over === undefined) throw new Error(`Config file not found: ${rel}`)
      return mergeLayer(base, over, rel)
    },
    text(rel) {
      const lp = layerDir && path.join(layerDir, rel)
      if (lp && fs.existsSync(lp)) return fs.readFileSync(lp, 'utf8')
      return fs.readFileSync(path.join(baseDir, rel), 'utf8')
    },
    layerFiles() {
      return layerDir ? walk(layerDir).filter(r => !LAYER_META.has(r)) : []
    }
  }
}

// ------------------------------------------------------------------ units

/**
 * The reviewable pieces of one base file, as { id → value }.  A list entry
 * with an identity is a unit; a map is split two levels deep (meta.yaml's
 * ai_disclosure.banner is one unit, calculators.yaml's
 * calculator_config.genomics another); anything else is one unit where it
 * stands.  Unit ids read file#path: services.yaml#services[hpc-free].
 */
export function unitsOf(file, doc, maxDepth = 2) {
  const units = {}
  const label = (segs) => segs.reduce((s, x) => typeof x === 'object' ? `${s}[${x.id}]` : (s ? `${s}.${x}` : x), '')
  function visit(v, segs, depth) {
    if (Array.isArray(v)) {
      const idOf = identityFor(file, segs, v)
      if (idOf) { for (const x of v) units[`${file}#${label([...segs, { id: idOf(x) }])}`] = { segs: [...segs, { id: idOf(x) }], value: x }; return }
    } else if (isMap(v) && depth < maxDepth && Object.keys(v).length) {
      for (const [k, x] of Object.entries(v)) visit(x, [...segs, k], depth + 1)
      return
    }
    units[segs.length ? `${file}#${label(segs)}` : file] = { segs, value: v }
  }
  visit(doc, [], 0)
  return units
}

/**
 * What the layer does to one unit: 'removed', 'overridden', or null (it
 * doesn't touch it — the school uses the base as shipped).
 */
export function layerTouch(layerDoc, baseDoc, segs, file) {
  let v = layerDoc
  let b = baseDoc
  const walked = []
  for (const s of segs) {
    if (v === undefined) return null
    if (typeof s === 'object') {
      if (!Array.isArray(v)) return 'overridden'
      const idOf = identityFor(file, walked, Array.isArray(b) && b.length ? b : v)
      if (!idOf) return 'overridden'
      const entry = v.find(x => isMap(x) && idOf(x) === s.id)
      if (!entry) return null
      return entry._remove === true ? 'removed' : 'overridden'
    }
    if (!isMap(v)) return 'overridden'
    if (v._replace === true) return 'overridden'
    if (Array.isArray(v._remove) && v._remove.includes(s)) return 'removed'
    if (Array.isArray(v._replace) && v._replace.includes(s)) return 'overridden'
    v = v[s]
    b = isMap(b) ? b[s] : undefined
    walked.push(s)
  }
  return v === undefined ? null : 'overridden'
}

/** Stable short hash of a unit's content. */
export function hashUnit(value) {
  const stable = (v) => Array.isArray(v) ? v.map(stable)
    : isMap(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])]))
    : v
  return crypto.createHash('sha256').update(JSON.stringify(stable(value) ?? null)).digest('hex').slice(0, 12)
}
