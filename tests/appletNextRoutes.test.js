import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import guidanceRoutes from '../src/router/guidance.routes.js'
import { nextStep } from '../src/lib/appletNext.js'

// AppletFrame's "Next" button does router.push(`/ai/${getNextApplet()}`). The
// router has no catch-all, so a slug that isn't a real child path renders a
// blank page — IrbAmendment returned 'clinical-validation' when the route is
// 'clinical/clinical-validation'. Scrape every applet's getNextApplet returns
// and check each against the /ai children.

const appletsDir = path.resolve(__dirname, '..', 'src', 'ai-guidance', 'applets')

function vueFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? vueFiles(path.join(dir, e.name)) : e.name.endsWith('.vue') ? [path.join(dir, e.name)] : []
  )
}

describe('AI guidance applet "next" targets', () => {
  const aiRoot = guidanceRoutes.find((r) => r.path === '/ai')
  const childPaths = new Set(aiRoot.children.map((c) => c.path))

  const targets = vueFiles(appletsDir).flatMap((file) => {
    const fn = fs.readFileSync(file, 'utf8').match(/function getNextApplet\([^)]*\)\s*\{[\s\S]*?\n\}/)
    if (!fn) return []
    return [...fn[0].matchAll(/return '([^']+)'/g)].map((m) => ({ file: path.basename(file), slug: m[1] }))
  })

  it('finds the applets it is meant to guard', () => {
    expect(targets.length).toBeGreaterThan(10)
  })

  it('every getNextApplet return is a real /ai route', () => {
    const broken = targets.filter((t) => !childPaths.has(t.slug))
    expect(broken).toEqual([])
  })
})

// A guide at the end of its path used to show a Continue button that went
// nowhere (Bias Assessment returns null), or no button at all (Verification
// Gate passes no next).  The button now reads Return and goes home.
describe('the button under a finished guide', () => {
  const aiRoot = guidanceRoutes.find((r) => r.path === '/ai')
  const realPaths = new Set(aiRoot.children.map((c) => (c.path ? `/ai/${c.path}` : '/ai')))

  it('continues to the next guide when there is one', () => {
    expect(nextStep({ getNextApplet: () => 'tool-picker', path: '/ai/data-check' }))
      .toEqual({ to: '/ai/tool-picker', label: 'Continue', end: false })
    expect(nextStep({ nextApplet: 'task-fit', path: '/ai/tool-picker' }).to).toBe('/ai/task-fit')
  })

  it('hands the guide its stored output, and lets the rule win over a fixed next', () => {
    const rule = (o) => (o?.flags?.includes('irb') ? 'irb-workflow' : 'tool-picker')
    expect(nextStep({ getNextApplet: rule, nextApplet: 'task-fit', output: { flags: ['irb'] } }).to).toBe('/ai/irb-workflow')
    expect(nextStep({ getNextApplet: rule, nextApplet: 'task-fit', output: null }).to).toBe('/ai/tool-picker')
  })

  it('returns to AI Guidance at the end of a path, whether the rule says null or there is none', () => {
    const end = { to: '/ai', label: 'Return to AI Guidance', end: true }
    expect(nextStep({ getNextApplet: () => null, path: '/ai/bias-assessment' })).toEqual(end)
    expect(nextStep({ path: '/ai/verification-gate' })).toEqual(end)
    expect(nextStep()).toEqual(end)
  })

  it('returns a clinical guide to the clinical page', () => {
    expect(nextStep({ getNextApplet: () => null, path: '/ai/clinical/hipaa-deident' }))
      .toEqual({ to: '/ai/clinical', label: 'Return to Clinical AI', end: true })
    expect(nextStep({ path: '/ai/clinical/clinical-validation' }).to).toBe('/ai/clinical')
  })

  it('only ever returns to a real page', () => {
    expect(realPaths.has('/ai')).toBe(true)
    expect(realPaths.has('/ai/clinical')).toBe(true)
  })
})
