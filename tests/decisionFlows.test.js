import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { analyzeFlow } from '../src/lib/decisionFlowPaths.js'
import { DATA_CHECK_QUESTIONS, SENSITIVITY_LEVELS } from '../src/lib/dataCheckQuestions.js'
import { IRB_QUESTIONS, IRB_STATUS_INFO } from '../src/lib/flows/irbWorkflow.js'
import { resolveIrbStatus } from '../src/lib/irbStatus.js'
import {
  DISCLOSURE_QUESTIONS,
  DISCLOSURE_GUIDANCE,
  resolveDisclosureRequirement
} from '../src/lib/flows/disclosureFramework.js'
import {
  VERIFICATION_QUESTIONS,
  VERIFICATION_OUTCOMES,
  resolveVerificationOutcome
} from '../src/lib/flows/verificationGate.js'
import { TOOL_CATEGORIES, getToolStatus } from '../src/lib/flows/toolPicker.js'
import {
  yamlToFlowQuestions,
  resolveStakesLevel,
  resolveHipaaOutcome,
  resolveIrbAmendmentOutcome
} from '../src/lib/flows/yamlFlows.js'

// Every /ai applet built on DecisionFlow, walked path by path.  The IRB
// Workflow told researchers with a protocol silent on AI that they were
// "covered" for months because nothing walked the tree; this does.
//
// For each flow: the structure DecisionFlow needs at runtime (every `next`
// resolves, every question is reachable, no cycles, no option that strands the
// user), every path lands on a result card that exists, and every card is
// reachable.  Then the rules each flow is meant to enforce.

const ROOT = path.resolve(__dirname, '..')
const loadYaml = (rel) => yaml.load(fs.readFileSync(path.join(ROOT, rel), 'utf8'))

const stakesYaml = loadYaml('config/ai-guidance/stakes-assessment.yaml')
const hipaaYaml = loadYaml('config/clinical/hipaa-deidentification.yaml')
const irbAmendYaml = loadYaml('config/clinical/irb-amendment.yaml')

// name → questions, how a path's outcome is resolved, and the result map it
// must land in.  ClinicalValidation is a checklist, not a DecisionFlow.
const FLOWS = {
  'Data Check': {
    questions: DATA_CHECK_QUESTIONS,
    // DataCheck.vue falls back to 'internal' when no answer set a sensitivity;
    // we resolve without the fallback so a path that forgets fails here.
    resolve: (p) => p.output.sensitivity,
    results: SENSITIVITY_LEVELS
  },
  'IRB Workflow': {
    questions: IRB_QUESTIONS,
    resolve: (p) => resolveIrbStatus(p.output),
    results: IRB_STATUS_INFO
  },
  'Disclosure Framework': {
    questions: DISCLOSURE_QUESTIONS,
    resolve: (p) => resolveDisclosureRequirement(p.output),
    results: DISCLOSURE_GUIDANCE
  },
  'Verification Gate': {
    questions: VERIFICATION_QUESTIONS,
    resolve: (p) => resolveVerificationOutcome(p.output, p.flags),
    results: VERIFICATION_OUTCOMES
  },
  'Stakes Assessment': {
    questions: yamlToFlowQuestions(stakesYaml.questions),
    resolve: (p) => resolveStakesLevel(p.output),
    results: stakesYaml.outcomes
  },
  'HIPAA De-identification': {
    questions: yamlToFlowQuestions(hipaaYaml.questions),
    resolve: (p) => resolveHipaaOutcome(p.output, p.flags),
    results: hipaaYaml.outcomes
  },
  'IRB Amendment': {
    questions: yamlToFlowQuestions(irbAmendYaml.questions),
    resolve: (p) => resolveIrbAmendmentOutcome(p.output),
    results: irbAmendYaml.outcomes
  }
}

const analyzed = Object.fromEntries(
  Object.entries(FLOWS).map(([name, flow]) => {
    const { paths, problems } = analyzeFlow(flow.questions)
    return [name, { ...flow, problems, paths: paths.map((p) => ({ ...p, outcome: flow.resolve(p) })) }]
  })
)

const pathLabel = (p) => Object.values(p.answers).join(' › ')
const visits = (p, questionId) => p.questions.includes(questionId)

describe.each(Object.keys(FLOWS))('%s — structure', (name) => {
  const { problems, paths, results } = analyzed[name]

  it('every `next` resolves, every question is reachable, no cycles or dead ends', () => {
    expect(problems).toEqual({
      duplicateIds: [],
      duplicateValues: [],
      missingTargets: [],
      deadEnds: [],
      cycles: [],
      unreachable: []
    })
  })

  it('has paths to walk', () => {
    expect(paths.length).toBeGreaterThan(0)
  })

  it('every path lands on a result card that exists', () => {
    const missing = paths.filter((p) => !(p.outcome in results)).map((p) => `${pathLabel(p)} → ${p.outcome}`)
    expect(missing).toEqual([])
  })

  it('every result card is reachable by some path', () => {
    const reached = new Set(paths.map((p) => p.outcome))
    expect(Object.keys(results).filter((k) => !reached.has(k))).toEqual([])
  })
})

