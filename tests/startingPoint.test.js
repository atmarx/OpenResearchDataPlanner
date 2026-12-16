import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import Handlebars from '../src/lib/handlebars.js'
import { startingPoint, startingPointMarkdown } from '../src/lib/startingPoint.js'
import { loadConfigYaml, reader } from './helpers/config.js'

// The planner drafts; a person decides.  Every output has to say so: what a
// researcher takes away is where the conversation with their IT support
// starts, never a finished plan.  These tests are the "always" in that rule —
// add an output surface, add it here.

const ROOT = path.resolve(__dirname, '..')
const src = (p) => fs.readFileSync(path.join(ROOT, 'src', p), 'utf8')
const meta = loadConfigYaml('meta.yaml')

describe('the starting-point message', () => {
  it('ships in the config, in the words a school can change', () => {
    const sp = meta.starting_point
    for (const k of ['heading', 'short', 'long', 'action']) expect(sp?.[k], k).toBeTruthy()
    expect(startingPoint({ meta }).short).toBe(sp.short.trim())
  })

  it('survives a config that drops it', () => {
    const sp = startingPoint({ meta: {} })
    expect(sp.short).toMatch(/starting point/i)
    expect(sp.long).toMatch(/not a finished plan/i)
    expect(sp.action).toBeNull()
    expect(sp.contact).toBeNull()
    expect(startingPoint(undefined).heading).toBeTruthy()
  })

  it('names who to talk to from the contact config', () => {
    const sp = startingPoint({ meta: { contact: {
      primary: { type: 'email', value: 'rc@example.edu', label: 'Research Computing' },
      consultation_url: 'https://example.edu/consult'
    } } })
    expect(sp.contact).toEqual({ label: 'Research Computing', href: 'mailto:rc@example.edu' })
    expect(sp.action.href).toBe('https://example.edu/consult')
  })

  it('writes one unbroken blockquote for exported files', () => {
    const md = startingPointMarkdown({ meta })
    expect(md.startsWith('> **Draft for discussion.**')).toBe(true)
    expect(md).not.toContain('\n')
  })
})

describe('every output carries it', () => {
  // Screens that hand the researcher something.
  const screens = {
    'the homepage': 'components/wizard/WelcomeStep.vue',
    'the results page': 'components/wizard/ResultsStep.vue',
    'the slate': 'components/slate/SlateFooter.vue',
    'the export window': 'components/slate/ExportModal.vue'
  }
  for (const [name, file] of Object.entries(screens)) {
    it(`${name} shows the note`, () => {
      expect(src(file)).toMatch(/<StartingPointNote\b/)
    })
  }

  it('the results page leads with the full panel', () => {
    expect(src('components/wizard/ResultsStep.vue')).toMatch(/<StartingPointNote variant="panel"/)
  })

  // Files the planner writes.
  const writers = {
    'the budget export': 'components/wizard/ResultsStep.vue',
    'the data management plan': 'composables/useDMPGenerator.js',
    'the plan summary export': 'composables/useExport.js'
  }
  for (const [name, file] of Object.entries(writers)) {
    it(`${name} opens with the note`, () => {
      expect(src(file)).toMatch(/startingPointMarkdown\(configStore\.config\)/)
    })
  }

  it('the plan summary template prints it under the title', () => {
    const note = startingPointMarkdown({ meta })
    const out = Handlebars.compile(reader.text('export-templates/slate-export.md.hbs'))({
      projectName: 'Test', exportedAt: '2026-12-16T12:00:00Z', items: [], software: [],
      totals: { monthly: 0, annual: 0 }, startingPoint: note
    })
    const lines = out.split('\n').filter(l => l.trim())
    expect(lines[0]).toContain('(draft)')
    expect(lines[1]).toBe(note)
  })

  it('no screen tells a researcher the output is finished', () => {
    const finished = /Your Estimate is Ready|to include in your grant proposal\.|Copy or download this content/
    for (const f of ['components/wizard/ResultsStep.vue', 'components/slate/ExportModal.vue', 'components/slate/SlateFooter.vue']) {
      expect(src(f)).not.toMatch(finished)
    }
  })
})
