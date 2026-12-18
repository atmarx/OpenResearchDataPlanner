// Apply one suggested edit to a layer's YAML, touching nothing else.
//
// A layer file is full of comments people rely on, and re-writing it through
// a YAML library reflows half of it.  So this never re-writes a file.  It
// finds the one value in the source text and replaces those characters, or,
// when the layer doesn't override that value yet, adds the few lines that do.
// Every result is parsed again with the build's own parser and merged over
// the base: unless that one value changed and nothing else did, the edit is
// refused and the text is left as it was.
//
// The command is scripts/apply-edits.js; the file format and the paths are
// src/lib/configEdits.js.

import fs from 'node:fs'
import path from 'node:path'
import { parseDocument, stringify, isMap, isSeq, isScalar } from 'yaml'
import jsYaml from 'js-yaml'
import { identityFields, mergeLayer } from './layers.js'
import { parsePath, getAt, setAt, kindOf } from '../../src/lib/configEdits.js'

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v)
// A layer file that is empty, or only comments, says nothing.
const loadLayer = text => (text.trim() ? jsYaml.load(text) ?? undefined : undefined)

/** Same value, whatever order a map's keys come in. */
export function deepEqual(a, b) {
  if (a === b) return true
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]))
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a)
    return ka.length === Object.keys(b).length && ka.every(k => k in b && deepEqual(a[k], b[k]))
  }
  return false
}

// ------------------------------------------------------------------ text helpers

const col = (src, offset) => offset - (src.lastIndexOf('\n', offset - 1) + 1)
const restOfLineEmpty = (src, pos) => /^[ \t]*(\r?\n|$)/.test(src.slice(pos, pos + 400))
const indentLines = (text, n) => text.split('\n').map(l => (l ? ' '.repeat(n) + l : l)).join('\n')
const dump = v => stringify(v, { lineWidth: 0 })

/** Break a long line only where one space sits between two words, so folding puts it back exactly. */
export function wrap(text, width) {
  const out = []
  let rest = text
  const ok = i => rest[i] === ' ' && rest[i - 1] !== ' ' && rest[i + 1] !== ' '
  while (rest.length > width) {
    let at = -1
    for (let i = Math.min(width, rest.length - 2); i > 0; i--) if (ok(i)) { at = i; break }
    if (at < 0) for (let i = width + 1; i < rest.length - 1; i++) if (ok(i)) { at = i; break }
    if (at < 0) break
    out.push(rest.slice(0, at))
    rest = rest.slice(at + 1)
  }
  out.push(rest)
  return out
}

/** A string as a block scalar (`|` or `>`), or null when it can't be one safely. */
export function blockText(value, folded, indent) {
  const trailing = value.match(/\n*$/)[0].length
  if (trailing > 1) return null
  const body = trailing ? value.slice(0, -1) : value
  if (!body) return null
  const lines = body.split('\n')
  if (/^[ \t]/.test(lines[0])) return null                // would need an indentation indicator
  const chomp = trailing ? '' : '-'
  const pad = ' '.repeat(indent)
  if (folded && !lines.some(l => /^[ \t]/.test(l) || /[ \t]$/.test(l))) {
    // Folded: a line break in the value is a blank line in the source.
    let out = ''
    lines.forEach((line, i) => {
      const text = line === '' ? '' : wrap(line, Math.max(40, 78 - indent)).map(w => pad + w).join('\n')
      out += i === 0 ? text : (line === '' ? '\n' : `\n\n${text}`)
    })
    return `>${chomp}\n${out}\n`
  }
  return `|${chomp}\n${lines.map(l => (l === '' ? '' : pad + l)).join('\n')}\n`
}

