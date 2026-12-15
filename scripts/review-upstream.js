#!/usr/bin/env node
/**
 * The review queue: what changed in the base config/ since this school's
 * layer last looked, and which of those changes need a decision.
 *
 *   npm run review:upstream                  the queue, with diffs
 *   npm run review:upstream -- --all-diffs   diffs for adopted changes too
 *   npm run review:upstream -- --json        machine-readable
 *   npm run review:upstream -- --check       exit 1 while anything needs a decision
 *   npm run review:upstream -- --check=all   exit 1 unless the ledger is fully current
 *   npm run review:upstream -- --accept      record the current base as reviewed
 *   npm run review:upstream -- --accept <unit> [<unit> ...]   just these
 *
 * Every piece of the base ("unit": one service, one glossary term, one
 * calculator, meta.yaml's ai_disclosure.banner, one DMP template ...) is in
 * one of three states for a layer: adopted (the layer is silent, so the base
 * is used as shipped), overridden (the layer changes it), or declined
 * (_remove).  layers/<name>/reviewed.yaml records which version of each unit
 * the school last reviewed; the queue is the difference.
 *
 * See docs/ADMIN-GUIDE/LAYERS.md for the workflow.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { selectLayer, unitsOf, layerTouch, hashUnit } from './lib/layers.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE = path.join(ROOT, 'config')
const LEDGER = 'reviewed.yaml'

// ------------------------------------------------------------------ gather

function walk(dir, rel = '') {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).sort().flatMap(f => {
    const p = path.join(dir, f)
    const r = rel ? `${rel}/${f}` : f
    return fs.statSync(p).isDirectory() ? walk(p, r) : [r]
  })
}

const readYaml = (p) => (fs.existsSync(p) ? yaml.load(fs.readFileSync(p, 'utf8')) : undefined)
const isYaml = (f) => f.endsWith('.yaml') || f.endsWith('.yml')

/** Every base unit: id → { file, segs, value, hash, touch } */
export function baseUnits(layerDir) {
  const out = {}
  for (const file of walk(BASE)) {
    const layerPath = layerDir ? path.join(layerDir, file) : null
    if (!isYaml(file)) {
      const value = fs.readFileSync(path.join(BASE, file), 'utf8')
      out[file] = { file, segs: [], value, hash: hashUnit(value), touch: layerPath && fs.existsSync(layerPath) ? 'overridden' : null }
      continue
    }
    const doc = readYaml(path.join(BASE, file))
    const layerDoc = layerPath ? readYaml(layerPath) : undefined
    for (const [id, u] of Object.entries(unitsOf(file, doc))) {
      out[id] = { file, segs: u.segs, value: u.value, hash: hashUnit(u.value), touch: layerTouch(layerDoc, doc, u.segs, file) }
    }
  }
  return out
}

/** What the layer adds that the base never had. */
function layerAdditions(layerDir, base) {
  if (!layerDir) return []
  const added = []
  for (const file of walk(layerDir)) {
    if (file === LEDGER || file === 'README.md' || file === 'layer.yaml') continue
    if (!isYaml(file)) { if (!base[file]) added.push(file); continue }
    for (const [id, u] of Object.entries(unitsOf(file, readYaml(path.join(layerDir, file))))) {
      if (/[#.]_(replace|remove)\b/.test(id)) continue
      if (u.value && typeof u.value === 'object' && u.value._remove === true) continue
      if (!base[id]) added.push(id)
    }
  }
  return added
}

// A unit's display name, when it has one.
function titleOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  return v.name || v.title || v.label || v.term || null
}

// ------------------------------------------------------------------ git

function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' })
  return r.status === 0 ? r.stdout : null
}

/** The unit as it was at `commit`, from git — for "was / now" diffs. */
function unitAt(commit, unit) {
  if (!commit) return undefined
  const text = git(['show', `${commit}:config/${unit.file}`])
  if (text == null) return undefined
  if (!isYaml(unit.file)) return text
  const doc = yaml.load(text)
  const found = Object.entries(unitsOf(unit.file, doc)).find(([, u]) => JSON.stringify(u.segs) === JSON.stringify(unit.segs))
  return found ? found[1].value : undefined
}

