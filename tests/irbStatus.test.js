import { describe, it, expect } from 'vitest'
import { resolveIrbStatus } from '../src/lib/irbStatus.js'

describe('IRB applet — a protocol silent on AI is never "covered"', () => {
  it('silent protocol + silent consent + not HIPAA → amendment needed', () => {
    expect(resolveIrbStatus({ protocolMentions: 'none', consentCovers: false, status: 'covered' }))
      .toBe('amendment_needed')
  })

  it('silent protocol + vague "computational analysis" consent → amendment needed', () => {
    expect(resolveIrbStatus({ protocolMentions: 'none', consentCovers: 'unclear', status: 'covered' }))
      .toBe('amendment_needed')
  })

  it('silent protocol but consent mentions AI → ask the IRB', () => {
    expect(resolveIrbStatus({ protocolMentions: 'none', consentCovers: true, status: 'covered' }))
      .toBe('consult_irb')
  })

  it('a protocol that explicitly permits AI can still be covered', () => {
    expect(resolveIrbStatus({ protocolMentions: 'explicit', toolsCovered: 'specific', status: 'covered' }))
      .toBe('covered')
  })

  it('stricter outcomes pass through untouched', () => {
    expect(resolveIrbStatus({ protocolMentions: 'none', status: 'prohibited' })).toBe('prohibited')
    expect(resolveIrbStatus({ protocolMentions: 'none', status: 'local_only' })).toBe('local_only')
  })

  it('no status falls back to consult_irb', () => {
    expect(resolveIrbStatus({})).toBe('consult_irb')
  })
})
