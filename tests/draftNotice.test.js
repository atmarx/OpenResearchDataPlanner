// The draft notice: the bar a school turns on while its site is under review.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { draftNotice, validateDraftNotice, DRAFT_TEXT } from '../src/lib/draftNotice.js'
import { validateConfig } from '../scripts/build-config.js'

const root = path.resolve(__dirname, '..')
const built = JSON.parse(fs.readFileSync(path.join(root, 'public/config.json'), 'utf8'))
const baseMeta = yaml.load(fs.readFileSync(path.join(root, 'config/meta.yaml'), 'utf8'))
const withNotice = (d) => ({ ...built, meta: { ...built.meta, draft_notice: d } })

describe('draftNotice', () => {
  it('ships switched off, in the base and in the built demo', () => {
    expect(baseMeta.draft_notice.enabled).toBe(false)
    expect(draftNotice(built)).toBeNull()
    expect(draftNotice({})).toBeNull()
    expect(draftNotice(withNotice({ text: 'Draft' }))).toBeNull()
  })

  it('says what the school wrote once it is on', () => {
    expect(draftNotice(withNotice({ enabled: true, text: ' Review copy \n for the Privacy Office ', detail: 'Until January 15.' })))
      .toEqual({ text: 'Review copy for the Privacy Office', detail: 'Until January 15.', suggest: true })
  })

  it('falls back to the shipped wording when the text is blank', () => {
    expect(baseMeta.draft_notice.text).toBe(DRAFT_TEXT)
    expect(draftNotice(withNotice({ enabled: true, text: '  ' })).text).toBe(DRAFT_TEXT)
    expect(draftNotice(withNotice({ enabled: true })).detail).toBeNull()
  })

  it('offers suggest-edits unless the school says no', () => {
    expect(draftNotice(withNotice({ enabled: true })).suggest).toBe(true)
    expect(draftNotice(withNotice({ enabled: true, suggest_edits: false })).suggest).toBe(false)
  })

  it('only "enabled: true" turns it on', () => {
    expect(draftNotice(withNotice({ enabled: 'yes' }))).toBeNull()
    expect(draftNotice(withNotice({ enabled: 1 }))).toBeNull()
  })
})

describe('validateDraftNotice', () => {
  it('accepts the shipped block and a missing one', () => {
    expect(validateDraftNotice(built)).toEqual([])
    expect(validateDraftNotice({ meta: {} })).toEqual([])
    expect(validateDraftNotice(withNotice({ enabled: true, text: 'Draft', detail: null, suggest_edits: false }))).toEqual([])
  })

  it('names the setting that is wrong', () => {
    expect(validateDraftNotice(withNotice('on'))[0]).toMatch(/must be a map/)
    expect(validateDraftNotice(withNotice({ enabled: 'yes' }))[0]).toMatch(/draft_notice\.enabled must be true or false/)
    expect(validateDraftNotice(withNotice({ enabled: true, text: 12 }))[0]).toMatch(/draft_notice\.text must be text/)
    expect(validateDraftNotice(withNotice({ enabled: true, banner: 'x' }))[0]).toMatch(/draft_notice\.banner is not a setting/)
  })

  it('is part of the config build', () => {
    const { errors } = validateConfig(withNotice({ enabled: 'yes' }))
    expect(errors.some(e => /draft_notice\.enabled/.test(e))).toBe(true)
  })
})

describe('where the bar sits', () => {
  it('is mounted above the suggest-edits bar, and both share one stack', () => {
    const app = fs.readFileSync(path.join(root, 'src/App.vue'), 'utf8')
    expect(app.indexOf('<DraftBar />')).toBeGreaterThan(-1)
    expect(app.indexOf('<DraftBar />')).toBeLessThan(app.indexOf('<EditLayer />'))
    for (const f of ['src/components/layout/DraftBar.vue', 'src/components/edits/EditLayer.vue']) {
      expect(fs.readFileSync(path.join(root, f), 'utf8')).toMatch(/useSiteBar\('(draft|edits)'\)/)
    }
  })
})