describe('Data Check — rules', () => {
  const { paths } = analyzed['Data Check']

  it('peer-review material is restricted and flagged on every path', () => {
    const review = paths.filter((p) => p.answers['data-type'] === 'peer-review')
    expect(review.length).toBeGreaterThan(0)
    for (const p of review) {
      expect(p.outcome, pathLabel(p)).toBe('restricted')
      expect(p.flags, pathLabel(p)).toContain('peer-review')
    }
  })

  it('student records never get the HIPAA de-identification questions', () => {
    const student = paths.filter((p) => p.answers['data-type'] === 'student')
    expect(student.length).toBeGreaterThan(0)
    for (const p of student) {
      expect(visits(p, 'deidentification'), pathLabel(p)).toBe(false)
      expect(visits(p, 'ferpa-deidentification'), pathLabel(p)).toBe(true)
      expect(p.flags, pathLabel(p)).toContain('ferpa')
    }
  })

  it('identifiable student records never come out below High', () => {
    for (const p of paths.filter((x) => x.output.dataType === 'student' && x.output.deidentified === false)) {
      expect(p.outcome, pathLabel(p)).toBe('high')
    }
  })

  it('export-controlled inputs and restricted export data are always Restricted', () => {
    for (const p of paths.filter((x) => x.flags.includes('export-control'))) {
      expect(p.outcome, pathLabel(p)).toBe('restricted')
    }
  })
})

describe('Tool Picker — gating against every Data Check outcome', () => {
  const sensitivities = [...new Set(analyzed['Data Check'].paths.map((p) => p.outcome))]
  const category = (id) => TOOL_CATEGORIES.find((c) => c.id === id)

  it('every sensitivity Data Check can produce is one Tool Picker was written for', () => {
    const known = new Set(TOOL_CATEGORIES.flatMap((c) => [...c.forSensitivity, ...c.prohibited]))
    // 'variable' (IRB-determined) is deliberately in no list: every category is caution.
    expect(sensitivities.filter((s) => s !== 'variable' && !known.has(s))).toEqual([])
  })

  it('consumer tools are prohibited for High and Restricted data', () => {
    expect(getToolStatus(category('consumer'), 'high')).toBe('prohibited')
    expect(getToolStatus(category('consumer'), 'restricted')).toBe('prohibited')
  })

  it('nothing is plainly "available" for Restricted data — not even local models', () => {
    for (const c of TOOL_CATEGORIES) {
      expect(getToolStatus(c, 'restricted'), c.id).not.toBe('available')
    }
  })

  it('IRB-determined sensitivity leaves every category at caution', () => {
    for (const c of TOOL_CATEGORIES) {
      expect(getToolStatus(c, 'variable'), c.id).toBe('caution')
    }
  })
})

describe('IRB Workflow — rules', () => {
  const { paths } = analyzed['IRB Workflow']

  it('a protocol that never mentions AI is never "covered"', () => {
    const silent = paths.filter((p) => p.output.protocolMentions === 'none')
    expect(silent.length).toBeGreaterThan(0)
    expect(silent.filter((p) => p.outcome === 'covered').map(pathLabel)).toEqual([])
  })

  it('PHI with no BAA is prohibited, whatever came before', () => {
    const noBaa = paths.filter((p) => p.output.baaRequired && p.output.baaInPlace === false)
    expect(noBaa.length).toBeGreaterThan(0)
    for (const p of noBaa) expect(p.outcome, pathLabel(p)).toBe('prohibited')
  })

  it('a protocol that prohibits AI is prohibited', () => {
    for (const p of paths.filter((x) => x.output.protocolMentions === 'prohibits')) {
      expect(p.outcome, pathLabel(p)).toBe('prohibited')
    }
  })

  it('"covered" only comes from a protocol that explicitly permits AI and passes the BAA check', () => {
    for (const p of paths.filter((x) => x.outcome === 'covered')) {
      expect(p.output.protocolMentions, pathLabel(p)).toBe('explicit')
      expect(visits(p, 'baa-check'), pathLabel(p)).toBe(true)
    }
  })
})

