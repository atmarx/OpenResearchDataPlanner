<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import DecisionFlow from '../components/DecisionFlow.vue'
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
  BookOpen
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'verification-gate'

// Get task type from previous applet for context
const taskOutput = computed(() => aiStore.getAppletOutput('task-fit'))

const questions = [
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

const result = ref(null)
const isComplete = computed(() => result.value !== null)

const outcomes = {
  pass: {
    label: 'Verification Ready',
    description: 'You can check this. Now do it: read every line, open every cited source and confirm it exists and says what\'s claimed, rewrite it in your own words, and submit only what you\'d stand behind.',
    color: 'green',
    icon: CheckCircle
  },
  conditional: {
    label: 'Proceed with Caution',
    description: 'You have gaps. Close them or cut what they touch. Nothing you couldn\'t check goes out.',
    color: 'yellow',
    icon: AlertTriangle
  },
  blocked: {
    label: 'Cannot Proceed Responsibly',
    description: 'You can\'t check this output, so you can\'t submit it. You\'d be putting your name on something you don\'t know is true.',
    color: 'red',
    icon: XCircle
  },
  exploration_only: {
    label: 'Exploration Only',
    description: 'Fine for private exploration. Nothing from this leaves your notes until you\'ve read it, checked it, and rewritten it yourself.',
    color: 'yellow',
    icon: AlertTriangle
  }
}

// Precedence: blocked > exploration_only > conditional > pass. canVerify is
// last-write-wins across answers — "no expertise" sets it false, but the
// expert-review branch continues to `plan`, which sets it back to true, so
// arranging review rescues the user from `blocked`.
function handleComplete({ output, flags }) {
  let outcome = 'pass'

  if (output.blocked || output.canVerify === false) {
    outcome = 'blocked'
  } else if (output.explorationOnly) {
    outcome = 'exploration_only'
  } else if (flags.includes('partial-expertise') || flags.includes('source-gaps') || flags.includes('time-pressure')) {
    outcome = 'conditional'
  }

  result.value = {
    outcome,
    ...outcomes[outcome],
    flags,
    output
  }

  aiStore.completeApplet(APPLET_ID, {
    outcome,
    canVerify: output.canVerify !== false,
    flags,
    ...output
  })
}

function getLevelColorClasses(color) {
  const colors = {
    green: 'bg-green-50 border-green-200 text-green-700 dark:bg-green-900/30 dark:border-green-700 dark:text-green-400',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-900/30 dark:border-yellow-700 dark:text-yellow-400',
    orange: 'bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-900/30 dark:border-orange-700 dark:text-orange-400',
    red: 'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/30 dark:border-red-700 dark:text-red-400'
  }
  return colors[color] || colors.yellow
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Verification Gate"
    core-question="Can you actually verify the output?"
    :icon="ShieldCheck"
    :is-complete="isComplete"
  >
    <!-- House rule (ours, not a quotation) -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <p class="text-xs font-semibold uppercase tracking-wide text-text-muted">
        The rule
      </p>
      <p class="font-semibold text-lg text-text-secondary">
        If you can't verify it, you can't use it.
      </p>
      <p class="text-sm mt-2 text-text-muted">
        This is a hard gate, not a soft recommendation. AI tools produce confident output
        regardless of accuracy.
      </p>
    </div>

    <!-- Task context if available -->
    <div
      v-if="taskOutput"
      class="p-3 rounded-lg border mb-6 bg-surface-alt border-border"
    >
      <p class="text-sm text-text-secondary">
        <span class="font-medium">Your task:</span> {{ taskOutput.taskType?.replace(/-/g, ' ') || 'Not specified' }}
      </p>
      <p class="text-sm mt-1 text-text-secondary">
        <span class="font-medium">Required verification:</span> {{ taskOutput.verification || 'Standard review' }}
      </p>
    </div>

    <DecisionFlow :questions="questions" @complete="handleComplete">
      <template #complete="{ output, flags }">
        <div class="p-6 rounded-lg border-2" :class="getLevelColorClasses(result.color)">
          <div class="flex items-start gap-4">
            <component :is="result.icon" class="w-8 h-8 flex-shrink-0" />
            <div class="flex-1">
              <h3 class="text-xl font-bold mb-2 text-text">
                {{ result.label }}
              </h3>
              <p class="mb-4">{{ result.description }}</p>

              <div v-if="flags.length > 0" class="flex flex-wrap gap-2 mb-4">
                <span
                  v-for="flag in flags"
                  :key="flag"
                  class="px-2 py-1 text-xs rounded-full font-medium uppercase bg-surface-alt text-text-secondary"
                >
                  {{ flag.replace(/-/g, ' ') }}
                </span>
              </div>

              <!-- Specific guidance based on outcome -->
              <div
                v-if="result.outcome === 'blocked'"
                class="p-3 rounded-lg bg-surface"
              >
                <p class="text-sm font-medium mb-2">What now?</p>
                <ul class="text-sm space-y-1">
                  <li>• Find a domain expert to review outputs</li>
                  <li>• Use AI only for tasks you CAN verify</li>
                  <li>• Consider traditional (non-AI) approaches</li>
                </ul>
              </div>

              <div
                v-if="result.outcome === 'conditional'"
                class="p-3 rounded-lg bg-surface"
              >
                <p class="text-sm font-medium mb-2">Proceed carefully:</p>
                <ul class="text-sm space-y-1">
                  <li v-if="flags.includes('partial-expertise')">• Get expert review for areas outside your expertise</li>
                  <li v-if="flags.includes('source-gaps')">• Cut anything you couldn't verify. A caveat isn't verification.</li>
                  <li v-if="flags.includes('time-pressure')">• Cut scope, not verification. Anything you didn't check doesn't go out.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        <!-- Phase 1 Complete Message -->
        <div class="mt-6 p-4 rounded-lg border bg-surface-alt border-primary">
          <p class="font-medium text-primary">
            ✅ Core flow complete
          </p>
          <p class="text-sm mt-1 text-primary">
            You've completed the Phase 1 core flow. Consider exploring Phase 2 applets for
            additional guidance on documentation, pitfalls, and disclosure.
          </p>
        </div>
      </template>
    </DecisionFlow>
  </AppletFrame>
</template>