/** Ways to write `value` in place of the scalar `node`, likeliest first. */
function scalarCandidates(node, value, blockIndent, { inFlow, inline, was }) {
  if (typeof value === 'number') {
    // Keep the file's way of writing money: 23.00 becomes 25.00, not 25.
    const places = /^-?\d+\.(\d+)$/.exec(was)?.[1].length
    const fixed = places ? value.toFixed(places) : null
    return fixed !== null && Number(fixed) === value ? [fixed, String(value)] : [String(value)]
  }
  if (typeof value !== 'string') return [String(value)]
  const out = []
  const wasBlock = node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED'
  if (!inFlow && (wasBlock || value.includes('\n'))) {
    const block = blockText(value, node.type === 'BLOCK_FOLDED', blockIndent)
    // A block scalar's range runs to the end of its last line; an inline
    // one stops before the line break, which is still there after it.
    if (block) out.push(wasBlock ? block : (inline ? block.slice(0, -1) : null))
  }
  if (!value.includes('\n')) {
    if (node.type === 'QUOTE_SINGLE') out.push(`'${value.replace(/'/g, "''")}'`)
    else if (node.type === 'PLAIN') out.push(value)
  }
  // A block scalar swallows the line break after it, so anything inline has to put it back.
  out.push(JSON.stringify(value) + (wasBlock ? '\n' : ''))
  return out.filter(Boolean)
}

// ------------------------------------------------------------------ walking a path

/** The entry a path step names, in a merged list. */
function entryAt(list, seg) {
  if (!Array.isArray(list)) return undefined
  if ('index' in seg) return list[seg.index]
  if ('service' in seg) return list.find(x => x?.service === seg.service && x?.tier === seg.tier)
  return list.find(x => String(x?.[seg.by]) === String(seg.id))
}

/**
 * What the layer has to say, from step `i` on, to set the value: the nested
 * maps and list entries that aren't in the layer file yet.
 *   merged / base: the merged and base-only values at step i.
 */
function remainder(segs, i, value, merged, base, file, shape) {
  if (i === segs.length) return value
  const s = segs[i]
  if ('key' in s) return { [s.key]: remainder(segs, i + 1, value, merged?.[s.key], base?.[s.key], file, [...shape, s.key]) }
  const entry = entryAt(merged, s)
  if (entry === undefined) throw new Error('the list entry this change names is not in the config')
  const fields = identityFields(file, shape, Array.isArray(base) && base.length ? base : merged)
  if (!fields) {
    // No identity: a layer's list replaces the base list whole, so carry all of it.
    const list = structuredClone(merged)
    if (!setAt(list, segs.slice(i), value)) throw new Error('the value this change names is not in the list')
    return list
  }
  const id = Object.fromEntries(fields.map(f => [f, entry[f]]))
  const baseEntry = Array.isArray(base) ? base.find(x => fields.every(f => String(x?.[f]) === String(entry[f]))) : undefined
  const rest = remainder(segs, i + 1, value, entry, baseEntry, file, [...shape, { id: fields.map(f => String(entry[f])).join('@') }])
  return [{ ...id, ...rest }]
}

const BY_HAND = reason => ({ ok: false, reason })

/**
 * Work out the one text edit that sets `segs` to `value` in a layer file.
 * @returns {{ ok: true, edits: string[] } | { ok: false, reason: string }}
 *   edits: candidate new texts for the whole file, likeliest first.
 */