function diff(was, now) {
  const dump = (v) => (typeof v === 'string' ? v : yaml.dump(v ?? null, { lineWidth: 100 }))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ordp-review-'))
  const a = path.join(dir, 'was'), b = path.join(dir, 'now')
  fs.writeFileSync(a, dump(was)); fs.writeFileSync(b, dump(now))
  const r = spawnSync('diff', ['-u', '--label', 'was', '--label', 'now', a, b], { encoding: 'utf8' })
  fs.rmSync(dir, { recursive: true, force: true })
  return r.stdout || ''
}

// ------------------------------------------------------------------ queue

export function buildQueue(layer) {
  const ledgerPath = path.join(layer.dir, LEDGER)
  const ledger = readYaml(ledgerPath) || {}
  const reviewed = ledger.units || {}
  const base = baseUnits(layer.dir)

  const q = { decide: [], recheck: [], flowing: [], gone: [], placeholders: [], counts: { adopted: 0, overridden: 0, declined: 0 }, additions: [] }
  for (const [id, u] of Object.entries(base)) {
    if (u.touch === 'removed') q.counts.declined++
    else if (u.touch === 'overridden') q.counts.overridden++
    else q.counts.adopted++

    const entry = { id, file: u.file, title: titleOf(u.value), touch: u.touch || 'adopted', unit: u }
    // The base's stand-in contacts (example.edu) that this layer still uses.
    if (!u.touch && /example\.edu/.test(typeof u.value === 'string' ? u.value : JSON.stringify(u.value))) q.placeholders.push(entry)
    if (!(id in reviewed)) q.decide.push(entry)
    else if (reviewed[id] !== u.hash) (u.touch ? q.recheck : q.flowing).push(entry)
  }
  for (const id of Object.keys(reviewed)) if (!base[id]) q.gone.push({ id })
  q.additions = layerAdditions(layer.dir, base)
  return { q, base, ledger, ledgerPath }
}

function accept({ layer, base, ledger, ledgerPath, only }) {
  const units = { ...(ledger.units || {}) }
  const ids = only.length ? only : Object.keys(base)
  const unknown = ids.filter(id => !base[id])
  if (unknown.length) {
    console.error(`Not in the base: ${unknown.join(', ')}`)
    process.exit(1)
  }
  for (const id of ids) units[id] = base[id].hash
  if (!only.length) for (const id of Object.keys(units)) if (!base[id]) delete units[id]

  const dirty = git(['status', '--porcelain', '--', 'config'])
  if (dirty) console.warn('Note: config/ has uncommitted changes.  The next review\'s "was" diffs compare against the last commit, not these.')
  const head = (git(['rev-parse', '--short', 'HEAD']) || '').trim() || null

  const header = [
    `# Which version of each base (config/) piece the ${layer.name} layer last`,
    '# reviewed.  Written by `npm run review:upstream -- --accept`; the hashes',
    '# are content fingerprints, so don\'t edit them by hand.  See',
    '# docs/ADMIN-GUIDE/LAYERS.md.',
    ''
  ].join('\n')
  const body = yaml.dump({
    base_commit: only.length ? (ledger.base_commit || head) : head,
    reviewed_at: new Date().toISOString().slice(0, 10),
    units: Object.fromEntries(Object.entries(units).sort(([a], [b]) => a.localeCompare(b)))
  }, { lineWidth: 200 })
  fs.writeFileSync(ledgerPath, header + body)
  console.log(`Recorded ${ids.length} unit${ids.length === 1 ? '' : 's'} as reviewed in layers/${layer.name}/${LEDGER}.`)
}

// ------------------------------------------------------------------ print

