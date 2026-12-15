/**
 * The YAML-driven /ai decision flows: Stakes Assessment
 * (config/ai-guidance/stakes-assessment.yaml), HIPAA De-identification and
 * IRB Amendment (config/clinical/*.yaml).
 *
 * The applets read the YAML from the built config and turn it into
 * DecisionFlow's shape with yamlToFlowQuestions; the outcome resolvers below
 * pick the key into the YAML's `outcomes`.  Pure functions (no Vue deps) so
 * tests/decisionFlows.test.js can walk every path straight from the YAML.
 */

// snake_case YAML → DecisionFlow's camelCase question shape.
export function yamlToFlowQuestions(yamlQuestions = []) {
  return yamlQuestions.map(q => ({
    id: q.id,
    question: q.question,
    helpText: q.help_text,
    learnMore: q.learn_more ? { title: q.learn_more.title, content: q.learn_more.content } : undefined,
    options: (q.options || []).map(opt => ({
      value: opt.value,
      label: opt.label,
      description: opt.description,
      setsOutput: opt.sets_output || {},
      setsFlags: opt.sets_flags || [],
      clearsFlags: opt.clears_flags || [],
      next: opt.next
    }))
  }))
}

// Stakes: the highest of the four dimension levels (1–4) sets the outcome.
export function resolveStakesLevel(output) {
  const maxLevel = Math.max(
    output.audience_level || 1,
    output.decision_level || 1,
    output.catch_level || 1,
    output.cost_level || 1
  )
  if (maxLevel >= 4) return 'critical'
  if (maxLevel >= 3) return 'high'
  if (maxLevel >= 2) return 'medium'
  return 'low'
}

// HIPAA: first match wins.  A confirmed-compliant method beats the genomic
// special case, and anything unmatched falls through to not-compliant.
export function resolveHipaaOutcome(output, flags) {
  if (output.method === 'safe-harbor' && output.compliant) return 'safe-harbor-compliant'
  if (output.method === 'expert-determination' && output.compliant) return 'expert-determination'
  if (output.data_type === 'genomic') return 'genomic-special'
  if (flags.includes('expert-determination-recommended')) return 'expert-needed'
  return 'not-compliant'
}

// IRB amendment: needs_amendment + amendment_type pick the card.
// "Uncertain, want IRB confirmation" asks the IRB; it never means "covered".
export function resolveIrbAmendmentOutcome(output) {
  if (output.needs_amendment && output.amendment_type === 'full') return 'needs-full-amendment'
  if (output.needs_amendment) return 'needs-minor-amendment'
  if (output.action === 'request-determination') return 'ask-irb-first'
  return 'no-amendment-needed'
}