function plan(src, segs, value, mergedRoot, baseRoot, file) {
  const doc = parseDocument(src)
  if (doc.errors.length) return BY_HAND(`the layer file doesn't parse: ${doc.errors[0].message}`)

  const splice = (from, to, text) => src.slice(0, from) + text + src.slice(to)
  /** Add lines at the end of a block collection. */
  const append = (node, text, indent) => {
    let at = node.range[1]
    let lead = ''
    if (at > 0 && src[at - 1] !== '\n') { at = src.length; lead = '\n' }
    return splice(at, at, lead + indentLines(text, indent))
  }
  /** Turn `key: null` / `key: []` / `key: {}` into a block under the key. */
  const expand = (node, text, indent) => {
    if (!restOfLineEmpty(src, node.range[1])) return null
    return splice(node.range[0], node.range[1], '\n' + indentLines(text, indent).replace(/\n$/, ''))
  }
  const isEmpty = n => (isScalar(n) && n.value === null) || ((isMap(n) || isSeq(n)) && n.flow && n.items.length === 0)

  let node = doc.contents
  let merged = mergedRoot
  let base = baseRoot
  let shape = []
  let indent = 0          // where a block under the current position starts
  let inFlow = false

  if (node === null || node === undefined) {
    // An empty layer file (or only comments): everything is new.
    const text = dump(remainder(segs, 0, value, merged, base, file, shape))
    return { ok: true, edits: [src + (src && !src.endsWith('\n') ? '\n' : '') + text] }
  }

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    if ('key' in s) {
      if (isEmpty(node)) {
        const text = expand(node, dump(remainder(segs, i, value, merged, base, file, shape)), indent)
        return text ? { ok: true, edits: [text] } : BY_HAND('a comment sits on the line this change would open up')
      }
      if (!isMap(node)) return BY_HAND('the layer holds something other than a map where this change goes')
      inFlow = inFlow || Boolean(node.flow)
      const mapCol = node.items.length && !node.flow ? col(src, node.items[0].key.range[0]) : indent
      const child = node.get(s.key, true)
      if (child === undefined) {
        if (node.flow) return BY_HAND('the layer writes this map on one line ({ ... }); add the key by hand')
        const text = dump(remainder(segs, i, value, merged, base, file, shape))
        return { ok: true, edits: [append(node, text, mapCol)] }
      }
      node = child
      merged = merged?.[s.key]
      base = base?.[s.key]
      shape = [...shape, s.key]
      indent = mapCol + 2
      continue
    }

    // a list step
    const entry = entryAt(merged, s)
    if (entry === undefined) return BY_HAND('the list entry this change names is not in the config')
    const idList = Array.isArray(base) && base.length ? base : merged
    const fields = identityFields(file, shape, idList)
    if (isEmpty(node)) {
      const text = expand(node, dump(remainder(segs, i, value, merged, base, file, shape)), indent)
      return text ? { ok: true, edits: [text] } : BY_HAND('a comment sits on the line this change would open up')
    }
    if (!isSeq(node)) return BY_HAND('the layer holds something other than a list where this change goes')
    inFlow = inFlow || Boolean(node.flow)
    const seqCol = node.flow ? indent : col(src, node.range[0])
    let at
    if (!fields) {
      // The layer's list is the list (it replaced the base's whole): same positions.
      at = merged.indexOf(entry)
      if (at < 0 || at >= node.items.length) return BY_HAND("the layer's copy of this list doesn't line up with the config")
    } else {
      at = node.items.findIndex(item => isMap(item) && fields.every(f => String(item.get(f)) === String(entry[f])))
      if (at < 0) {
        if (node.flow) return BY_HAND('the layer writes this list on one line ([ ... ]); add the entry by hand')
        const text = dump(remainder(segs, i, value, merged, base, file, shape))
        return { ok: true, edits: [append(node, text, seqCol)] }
      }
    }
    node = node.items[at]
    base = fields && Array.isArray(base) ? base.find(x => fields.every(f => String(x?.[f]) === String(entry[f]))) : (Array.isArray(base) ? base[at] : undefined)
    merged = entry
    shape = [...shape, { id: fields ? fields.map(f => String(entry[f])).join('@') : String(at) }]
    indent = seqCol + 2
  }

  if (!isScalar(node)) return BY_HAND('this change names a whole section, not one value')
  const inline = restOfLineEmpty(src, node.range[1])
  const edits = scalarCandidates(node, value, indent, { inFlow, inline, was: src.slice(node.range[0], node.range[1]) })
    .map(text => splice(node.range[0], node.range[1], text))
  return { ok: true, edits }
}

/**
 * Set one value in a layer file's text.
 * @param {object} o
 * @param {string} o.src        the layer file as it is now ('' when it doesn't exist yet)
 * @param {object[]} o.segs     the path inside the file (configEdits path steps)
 * @param {*} o.value           the new value
 * @param {*} o.baseDoc         the base file, parsed (undefined when the base has none)
 * @param {string} o.file       the file's name relative to the config root, for list identity
 * @returns {{ ok: true, src: string } | { ok: false, reason: string }}
 */
export function setInLayer({ src, segs, value, baseDoc, file }) {
  let before
  try { before = mergeLayer(baseDoc, loadLayer(src), file) } catch (e) { return BY_HAND(e.message) }
  const expected = structuredClone(before)
  if (!setAt(expected, segs, value)) return BY_HAND('this value is not in the config any more')
  if (deepEqual(before, expected)) return { ok: true, src, unchanged: true }

  let planned
  try { planned = plan(src, segs, value, before, baseDoc, file) } catch (e) { return BY_HAND(e.message) }
  if (!planned.ok) return planned

  let why = 'the change did not land where it should'
  for (const text of planned.edits) {
    let after
    try { after = mergeLayer(baseDoc, loadLayer(text), file) } catch (e) { why = `the result doesn't parse (${e.message.split('\n')[0]})`; continue }
    if (deepEqual(after, expected)) return { ok: true, src: text }
  }
  return BY_HAND(why)
}

