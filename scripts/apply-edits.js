#!/usr/bin/env node
// Apply a suggested-edits file (suggest-edits mode, under the gear) to the
// active layer.
//
//   npm run apply-edits -- suggested-edits-jane-doe-2026-12-18.json
//   npm run apply-edits -- file.json --dry-run     say what would happen, write nothing
//   npm run apply-edits -- file.json --force       apply even where the site's text has moved on
//
// Changes go into the layer, never the base.  Each one edits only the
// characters of its value (scripts/lib/applyEdits.js), then the config is
// built: if it no longer builds, every file is put back and nothing changes.
// Page text and flags can't be applied by a command; they are listed for a
// person, with where the words were found in the source.
//
// See docs/ADMIN-GUIDE/SUGGEST-EDITS.md.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { selectLayer } from './lib/layers.js'
import { applyChangeSet } from './lib/applyEdits.js'
import { parseChangeSet } from '../src/lib/configEdits.js'
import { CONFIG_FILES } from './build-config.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const short = (v, n = 110) => {
  const s = (typeof v === 'string' ? v : JSON.stringify(v)).trim().replace(/\s*\n\s*/g, ' ⏎ ')
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}

/** Where some page text sits in the app's source: up to three "file:line". */
function findInSource(text) {
  const needle = String(text || '').trim()
  if (needle.length < 6 || needle.length > 300 || needle.includes('\n')) return []
  const hits = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (hits.length >= 3) return
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(vue|js)$/.test(e.name)) {
        fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
          if (hits.length < 3 && line.includes(needle)) hits.push(`${path.relative(ROOT, p)}:${i + 1}`)
        })
      }
    }
  }
  walk(path.join(ROOT, 'src'))
  return hits
}

function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const force = args.includes('--force')
  const file = args.find(a => !a.startsWith('--'))
  if (!file) {
    console.error('Usage: npm run apply-edits -- <suggested-edits file> [--dry-run] [--force]')
    process.exit(2)
  }
  if (!fs.existsSync(file)) { console.error(`No such file: ${file}`); process.exit(2) }
  const parsed = parseChangeSet(fs.readFileSync(file, 'utf8'))
  if (!parsed.ok) { console.error(parsed.error); process.exit(2) }
  const set = parsed.set

  let layer
  try { layer = selectLayer(ROOT) } catch (e) { console.error(e.message); process.exit(2) }
  if (!layer) {
    console.error('There is no layer to write to (ORDP_LAYER=none).  Suggested edits go into a school\'s layer, never the base.')
    process.exit(2)
  }
  const layerName = `layers/${layer.name}`

  const result = applyChangeSet({ set, baseDir: path.join(ROOT, 'config'), layerDir: layer.dir, configFiles: CONFIG_FILES, force })
  const { applied, manual, skipped, files } = result

  console.log(set.summary)
  if (set.site?.institution) console.log(`Made on: ${set.site.institution}${set.site.version ? `, version ${set.site.version}` : ''}`)
  console.log('')

  // Write, then let the build be the judge.
  let built = null
  if (files.length && !dryRun) {
    for (const f of files) {
      const p = path.join(layer.dir, f.rel)
      fs.mkdirSync(path.dirname(p), { recursive: true })
      fs.writeFileSync(p, f.after)
    }
    built = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-config.js')], { cwd: ROOT, env: process.env, encoding: 'utf8' })
    if (built.status !== 0) {
      for (const f of files) {
        const p = path.join(layer.dir, f.rel)
        if (f.before === null) fs.rmSync(p, { force: true })
        else fs.writeFileSync(p, f.before)
      }
      const out = `${built.stdout || ''}\n${built.stderr || ''}`
      const from = out.indexOf('Validation errors')
      console.error('The config no longer builds with these changes, so every file was put back and nothing was applied.\n')
      console.error((from >= 0 ? out.slice(from) : out.split('\n').slice(-15).join('\n')).trim())
      process.exit(1)
    }
  }

  if (applied.length) {
    console.log(`${dryRun ? 'Would apply' : 'Applied'} to ${layerName} (${applied.length}):`)
    for (const { change, rel } of applied) {
      console.log(`  ✓ ${change.label || change.path}   [${rel}]`)
      console.log(`      was: ${short(change.was)}`)
      console.log(`      now: ${short(change.now)}`)
      if (change.note) console.log(`      why: ${short(change.note)}`)
    }
    console.log('')
  }

  if (skipped.length) {
    console.log(`Skipped (${skipped.length}):`)
    for (const { change, why, current } of skipped) {
      console.log(`  - ${change.label || change.path}`)
      if (why === 'already') console.log('      already says this')
      else if (why === 'gone') console.log('      this value is not in the config any more')
      else {
        console.log('      the site\'s text has changed since this was suggested (use --force to apply it anyway)')
        console.log(`      they saw:    ${short(change.was)}`)
        console.log(`      it now says: ${short(current)}`)
        console.log(`      they wanted: ${short(change.now)}`)
      }
    }
    console.log('')
  }

  if (manual.length) {
    console.log(`For a person (${manual.length}):`)
    for (const { change, why } of manual) {
      if (why === 'flag') {
        console.log(`  ? Flagged, no rewrite: ${change.label || change.path || `page text on ${change.page}`}`)
        console.log(`      text: ${short(change.was)}`)
        console.log(`      why:  ${short(change.note || '(no reason given)')}`)
      } else if (why === 'page text') {
        console.log(`  ✎ Page text on ${change.page || 'the site'}`)
        console.log(`      was: ${short(change.was)}`)
        console.log(`      now: ${short(change.now)}`)
        if (change.note) console.log(`      why: ${short(change.note)}`)
        const hits = findInSource(change.was)
        console.log(hits.length ? `      found in: ${hits.join(', ')}` : '      not found word for word in src/: it may be built from several pieces')
      } else {
        console.log(`  ✎ ${change.label || change.path}`)
        console.log(`      could not be set automatically: ${why}`)
        console.log(`      was: ${short(change.was)}`)
        console.log(`      now: ${short(change.now)}`)
      }
    }
    console.log('')
  }

  if (!applied.length) {
    console.log(dryRun ? 'Nothing would be written.' : 'Nothing was written.')
    return
  }
  if (dryRun) {
    console.log(`Dry run: nothing was written.  ${files.length} file${files.length === 1 ? '' : 's'} would change: ${files.map(f => `${layerName}/${f.rel}`).join(', ')}`)
    return
  }
  console.log(`The config builds.  Changed: ${files.map(f => `${layerName}/${f.rel}${f.before === null ? ' (new)' : ''}`).join(', ')}`)
  console.log('Look over `git diff`, then commit.  A message you can use:\n')
  const who = [set.author?.name, set.author?.office && `(${set.author.office})`].filter(Boolean).join(' ') || 'a reviewer'
  console.log(`content: apply ${applied.length} suggested edit${applied.length === 1 ? '' : 's'} from ${who}\n`)
  for (const { change } of applied) {
    console.log(`- ${change.label || change.path}${change.note ? `: ${short(change.note, 160)}` : ''}`)
  }
  const left = manual.length + skipped.filter(s => s.why === 'stale').length
  if (left) console.log(`\n${left} more in the file still need${left === 1 ? 's' : ''} a person.`)
}

main()
