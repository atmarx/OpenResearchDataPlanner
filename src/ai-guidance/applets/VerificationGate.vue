<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import DecisionFlow from '../components/DecisionFlow.vue'
import {
  VERIFICATION_QUESTIONS,
  VERIFICATION_OUTCOMES,
  resolveVerificationOutcome
} from '@/lib/flows/verificationGate'
import { withIcons } from '@/lib/flows/withIcons'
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

const questions = VERIFICATION_QUESTIONS

const result = ref(null)
const isComplete = computed(() => result.value !== null)

const outcomes = withIcons(VERIFICATION_OUTCOMES, {
  pass: CheckCircle,
  conditional: AlertTriangle,
  blocked: XCircle,
  exploration_only: AlertTriangle
})

function handleComplete({ output, flags }) {
  const outcome = resolveVerificationOutcome(output, flags)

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
