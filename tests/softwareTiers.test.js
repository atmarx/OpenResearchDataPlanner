import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolveTierOrder, softwareTierCheck } from '../src/lib/softwareTiers.js'

const config = JSON.parse(readFileSync(new URL('../public/config.json', import.meta.url)))
const tiers = config.tiers

describe('resolveTierOrder', () => {
  it('accepts a slug or a short name', () => {
    expect(resolveTierOrder('medium', tiers)).toBe(resolveTierOrder('L2', tiers))
    expect(resolveTierOrder('l2', tiers)).not.toBeNull()
  })

  it('returns null for no limit or an unknown name', () => {
    expect(resolveTierOrder(null, tiers)).toBeNull()
    expect(resolveTierOrder('L9', tiers)).toBeNull()
  })
})

describe('softwareTierCheck', () => {
  const capped = { tier_restrictions: { max_tier: 'L2', notes: 'Not for regulated data' } }
  const floored = { tier_restrictions: { min_tier: 'high' } }

  it('allows software at or below its ceiling', () => {
    expect(softwareTierCheck(capped, 'low', tiers).allowed).toBe(true)
    expect(softwareTierCheck(capped, 'medium', tiers).allowed).toBe(true)
  })

  it('blocks software above its ceiling, with the notes', () => {
    const r = softwareTierCheck(capped, 'high', tiers)
    expect(r).toEqual({ allowed: false, reason: 'above_max', notes: 'Not for regulated data' })
  })

  it('blocks software below its floor', () => {
    expect(softwareTierCheck(floored, 'low', tiers).reason).toBe('below_min')
    expect(softwareTierCheck(floored, 'restricted', tiers).allowed).toBe(true)
  })

  it('allows anything without limits or without a tier', () => {
    expect(softwareTierCheck({}, 'restricted', tiers).allowed).toBe(true)
    expect(softwareTierCheck(capped, null, tiers).allowed).toBe(true)
  })

  it('every limit in the shipped catalog names a real tier', () => {
    for (const sw of config.software?.software || []) {
      for (const key of ['min_tier', 'max_tier']) {
        const ref = sw.tier_restrictions?.[key]
        if (ref != null) expect(resolveTierOrder(ref, tiers), `${sw.slug} ${key}=${ref}`).not.toBeNull()
      }
    }
  })
})
