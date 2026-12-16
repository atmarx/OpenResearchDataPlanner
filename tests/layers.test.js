import { describe, it, expect } from 'vitest'
import { mergeLayer, unitsOf, layerTouch, hashUnit, identityFor, reviewMode, inCI } from '../scripts/lib/layers.js'

describe('mergeLayer', () => {
  it('merges maps key by key, the layer winning', () => {
    const base = { institution: { name: 'Base U', short: 'BU' }, site: { title: 'Planner' } }
    expect(mergeLayer(base, { institution: { name: 'Drexel' } }, 'meta.yaml'))
      .toEqual({ institution: { name: 'Drexel', short: 'BU' }, site: { title: 'Planner' } })
  })

  it('merges list entries by identity, appending new ones', () => {
    const base = { services: [{ slug: 'a', name: 'A', price: 1 }, { slug: 'b', name: 'B', price: 2 }] }
    const layer = { services: [{ slug: 'b', price: 3 }, { slug: 'c', name: 'C' }] }
    expect(mergeLayer(base, layer, 'services.yaml').services).toEqual([
      { slug: 'a', name: 'A', price: 1 },
      { slug: 'b', name: 'B', price: 3 },
      { slug: 'c', name: 'C' }
    ])
  })

  it('drops an entry the layer declines, and replaces one it owns', () => {
    const base = { services: [{ slug: 'a', name: 'A', notes: 'x' }, { slug: 'b', name: 'B' }] }
    const layer = { services: [{ slug: 'a', _replace: true, name: 'Ours' }, { slug: 'b', _remove: true }] }
    expect(mergeLayer(base, layer, 'services.yaml').services).toEqual([{ slug: 'a', name: 'Ours' }])
  })

  it('identifies mappings by service and tier together', () => {
    const base = { mappings: [{ service: 's', tier: 'low', approval: 'automatic' }, { service: 's', tier: 'high', approval: 'review' }] }
    const layer = { mappings: [{ service: 's', tier: 'high', approval: 'consultation' }] }
    expect(mergeLayer(base, layer, 'mappings.yaml').mappings.map(m => m.approval)).toEqual(['automatic', 'consultation'])
  })

  it('replaces a list with no identity wholesale', () => {
    const base = { faq: [{ q: 'one' }, { q: 'two' }] }
    expect(mergeLayer(base, { faq: [{ q: 'ours' }] }, 'help.yaml').faq).toEqual([{ q: 'ours' }])
  })

  it('honours _replace and _remove on a map', () => {
    const base = { a: { x: 1, y: 2 }, b: 1, c: 2 }
    expect(mergeLayer(base, { _replace: ['a'], _remove: ['c'], a: { z: 3 } })).toEqual({ a: { z: 3 }, b: 1 })
    expect(mergeLayer(base, { _replace: true, only: 1 })).toEqual({ only: 1 })
  })

  it('refuses a list entry that does not say which base entry it changes', () => {
    const base = { services: [{ slug: 'a' }] }
    expect(() => mergeLayer(base, { services: [{ name: 'no slug' }] }, 'services.yaml')).toThrow(/no identity \(slug\)/)
  })

  it('leaves the base alone where the layer is silent, and strips directives from new content', () => {
    expect(mergeLayer({ a: 1 }, undefined)).toEqual({ a: 1 })
    expect(mergeLayer(undefined, { a: { _replace: true, b: 1 } })).toEqual({ a: { b: 1 } })
  })
})

describe('units and the review queue', () => {
  const services = { services: [{ slug: 'a', price: 1 }, { slug: 'b', price: 2 }] }
  const meta = { institution: { name: 'X', short: 'Y' }, ai_disclosure: { banner: { title: 't' }, enabled: true } }

  it('splits list entries and maps two levels deep', () => {
    expect(Object.keys(unitsOf('services.yaml', services))).toEqual(['services.yaml#services[a]', 'services.yaml#services[b]'])
    expect(Object.keys(unitsOf('meta.yaml', meta))).toEqual([
      'meta.yaml#institution.name', 'meta.yaml#institution.short',
      'meta.yaml#ai_disclosure.banner', 'meta.yaml#ai_disclosure.enabled'
    ])
  })

  it('says what the layer does to each unit', () => {
    const layer = { services: [{ slug: 'a', price: 9 }, { slug: 'b', _remove: true }] }
    const u = unitsOf('services.yaml', services)
    expect(layerTouch(layer, services, u['services.yaml#services[a]'].segs, 'services.yaml')).toBe('overridden')
    expect(layerTouch(layer, services, u['services.yaml#services[b]'].segs, 'services.yaml')).toBe('removed')
    expect(layerTouch(undefined, services, u['services.yaml#services[a]'].segs, 'services.yaml')).toBeNull()
    const m = unitsOf('meta.yaml', meta)
    expect(layerTouch({ institution: { name: 'D' } }, meta, m['meta.yaml#institution.short'].segs, 'meta.yaml')).toBeNull()
    expect(layerTouch({ _replace: ['institution'], institution: {} }, meta, m['meta.yaml#institution.short'].segs, 'meta.yaml')).toBe('overridden')
  })

  it('hashes content, not key order', () => {
    expect(hashUnit({ a: 1, b: [1, 2] })).toBe(hashUnit({ b: [1, 2], a: 1 }))
    expect(hashUnit({ a: 1 })).not.toBe(hashUnit({ a: 2 }))
  })

  it('needs a unique identity', () => {
    expect(identityFor('x.yaml', ['l'], [{ id: 1 }, { id: 1 }])).toBeNull()
  })
})

