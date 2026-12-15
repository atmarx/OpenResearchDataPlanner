<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import {
  RefreshCw,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Calendar,
  FileText,
  Settings,
  Save,
  GitBranch
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'reproducibility-checkpoint'

// Reproducibility checklist items
const checklistItems = [
  {
    id: 'model-version',
    question: 'Did you save the exact model version?',
    helpText: 'Exact, dated model ID string, not an alias or the product name',
    example: 'The full provider/model/version string, e.g., "<model-name>-<release-date>" — not just "Claude" or "ChatGPT"',
    icon: Settings,
    critical: true
  },
  {
    id: 'date',
    question: 'Did you record the date of use?',
    helpText: 'Chat apps and model aliases change without a version change',
    example: '2026-02-15 — models may behave differently next month',
    icon: Calendar,
    critical: true
  },
  {
    id: 'prompts',
    question: 'Did you save your prompts verbatim?',
    helpText: 'Full prompt text, not paraphrased',
    example: 'Including system prompts if applicable',
    icon: FileText,
    critical: true
  },
  {
    id: 'raw-outputs',
    question: 'Did you save the raw outputs before modification?',
    helpText: 'Complete AI response, not just what you kept',
    example: 'Shows what AI contributed vs. what you wrote',
    icon: Save,
    critical: true
  },
  {
    id: 'regenerate',
    question: 'Can you regenerate similar (not identical) outputs if challenged?',
    helpText: 'Same prompt should produce outputs in the same ballpark. Even at temperature 0 with a fixed seed, batched servers aren\'t guaranteed to give identical outputs',
    example: 'If wildly different, document why',
    icon: RefreshCw,
    critical: false
  },
  {
    id: 'defend',
    question: 'Can you explain and defend the result without the AI?',
    helpText: 'If you can\'t, it isn\'t ready to submit',
    example: 'A reviewer asks why. Your answer is your understanding, not a re-run.',
    icon: AlertTriangle,
    critical: true
  },
  {
    id: 'local-weights',
    question: 'Running an open-weight model yourself? Did you record exactly what you ran?',
    helpText: 'Weights repository and revision hash, quantization and file format, runtime and its version, seed',
    example: '<org>/<repo> @ <commit hash>, Q4_K_M GGUF, llama.cpp build <number>, seed=42',
    icon: Settings,
    critical: false
  },
  {
    id: 'fallback',
    question: 'What\'s your fallback if the model no longer exists?',
    helpText: 'Saved outputs are your primary record',
    example: 'Consider: Would a different model suffice for verification?',
    icon: AlertTriangle,
    critical: false
  }
]

// Pipeline-specific items
const pipelineItems = [
  {
    id: 'version-prompts',
    question: 'Are prompts version-controlled like code?',
    helpText: 'Git or similar version control',
    icon: GitBranch
  },
  {
    id: 'log-responses',
    question: 'Do you log model responses with timestamps?',
    helpText: 'For audit trail and debugging',
    icon: FileText
  },
  {
    id: 'regression-tests',
    question: 'Have you implemented regression tests for prompt changes?',
    helpText: 'Detect when prompt changes affect output quality',
    icon: CheckCircle
  },
  {
    id: 'quality-monitoring',
    question: 'Do you monitor for output quality drift over time?',
    helpText: 'Models update; quality may change',
    icon: AlertTriangle
  }
]

// State
const checkedItems = ref(new Set())
const isPipeline = ref(false)
const pipelineCheckedItems = ref(new Set())

const criticalItems = computed(() => checklistItems.filter(i => i.critical))
const optionalItems = computed(() => checklistItems.filter(i => !i.critical))

const criticalComplete = computed(() => {
  return criticalItems.value.every(item => checkedItems.value.has(item.id))
})

// full = every item checked; partial = all critical, or at least half of them;
// otherwise insufficient. Note isComplete below counts ANY checked items
// against the number of critical ones, not the critical items themselves.
const readinessLevel = computed(() => {
  const criticalCount = criticalItems.value.filter(i => checkedItems.value.has(i.id)).length
  const totalCritical = criticalItems.value.length

  if (criticalCount === totalCritical) {
    const optionalCount = optionalItems.value.filter(i => checkedItems.value.has(i.id)).length
    if (optionalCount === optionalItems.value.length) {
      return 'full'
    }
    return 'partial'
  }
  if (criticalCount >= totalCritical / 2) {
    return 'partial'
  }
  return 'insufficient'
})

const isComplete = computed(() => checkedItems.value.size >= criticalItems.value.length)

const readinessInfo = {
  full: {
    label: 'Fully Reproducible',
    description: 'You have comprehensive documentation. Results can be verified and reproduced.',
    color: 'green',
    icon: CheckCircle
  },
  partial: {
    label: 'Partially Reproducible',
    description: 'Some gaps in documentation. Consider addressing the unchecked items.',
    color: 'yellow',
    icon: AlertTriangle
  },
  insufficient: {
    label: 'Insufficient Documentation',
    description: 'Critical documentation is missing. Results may not be reproducible.',
    color: 'red',
    icon: XCircle
  }
}

const currentReadinessInfo = computed(() => readinessInfo[readinessLevel.value])

function toggleItem(itemId) {
  if (checkedItems.value.has(itemId)) {
    checkedItems.value.delete(itemId)
  } else {
    checkedItems.value.add(itemId)
  }
  checkedItems.value = new Set(checkedItems.value)

  if (isComplete.value) {
    aiStore.completeApplet(APPLET_ID, {
      readiness: readinessLevel.value,
      checkedItems: Array.from(checkedItems.value),
      isPipeline: isPipeline.value,
      pipelineItems: isPipeline.value ? Array.from(pipelineCheckedItems.value) : []
    })
  }
}

function togglePipelineItem(itemId) {
  if (pipelineCheckedItems.value.has(itemId)) {
    pipelineCheckedItems.value.delete(itemId)
  } else {
    pipelineCheckedItems.value.add(itemId)
  }
  pipelineCheckedItems.value = new Set(pipelineCheckedItems.value)
}

function isItemChecked(itemId) {
  return checkedItems.value.has(itemId)
}

function isPipelineItemChecked(itemId) {
  return pipelineCheckedItems.value.has(itemId)
}

function getReadinessClasses(color) {
  const colors = {
    green: 'bg-green-50 border-green-200 text-green-700 dark:bg-green-900/30 dark:border-green-700 dark:text-green-400',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-900/30 dark:border-yellow-700 dark:text-yellow-400',
    red: 'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/30 dark:border-red-700 dark:text-red-400'
  }
  return colors[color] || colors.yellow
}

function getNextApplet() {
  return 'model-selection-guide'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Reproducibility Checkpoint"
    core-question="Can you reproduce this AI-assisted analysis in six months?"
    :icon="RefreshCw"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- The Problem -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <h3 class="font-semibold mb-2 text-text">
        The Reproducibility Problem
      </h3>
      <p class="text-sm mb-3 text-text-secondary">
        Unlike traditional software, LLMs:
      </p>
      <ul class="text-sm space-y-1 text-text-secondary">
        <li>• Produce different outputs from the same prompt</li>
        <li>• Change silently in chat apps and behind model aliases (pin a dated snapshot ID when you use an API)</li>
        <li>• May be deprecated or replaced entirely</li>
        <li>• Retire pinned versions on the provider's schedule, not yours</li>
      </ul>
      <p class="text-sm mt-3 font-medium text-text-secondary">
        <a
          href="https://platform.claude.com/docs/en/about-claude/model-deprecations"
          target="_blank"
          rel="noopener noreferrer"
          class="underline hover:no-underline"
        >Claude 3.5 Sonnet was retired in October 2025.</a> If you used a model like that and reviewers
        ask questions a year later, you can't re-run it. Your saved outputs are the record.
      </p>
    </div>

    <!-- Readiness Indicator -->
    <div
      v-if="checkedItems.size > 0"
      class="p-4 rounded-lg border-2 mb-6"
      :class="getReadinessClasses(currentReadinessInfo.color)"
    >
      <div class="flex items-center gap-3">
        <component :is="currentReadinessInfo.icon" class="w-6 h-6 flex-shrink-0" />
        <div>
          <h3 class="font-semibold text-text">
            {{ currentReadinessInfo.label }}
          </h3>
          <p class="text-sm">{{ currentReadinessInfo.description }}</p>
        </div>
      </div>
    </div>

    <!-- Critical Items -->
    <div class="mb-6">
      <h3 class="font-semibold mb-3 text-text">
        Critical Documentation
      </h3>
      <div class="space-y-3">
        <div
          v-for="item in criticalItems"
          :key="item.id"
          @click="toggleItem(item.id)"
          class="p-4 rounded-lg border cursor-pointer transition-all"
          :class="[
            isItemChecked(item.id)
              ? 'bg-green-50 border-green-300 dark:bg-green-900/20 dark:border-green-700'
              : 'bg-surface border-border hover:border-border-strong'
          ]"
        >
          <div class="flex items-start gap-3">
            <div
              class="w-5 h-5 rounded border-2 flex-shrink-0 mt-0.5 flex items-center justify-center"
              :class="isItemChecked(item.id)
                ? 'bg-green-500 border-green-500'
                : 'border-border-strong'"
            >
              <CheckCircle v-if="isItemChecked(item.id)" class="w-3 h-3 text-white" />
            </div>
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <component
                  :is="item.icon"
                  class="w-4 h-4 text-text-muted"
                />
                <h4 class="font-medium text-text">
                  {{ item.question }}
                </h4>
                <span
                  class="px-2 py-0.5 text-xs rounded-full bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300"
                >
                  Required
                </span>
              </div>
              <p class="text-sm mt-1 text-text-secondary">
                {{ item.helpText }}
              </p>
              <p class="text-sm mt-1 italic text-text-muted">
                {{ item.example }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Optional Items -->
    <div class="mb-6">
      <h3 class="font-semibold mb-3 text-text">
        Additional Considerations
      </h3>
      <div class="space-y-3">
        <div
          v-for="item in optionalItems"
          :key="item.id"
          @click="toggleItem(item.id)"
          class="p-4 rounded-lg border cursor-pointer transition-all"
          :class="[
            isItemChecked(item.id)
              ? 'bg-surface-alt border-primary'
              : 'bg-surface border-border hover:border-border-strong'
          ]"
        >
          <div class="flex items-start gap-3">
            <div
              class="w-5 h-5 rounded border-2 flex-shrink-0 mt-0.5 flex items-center justify-center"
              :class="isItemChecked(item.id)
                ? 'bg-primary border-primary'
                : 'border-border-strong'"
            >
              <CheckCircle v-if="isItemChecked(item.id)" class="w-3 h-3 text-white" />
            </div>
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <component
                  :is="item.icon"
                  class="w-4 h-4 text-text-muted"
                />
                <h4 class="font-medium text-text">
                  {{ item.question }}
                </h4>
              </div>
              <p class="text-sm mt-1 text-text-secondary">
                {{ item.helpText }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Pipeline Section -->
    <div class="p-4 rounded-lg border bg-surface border-border">
      <label class="flex items-center gap-3 cursor-pointer">
        <input
          type="checkbox"
          v-model="isPipeline"
          class="w-4 h-4 rounded"
        />
        <span class="font-medium text-text">
          Using AI in a production/pipeline system?
        </span>
      </label>

      <div v-if="isPipeline" class="mt-4 space-y-3">
        <p class="text-sm mb-3 text-text-secondary">
          Additional considerations for automated systems:
        </p>
        <div
          v-for="item in pipelineItems"
          :key="item.id"
          @click="togglePipelineItem(item.id)"
          class="p-3 rounded-lg border cursor-pointer transition-all flex items-start gap-3"
          :class="[
            isPipelineItemChecked(item.id)
              ? 'bg-purple-50 border-purple-300 dark:bg-purple-900/20 dark:border-purple-700'
              : 'bg-surface-alt border-border hover:border-border-strong'
          ]"
        >
          <div
            class="w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center"
            :class="isPipelineItemChecked(item.id)
              ? 'bg-purple-500 border-purple-500'
              : 'border-border-strong'"
          >
            <CheckCircle v-if="isPipelineItemChecked(item.id)" class="w-3 h-3 text-white" />
          </div>
          <div>
            <h4 class="font-medium text-sm text-text">
              {{ item.question }}
            </h4>
            <p class="text-xs mt-0.5 text-text-secondary">
              {{ item.helpText }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </AppletFrame>
</template>
