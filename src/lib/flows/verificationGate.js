/**
 * Verification Gate applet decision flow (/ai → Verification Gate).
 *
 * Pure data (no Vue deps) so tests can walk every path the way DecisionFlow.vue
 * does — see tests/decisionFlows.test.js.  resolveVerificationOutcome picks
 * the VERIFICATION_OUTCOMES key.  Icons are attached in VerificationGate.vue.
 */

export const VERIFICATION_QUESTIONS = [
  {
    id: 'expertise',
    question: 'Do you have the domain expertise to evaluate AI output for this task?',
    helpText: 'Can you recognize when the AI is wrong, not just when it sounds wrong?',
    learnMore: {
      title: 'Why expertise matters',
      content: `AI produces confident output regardless of accuracy. It doesn't know when it's wrong.

The danger is "plausible nonsense" — output that sounds reasonable but is subtly incorrect. Only domain experts can reliably catch these errors.

If you're using AI to help with something outside your expertise, you cannot effectively verify the output.`
    },
    options: [
      {
        value: 'yes',
        label: 'Yes — I can evaluate this output',
        description: 'I have the expertise to recognize errors in this domain',
        setsOutput: { expertiseLevel: 'full' },
        next: 'sources'
      },
      {
        value: 'partial',
        label: 'Partially — I can verify some aspects',
        description: 'I know enough to catch some errors but not all',
        setsOutput: { expertiseLevel: 'partial' },
        setsFlags: ['partial-expertise'],
        next: 'sources'
      },
      {
        value: 'no',
        label: 'No — this is outside my expertise',
        description: 'I cannot reliably judge if the output is correct',
        setsOutput: { expertiseLevel: 'none', canVerify: false },
        setsFlags: ['cannot-verify'],
        next: 'no-expertise'
      }
    ]
  },
  {
    id: 'no-expertise',
    question: 'Without expertise, can you get expert review?',
    helpText: 'An expert can check it, but you still have to understand it well enough to explain and defend it. If you can\'t, don\'t submit it.',
    options: [
      {
        value: 'get-review',
        label: 'Yes — I can get expert review',
        description: 'Colleague, advisor, or consultant can verify',
        setsOutput: { expertReviewPlanned: true },
        setsFlags: ['needs-expert-review'],
        next: 'sources'
      },
      {
        value: 'no-review',
        label: 'No — I cannot get expert review',
        description: 'No access to someone who can verify',
        setsOutput: { expertReviewPlanned: false, canVerify: false, blocked: true },
        setsFlags: ['verification-blocked'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'sources',
    question: 'Can you access authoritative sources to check against?',
    helpText: 'Verification requires something to verify against.',
    options: [
      {
        value: 'yes',
        label: 'Yes — I have access to authoritative sources',
        description: 'Primary sources, databases, documentation, test environments',
        setsOutput: { hasAuthoritativeSources: true },
        next: 'time'
      },
      {
        value: 'some',
        label: 'Partially — for some claims but not all',
        description: 'Can verify some things but gaps exist',
        setsOutput: { hasAuthoritativeSources: 'partial' },
        setsFlags: ['source-gaps'],
        next: 'time'
      },
      {
        value: 'no',
        label: 'No — I cannot verify claims',
        description: 'No reliable way to check AI output',
        setsOutput: { hasAuthoritativeSources: false, canVerify: false },
        setsFlags: ['no-sources'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'time',
    question: 'Do you have time allocated for verification?',
    helpText: 'Verification is not optional. It takes real time.',
    learnMore: {
      title: 'Verification time budget',
      content: `A common mistake is assuming verification is quick. In practice:

• Citations: find each one, open it, and read enough to confirm it says what's claimed. Finding it takes minutes; reading it takes longer.
• Code: read and understand every line. At least as long as writing it yourself.
• Facts: find the primary source.
• Analysis: you may need to redo the calculations.
• Prose: rewrite it in your own words. That's writing time, not proofreading time.

Budget real time. It's often a large share of what you "saved."`
    },
    options: [
      {
        value: 'yes',
        label: 'Yes — I\'ve budgeted time for verification',
        description: 'Verification is part of my timeline',
        setsOutput: { timeAllocated: true },
        next: 'plan'
      },
      {
        value: 'some',
        label: 'Some — but it\'s tight',
        description: 'I\'ll do what I can in the time available',
        setsOutput: { timeAllocated: 'limited' },
        setsFlags: ['time-pressure'],
        next: 'plan'
      },
      {
        value: 'no',
        label: 'No — I don\'t have time to verify',
        description: 'Need the output now, can\'t thoroughly check',
        setsOutput: { timeAllocated: false },
        setsFlags: ['no-verification-time'],
        next: 'time-warning'
      }
    ]
  },
  {
    id: 'time-warning',
    question: 'Using unverified AI output is risky. Proceed anyway?',
    helpText: 'If you cannot verify it, you cannot responsibly use it.',
    options: [
      {
        value: 'reconsider',
        label: 'You\'re right — I\'ll make time to verify',
        description: 'Verification is worth the time',
        setsOutput: { timeAllocated: 'committed', reconsidered: true },
        next: 'plan'
      },
      {
        value: 'exploration-only',
        label: 'Exploration only',
        description: 'None of this goes into anything I share or submit',
        setsOutput: { timeAllocated: false, explorationOnly: true },
        setsFlags: ['exploration-only'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'plan',
    question: 'What\'s your verification plan?',
    helpText: 'Specific steps, not "I\'ll check it later."',
    options: [
      {
        value: 'have-plan',
        label: 'I have a specific verification plan',
        description: 'I know exactly what I\'ll check and how',
        setsOutput: { hasPlan: true, canVerify: true },
        next: 'complete'
      },
      {
        value: 'will-make',
        label: 'I\'ll create a plan before using output',
        description: 'Will define steps before proceeding',
        setsOutput: { hasPlan: 'pending', canVerify: true },
        next: 'complete'
      }
    ]
  }
]

export const VERIFICATION_OUTCOMES = {
  pass: {
    label: 'Verification Ready',
    description: 'You can check this. Now do it: read every line, open every cited source and confirm it exists and says what\'s claimed, rewrite it in your own words, and submit only what you\'d stand behind.',
    color: 'green',
  },
  conditional: {
    label: 'Proceed with Caution',
    description: 'You have gaps. Close them or cut what they touch. Nothing you couldn\'t check goes out.',
    color: 'yellow',
  },
  blocked: {
    label: 'Cannot Proceed Responsibly',
    description: 'You can\'t check this output, so you can\'t submit it. You\'d be putting your name on something you don\'t know is true.',
    color: 'red',
  },
  exploration_only: {
    label: 'Exploration Only',
    description: 'Fine for private exploration. Nothing from this leaves your notes until you\'ve read it, checked it, and rewritten it yourself.',
    color: 'yellow',
  }
}

// Precedence: blocked > exploration_only > conditional > pass. canVerify is
// last-write-wins across answers — "no expertise" sets it false, but the
// expert-review branch continues to `plan`, which sets it back to true, so
// arranging review rescues the user from `blocked`.
export function resolveVerificationOutcome(output, flags) {
  if (output.blocked || output.canVerify === false) return 'blocked'
  if (output.explorationOnly) return 'exploration_only'
  if (flags.includes('partial-expertise') || flags.includes('source-gaps') || flags.includes('time-pressure')) {
    return 'conditional'
  }
  return 'pass'
}
