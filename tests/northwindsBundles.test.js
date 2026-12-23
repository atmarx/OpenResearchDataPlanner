import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// Bundles are one click, so whatever they get wrong lands in a budget whole.
// These hold the demo's bundles to rules the build doesn't check.
const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'public', 'config.json'), 'utf8'))
const services = Object.fromEntries(config.services.map(s => [s.slug, s]))
const mapped = new Set(config.mappings.map(m => `${m.service}@${m.tier}`))

describe.each(config.bundles.map(b => [b.slug, b]))('bundle %s', (_slug, bundle) => {
  it('only holds services offered at every tier it recommends', () => {
    const missing = bundle.recommended_tiers.flatMap(t => bundle.services.filter(s => !mapped.has(`${s.service}@${t}`)).map(s => `${s.service}@${t}`))
    expect(missing).toEqual([])
  })

  it('leaves archive tiers to the Estimate step, which prices them after the grant', () => {
    expect(bundle.services.filter(s => services[s.service].is_archive_tier)).toEqual([])
  })

  it('starts each estimate inside the range the service accepts', () => {
    for (const { service, default_estimate: n } of bundle.services) {
      const { min_value: min = 0, max_value: max = Infinity } = services[service].estimation || {}
      expect(n, `${service} in ${bundle.slug}`).toBeGreaterThanOrEqual(min)
      expect(n, `${service} in ${bundle.slug}`).toBeLessThanOrEqual(max)
    }
  })

  it('asks for one ACCESS level, not several', () => {
    expect(bundle.services.filter(s => s.service.startsWith('access-')).length).toBeLessThanOrEqual(1)
  })
})
