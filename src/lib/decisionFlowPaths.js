/**
 * Walk every path through a DecisionFlow question list, the way
 * src/ai-guidance/components/DecisionFlow.vue does:
 *
 *   setsOutput  — shallow-merged; a later answer overwrites the same key
 *   setsFlags   — unioned into the flag list
 *   clearsFlags — applied after setsFlags
 *   next        — a question id, or 'complete'
 *
 * analyzeFlow returns every root-to-complete path ({ answers, output, flags,
 * questions }) plus the structural problems DecisionFlow would hit at runtime:
 * a `next` naming no question (it renders nothing), an option with no `next`
 * (the user is stuck on that question), a cycle, a question no path reaches,
 * duplicate question ids or option values.
 *
 * Used by tests/decisionFlows.test.js; pure, no Vue deps.
 */

const MAX_PATHS = 100000

export function analyzeFlow(questions, { startQuestion = null } = {}) {
  const byId = new Map()
  const problems = {
    duplicateIds: [],
    duplicateValues: [],
    missingTargets: [],
    deadEnds: [],
    cycles: [],
    unreachable: []
  }

  for (const q of questions) {
    if (byId.has(q.id)) problems.duplicateIds.push(q.id)
    byId.set(q.id, q)
    const seen = new Set()
    for (const opt of q.options || []) {
      if (seen.has(opt.value)) problems.duplicateValues.push(`${q.id}:${opt.value}`)
      seen.add(opt.value)
      if (!opt.next) problems.deadEnds.push(`${q.id}:${opt.value}`)
      else if (opt.next !== 'complete' && !byId.has(opt.next) && !questions.some(x => x.id === opt.next)) {
        problems.missingTargets.push(`${q.id}:${opt.value} → ${opt.next}`)
      }
    }
  }

  const startId = startQuestion || questions[0]?.id
  const reached = new Set()
  const paths = []

  function walk(id, state, onStack) {
    if (paths.length >= MAX_PATHS) throw new Error(`more than ${MAX_PATHS} paths — flow too large to enumerate`)
    const q = byId.get(id)
    if (!q) return
    reached.add(id)
    if (onStack.has(id)) {
      problems.cycles.push([...onStack, id].join(' → '))
      return
    }
    const stack = new Set(onStack).add(id)
    for (const opt of q.options || []) {
      if (!opt.next) continue
      let flags = state.flags
      if (opt.setsFlags?.length) flags = [...new Set([...flags, ...opt.setsFlags])]
      if (opt.clearsFlags?.length) flags = flags.filter(f => !opt.clearsFlags.includes(f))
      const next = {
        answers: { ...state.answers, [id]: opt.value },
        output: opt.setsOutput ? { ...state.output, ...opt.setsOutput } : state.output,
        flags,
        questions: [...state.questions, id]
      }
      if (opt.next === 'complete') paths.push(next)
      else walk(opt.next, next, stack)
    }
  }

  if (startId) walk(startId, { answers: {}, output: {}, flags: [], questions: [] }, new Set())

  for (const q of questions) if (!reached.has(q.id)) problems.unreachable.push(q.id)
  problems.cycles = [...new Set(problems.cycles)]

  return { paths, problems }
}