describe('Disclosure Framework — rules', () => {
  const { paths } = analyzed['Disclosure Framework']

  it('reviewing someone else\'s work always ends at "don\'t put it into an AI tool"', () => {
    const review = paths.filter((p) => p.output.context === 'review')
    expect(review.length).toBeGreaterThan(0)
    for (const p of review) expect(p.outcome, pathLabel(p)).toBe('review-confidential')
  })

  it('AI-made research images are "usually not allowed" whatever the venue said', () => {
    const images = paths.filter((p) => p.output.aiRole === 'figures-research')
    expect(images.length).toBeGreaterThan(0)
    for (const p of images) expect(p.outcome, pathLabel(p)).toBe('research-images')
  })

  it('the NIH and NSF answers survive the AI-role question', () => {
    for (const sponsor of ['nih', 'nsf']) {
      const sponsored = paths.filter((p) => p.output.sponsor === sponsor && p.output.aiRole !== 'figures-research')
      expect(sponsored.length, sponsor).toBeGreaterThan(0)
      for (const p of sponsored) expect(p.outcome, pathLabel(p)).toBe(sponsor)
    }
  })

  it('only public communication falls back to the default card', () => {
    const fallback = paths.filter((p) => !p.output.requirement)
    expect([...new Set(fallback.map((p) => p.output.context))]).toEqual(['public'])
  })
})

describe('Verification Gate — rules', () => {
  const { paths } = analyzed['Verification Gate']

  it('no escape hatch: no option offers to proceed without checking', () => {
    const values = VERIFICATION_QUESTIONS.flatMap((q) => q.options.map((o) => `${q.id}:${o.value}`))
    expect(values.filter((v) => /proceed|anyway|low-stakes/i.test(v))).toEqual([])
  })

  it('no time to verify ends at exploration only (or blocked), never pass', () => {
    const noTime = paths.filter((p) => p.output.timeAllocated === false)
    expect(noTime.length).toBeGreaterThan(0)
    for (const p of noTime) expect(['exploration_only', 'blocked'], pathLabel(p)).toContain(p.outcome)
  })

  it('no expertise and no expert review is blocked', () => {
    for (const p of paths.filter((x) => x.output.expertiseLevel === 'none' && !x.output.expertReviewPlanned)) {
      expect(p.outcome, pathLabel(p)).toBe('blocked')
    }
  })

  it('"pass" means a plan to check, from someone able to check', () => {
    for (const p of paths.filter((x) => x.outcome === 'pass')) {
      expect(p.output.canVerify, pathLabel(p)).toBe(true)
      expect(visits(p, 'plan'), pathLabel(p)).toBe(true)
    }
  })
})

describe('Stakes Assessment — rules', () => {
  const { paths } = analyzed['Stakes Assessment']
  const LEVEL_KEYS = ['audience_level', 'decision_level', 'catch_level', 'cost_level']

  it('every path rates all four dimensions (no silent default of 1)', () => {
    for (const p of paths) {
      for (const k of LEVEL_KEYS) expect(p.output[k], `${pathLabel(p)} ${k}`).toBeTypeOf('number')
    }
  })

  it('the worst dimension sets the level', () => {
    const order = ['low', 'medium', 'high', 'critical']
    for (const p of paths) {
      const max = Math.max(...LEVEL_KEYS.map((k) => p.output[k]))
      expect(p.outcome, pathLabel(p)).toBe(order[Math.min(max, 4) - 1])
    }
  })
})

describe('HIPAA De-identification — rules', () => {
  const { paths } = analyzed['HIPAA De-identification']

  it('genomic data always gets the genomic card, never "compliant"', () => {
    const genomic = paths.filter((p) => p.output.data_type === 'genomic')
    expect(genomic.length).toBeGreaterThan(0)
    for (const p of genomic) expect(p.outcome, pathLabel(p)).toBe('genomic-special')
  })

  it('Safe Harbor is only "compliant" with all 18 removed and no actual knowledge', () => {
    for (const p of paths.filter((x) => x.outcome === 'safe-harbor-compliant')) {
      expect(p.output.safeharbor_18, pathLabel(p)).toBe(true)
      expect(p.output.actual_knowledge, pathLabel(p)).toBe(false)
    }
  })

  it('Expert Determination is only "compliant" when documented', () => {
    for (const p of paths.filter((x) => x.outcome === 'expert-determination')) {
      expect(p.output.expert_documented, pathLabel(p)).toBe(true)
    }
  })
})

describe('IRB Amendment — rules', () => {
  const { paths } = analyzed['IRB Amendment']

  it('a protocol silent on AI always needs an amendment (agrees with IRB Workflow)', () => {
    const silent = paths.filter((p) => p.answers['protocol-mentions-ai'] === 'silent')
    expect(silent.length).toBeGreaterThan(0)
    for (const p of silent) expect(p.outcome, pathLabel(p)).not.toBe('no-amendment-needed')
  })

  it('"feels like a stretch" needs an amendment', () => {
    for (const p of paths.filter((x) => x.answers['gray-area'] === 'stretch')) {
      expect(p.outcome, pathLabel(p)).not.toBe('no-amendment-needed')
    }
  })

  it('"uncertain, want IRB confirmation" asks the IRB, never "No Amendment Needed"', () => {
    const unsure = paths.filter((x) => x.answers['gray-area'] === 'unclear')
    expect(unsure.length).toBeGreaterThan(0)
    for (const p of unsure) expect(p.outcome, pathLabel(p)).toBe('ask-irb-first')
  })
})