// ------------------------------------------------------------------ a whole file of suggestions


// Config keys that are a folder of YAML files, one per second-level key.
const FOLDERS = { aiGuidance: 'ai-guidance', clinicalGuidance: 'clinical' }
// Files the build keeps whole even though they have a key named after the file.
const KEPT_WHOLE = new Set(['software', 'acronyms'])

/**
 * Where a config path lives on disk: the file (relative to the config root)
 * and the path inside it.  Mirrors how build-config.js assembles the config.
 * Null for anything that isn't a value in a YAML file (templates).
 */
export function locate(pathText, { readMerged, configFiles }) {
  const segs = parsePath(pathText)
  if (!segs || !('key' in segs[0])) return null
  const top = segs[0].key
  if (FOLDERS[top]) {
    if (!segs[1] || !('key' in segs[1]) || segs.length < 3) return null
    return { rel: `${FOLDERS[top]}/${segs[1].key}.yaml`, segs: segs.slice(2) }
  }
  const rel = `${top.replace(/_/g, '-')}.yaml`
  if (!configFiles.includes(rel) || segs.length < 2) return null
  const data = readMerged(rel)
  const whole = KEPT_WHOLE.has(top) || !(data && data[top])
  return { rel, segs: whole ? segs.slice(1) : segs }
}

/**
 * Work out what a suggestions file does to a layer.  Reads, never writes.
 * @returns {{
 *   applied: { change, rel }[],
 *   manual:  { change, why }[],            flags, page text, and what couldn't be set safely
 *   skipped: { change, why, current? }[],  why: 'stale' | 'already' | 'gone'
 *   files:   { rel, before: string|null, after: string }[]   before null = a new file
 * }}
 */
export function applyChangeSet({ set, baseDir, layerDir, configFiles, force = false }) {
  const texts = new Map()
  const originals = new Map()
  const read = (rel) => {
    if (!texts.has(rel)) {
      const p = path.join(layerDir, rel)
      const there = fs.existsSync(p)
      texts.set(rel, there ? fs.readFileSync(p, 'utf8') : '')
      originals.set(rel, there ? texts.get(rel) : null)
    }
    return texts.get(rel)
  }
  const baseDocs = new Map()
  const baseDoc = (rel) => {
    if (!baseDocs.has(rel)) {
      const p = path.join(baseDir, rel)
      baseDocs.set(rel, fs.existsSync(p) ? jsYaml.load(fs.readFileSync(p, 'utf8')) : undefined)
    }
    return baseDocs.get(rel)
  }
  const merged = (rel) => {
    const t = read(rel)
    return mergeLayer(baseDoc(rel), loadLayer(t), rel)
  }

  const applied = []
  const manual = []
  const skipped = []
  for (const change of set.changes) {
    if (change.kind === 'text') { manual.push({ change, why: 'page text' }); continue }
    if (kindOf(change) === 'flag') { manual.push({ change, why: 'flag' }); continue }
    let where
    let current
    try {
      where = locate(change.path, { readMerged: merged, configFiles })
      if (where) current = getAt(merged(where.rel), where.segs)
    } catch (e) {
      manual.push({ change, why: e.message.split('\n')[0] })
      continue
    }
    if (!where) { manual.push({ change, why: "it isn't a value in one of the YAML files" }); continue }
    if (current === undefined) { skipped.push({ change, why: 'gone' }); continue }
    if (deepEqual(current, change.now)) { skipped.push({ change, why: 'already' }); continue }
    if (!deepEqual(current, change.was) && !force) { skipped.push({ change, why: 'stale', current }); continue }
    const r = setInLayer({ src: read(where.rel), segs: where.segs, value: change.now, baseDoc: baseDoc(where.rel), file: where.rel })
    if (!r.ok) { manual.push({ change, why: r.reason }); continue }
    texts.set(where.rel, r.src)
    applied.push({ change, rel: where.rel })
  }
  const files = [...texts]
    .filter(([rel, after]) => after !== (originals.get(rel) ?? ''))
    .map(([rel, after]) => ({ rel, before: originals.get(rel), after }))
  return { applied, manual, skipped, files }
}