function print({ q, ledger, layer, allDiffs }) {
  const since = ledger.base_commit ? `last reviewed at ${ledger.base_commit}${ledger.reviewed_at ? ` (${ledger.reviewed_at})` : ''}` : 'never reviewed'
  console.log(`# Review queue: layer "${layer.name}" against the base config/, ${since}\n`)

  const line = (e) => `- \`${e.id}\`${e.title ? ` — ${e.title}` : ''}${e.touch !== 'adopted' ? ` _(you ${e.touch === 'removed' ? 'declined' : 'override'} this)_` : ''}`
  const showDiff = (e) => {
    const was = unitAt(ledger.base_commit, e.unit)
    if (was === undefined) { console.log('  (no earlier version to compare: the last review\'s commit isn\'t available)\n'); return }
    console.log('\n```diff\n' + diff(was, e.unit.value).trimEnd() + '\n```\n')
  }

  if (q.decide.length) {
    console.log(`## New in the base: decide (${q.decide.length})\n`)
    console.log('Use it as shipped, write your own in the layer, or decline it (`_remove: true`).\n')
    for (const e of q.decide) console.log(line(e))
    console.log('')
  }
  if (q.recheck.length) {
    console.log(`## Changed under your override: re-read (${q.recheck.length})\n`)
    console.log('Upstream changed something your layer overrides or declines.  Keep yours, fold in theirs, or drop your override.\n')
    for (const e of q.recheck) { console.log(line(e)); showDiff(e) }
  }
  if (q.flowing.length) {
    console.log(`## Changed upstream, flowing in as shipped (${q.flowing.length})\n`)
    console.log('You use these as shipped, so the change is already live in your build.  Listed so nobody is surprised.\n')
    for (const e of q.flowing) { console.log(line(e)); if (allDiffs) showDiff(e) }
    console.log('')
  }
  if (q.gone.length) {
    console.log(`## Gone from the base (${q.gone.length})\n`)
    console.log('Upstream removed these.  If your layer still sets one, it now stands alone as your own addition.\n')
    for (const e of q.gone) console.log(`- \`${e.id}\``)
    console.log('')
  }

  if (q.placeholders.length) {
    console.log(`## Placeholders you still use (${q.placeholders.length})\n`)
    console.log('These base pieces carry stand-in example.edu contacts or links.  Set your own in your layer.\n')
    for (const e of q.placeholders) console.log(line(e))
    console.log('')
  }

  const c = q.counts
  const pending = q.decide.length + q.recheck.length
  console.log(`---\n${c.adopted + c.overridden + c.declined} base units: ${c.adopted} used as shipped, ${c.overridden} overridden, ${c.declined} declined.  ${q.additions.length} additions of your own.`)
  console.log(pending
    ? `${pending} need${pending === 1 ? 's' : ''} a decision.  When they're settled: npm run review:upstream -- --accept`
    : (q.flowing.length || q.gone.length
        ? 'Nothing needs a decision.  To mark these seen: npm run review:upstream -- --accept'
        : 'Up to date.'))
}

// ------------------------------------------------------------------ main

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const layer = selectLayer(ROOT)
  if (!layer) { console.error('No layer selected (ORDP_LAYER=none): nothing to review.'); process.exit(1) }
  const { q, base, ledger, ledgerPath } = buildQueue(layer)

  if (args.includes('--accept')) {
    accept({ layer, base, ledger, ledgerPath, only: args.filter(a => !a.startsWith('--')) })
  } else if (args.includes('--json')) {
    const slim = (list) => list.map(({ unit, ...e }) => e)
    console.log(JSON.stringify({ layer: layer.name, base_commit: ledger.base_commit || null, decide: slim(q.decide), recheck: slim(q.recheck), flowing: slim(q.flowing), gone: q.gone, placeholders: slim(q.placeholders), counts: q.counts, additions: q.additions }, null, 2))
  } else {
    print({ q, ledger, layer, allDiffs: args.includes('--all-diffs') })
  }
  const pending = q.decide.length + q.recheck.length
  if (args.includes('--check') && pending) process.exit(1)
  if (args.includes('--check=all') && pending + q.flowing.length + q.gone.length) process.exit(1)
}