// ------------------------------------------------------------ the real split

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { baseUnits } from '../scripts/review-upstream.js'

const ROOT = path.resolve(__dirname, '..')

describe('the base and the Northwinds layer', () => {
  it('the base config/ builds and validates on its own, with no school layer', () => {
    const r = spawnSync('node', ['scripts/build-config.js', '--validate-only'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ORDP_LAYER: 'none' } })
    expect(r.status, r.stderr + r.stdout).toBe(0)
  })

  it('the base is generic: Northwinds and its fictional vendors live only in the layer', () => {
    const fiction = /(?<!layers\/)northwinds|stratusquo|fauxbus|nimbus nodes|cumulus/i
    const leaks = Object.entries(baseUnits(null))
      .filter(([, u]) => fiction.test(typeof u.value === 'string' ? u.value : JSON.stringify(u.value)))
      .map(([id]) => id)
    expect(leaks).toEqual([])
  })

  // A price a researcher reads has to be a school's own approved rate, so the
  // explainers' worked tables stay qualitative in the base; the layer brings
  // the numbers.  (Northwinds' $2,400 / 50 TB example once lived here unnamed,
  // which the name check above can't see.)
  it('the base explainers quote no dollar figures', () => {
    const priced = Object.entries(baseUnits(null))
      .filter(([id]) => id.startsWith('explainers.yaml#'))
      .filter(([, u]) => /\$\s?\d/.test(JSON.stringify(u.value)))
      .map(([id]) => id)
    expect(priced).toEqual([])
  })
})

// ------------------------------------------------------------ layer:from-config

import fs from 'node:fs'
import os from 'node:os'
import yaml from 'js-yaml'
import { layerDiff, layerFromConfig } from '../scripts/layer-from-config.js'
import { createConfigReader } from '../scripts/lib/layers.js'

describe('layer:from-config', () => {
  it('writes only what differs, by identity', () => {
    const base = { services: [{ slug: 'a', price: 1 }, { slug: 'b', price: 2 }], site: { title: 'T', tagline: 'x' } }
    const mine = { services: [{ slug: 'a', price: 5 }, { slug: 'b', price: 2 }, { slug: 'c', price: 3 }], site: { title: 'T', tagline: 'ours' } }
    expect(layerDiff(mine, base, 'services.yaml')).toEqual({
      services: [{ slug: 'a', price: 5 }, { slug: 'c', price: 3 }],
      site: { tagline: 'ours' }
    })
  })

  it('treats what a copy lacks as newer than the copy, unless strict', () => {
    const base = { services: [{ slug: 'a' }, { slug: 'new' }], feature: true }
    const mine = { services: [{ slug: 'a' }] }
    expect(layerDiff(mine, base, 'services.yaml')).toEqual({ services: [] })
    expect(layerDiff(mine, base, 'services.yaml', [], true)).toEqual({ services: [{ slug: 'new', _remove: true }], _remove: ['feature'] })
  })

  it('round-trips: a full copy of the Northwinds build, turned back into a layer, builds the same', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ordp-layer-'))
    const nw = createConfigReader({ baseDir: path.join(ROOT, 'config'), layer: { name: 'northwinds', dir: path.join(ROOT, 'layers', 'northwinds') } })
    try {
      // "A school's edited config/": every file, fully merged, as one flat copy.
      const old = path.join(tmp, 'old')
      const files = nw.files().filter(f => !f.endsWith('README.txt'))
      for (const f of files) {
        fs.mkdirSync(path.dirname(path.join(old, f)), { recursive: true })
        fs.writeFileSync(path.join(old, f), f.endsWith('.yaml') ? yaml.dump(nw.yaml(f)) : nw.text(f))
      }
      const layerDir = path.join(tmp, 'layer')
      layerFromConfig(old, layerDir, { strict: true })
      const back = createConfigReader({ baseDir: path.join(ROOT, 'config'), layer: { name: 'rt', dir: layerDir } })
      const sortLists = (v) => Array.isArray(v) ? v.map(sortLists).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
        : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortLists(v[k])])) : v
      for (const f of files) {
        if (f.endsWith('.yaml')) expect(sortLists(back.yaml(f)), f).toEqual(sortLists(nw.yaml(f)))
        else expect(back.text(f), f).toBe(nw.text(f))
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })
})

describe('review modes', () => {
  it('reads layer.yaml, lets ORDP_REVIEW override it, and defaults to audit', () => {
    const nw = { dir: path.join(ROOT, 'layers', 'northwinds') }
    expect(reviewMode(nw, {})).toBe('enforce')
    expect(reviewMode(nw, { ORDP_REVIEW: 'audit' })).toBe('audit')
    expect(reviewMode({ dir: os.tmpdir() }, {})).toBe('audit')
    expect(() => reviewMode(nw, { ORDP_REVIEW: 'strict' })).toThrow(/audit, enforce, off/)
  })

  it('knows CI when it sees it', () => {
    expect(inCI({ CI: 'woodpecker' })).toBe(true)
    expect(inCI({ CI: 'true' })).toBe(true)
    expect(inCI({ CI: 'false' })).toBe(false)
    expect(inCI({})).toBe(false)
  })
})
