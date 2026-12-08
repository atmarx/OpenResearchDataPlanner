import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { LEGACY_SERVICE_SLUGS, LEGACY_SUBSIDY_SLUGS, migrateLegacySlugs } from '../src/lib/legacySlugs.js'

const config = JSON.parse(readFileSync(new URL('../public/config.json', import.meta.url), 'utf8'))
const serviceSlugs = new Set(config.services.map(s => s.slug))

describe('legacy slug migration (AWS/Azure → StratusQuo, Globus → Fauxbus, OneDrive → ownCloud)', () => {
  it('every legacy slug points at a service that exists, and no old slug survives in config', () => {
    for (const [oldSlug, newSlug] of Object.entries(LEGACY_SERVICE_SLUGS)) {
      expect(serviceSlugs.has(newSlug), `${oldSlug} → ${newSlug}`).toBe(true)
      expect(serviceSlugs.has(oldSlug), `${oldSlug} still in config`).toBe(false)
    }
  })

  it('every legacy subsidy points at a subsidy that exists', () => {
    const subsidySlugs = new Set(config.services.flatMap(s => (s.subsidies || []).map(x => x.slug)))
    for (const newSlug of Object.values(LEGACY_SUBSIDY_SLUGS)) expect(subsidySlugs.has(newSlug)).toBe(true)
  })

  it('renames services and subsidies, and collapses AWS + Azure twins to one line', () => {
    const out = migrateLegacySlugs({
      tier: 'low',
      selected_services: [
        { service_slug: 'aws-compute-small', estimate: 100, use_subsidy: 'aws-credits' },
        { service_slug: 'azure-compute-small', estimate: 50 },
        { service_slug: 'onedrive', estimate: 0.5 },
        { service_slug: 'hpc-compute', estimate: 1000 }
      ]
    })
    expect(out.tier).toBe('low')
    expect(out.selected_services).toEqual([
      { service_slug: 'stratusquo-compute-small', estimate: 100, use_subsidy: 'stratusquo-credits' },
      { service_slug: 'owncloud', estimate: 0.5 },
      { service_slug: 'hpc-compute', estimate: 1000 }
    ])
  })

  it('leaves a session with no services alone', () => {
    const s = { tier: null }
    expect(migrateLegacySlugs(s)).toBe(s)
  })
})
