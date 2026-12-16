import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { monthsSince, reviewWindow, staleGuides, staleGuidesMessage } from '../src/lib/guideReviews.js'
import { validateNavigation } from '../src/lib/navigation.js'

// The AI guides' "reviewed" dates (config/ai-guidance/catalog.yaml).  The build
// warns about stale guides and never fails on age.  These tests pin the month
// arithmetic, the off switch and the format check, and make sure every guide
// the base ships has a date.

const cfg = (catalog) => ({ aiGuidance: { catalog } })
const guide = (id, reviewed) => ({ id, title: id, reviewed })
const at = (y, m) => new Date(y, m - 1, 15)

describe('monthsSince', () => {
  it('counts calendar months, across a year boundary', () => {
    expect(monthsSince('2026-12', at(2026, 12))).toBe(0)
    expect(monthsSince('2026-12', at(2027, 6))).toBe(6)
    expect(monthsSince('2026-07', at(2027, 1))).toBe(6)
  })
})

describe('staleGuides', () => {
  const catalog = {
    sections: [
      { id: 'a', guides: [guide('fresh', '2026-12'), guide('old', '2026-06'), guide('none')] },
      { id: 'c', path: 'clinical', guides: [guide('older', '2025-12')] }
    ]
  }

  it('lists guides at or past the window, oldest first, plus undated ones', () => {
    const r = staleGuides(cfg(catalog), at(2026, 12))
    expect(r.window).toBe(6)
    expect(r.stale.map(g => g.route)).toEqual(['/ai/clinical/older', '/ai/old'])
    expect(r.unreviewed.map(g => g.route)).toEqual(['/ai/none'])
  })

  it('honours review_window_months, and 0 turns it off', () => {
    expect(staleGuides(cfg({ ...catalog, review_window_months: 12 }), at(2026, 12)).stale.map(g => g.route))
      .toEqual(['/ai/clinical/older'])
    const off = staleGuides(cfg({ ...catalog, review_window_months: 0 }), at(2030, 1))
    expect(off.stale).toEqual([])
    expect(off.unreviewed).toEqual([])
    expect(staleGuidesMessage(off)).toBe('')
  })

  it('says how to clear it and that it never fails the build', () => {
    const msg = staleGuidesMessage(staleGuides(cfg(catalog), at(2026, 12)))
    expect(msg).toContain('/ai/old')
    expect(msg).toContain('never fails the build')
  })
})

describe('catalog validation', () => {
  const sec = (g) => ({ sections: [{ id: 's', title: 'S', guides: [{ id: 'x', title: 'X', question: 'Q?', ...g }] }] })

  it('rejects a malformed date or window', () => {
    expect(validateNavigation(cfg(sec({ reviewed: '2026-13' }))).errors.join()).toMatch(/YYYY-MM/)
    expect(validateNavigation(cfg(sec({ reviewed: 'Dec 2026' }))).errors.join()).toMatch(/YYYY-MM/)
    expect(validateNavigation(cfg({ ...sec({}), review_window_months: -1 })).errors.join()).toMatch(/review_window_months/)
  })

  it('accepts a good date and window', () => {
    const { errors } = validateNavigation(cfg({ ...sec({ reviewed: '2026-12' }), review_window_months: 6 }))
    expect(errors.filter(e => /reviewed|review_window/.test(e))).toEqual([])
  })
})

describe('the base catalog', () => {
  const base = yaml.load(fs.readFileSync(path.resolve(__dirname, '..', 'config', 'ai-guidance', 'catalog.yaml'), 'utf8'))

  it('dates every guide it ships', () => {
    const { unreviewed } = staleGuides(cfg(base), new Date())
    expect(unreviewed).toEqual([])
  })
})
