<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import {
  Target,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Info
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'task-fit'

// Task categories with fit assessments. The stored `taskType` is a category id,
// read back by CommonPitfalls (to pick task-specific pitfalls) and shown by
// VerificationGate — keep ids stable.
const taskCategories = [
  {
    id: 'brainstorming',
    name: 'Brainstorming & Ideation',
    fit: 'good',
    notes: 'Use as thought partner, not oracle. Your expertise adds the real value.',
    verification: 'Vet every idea you keep. Once it\'s in your work, it\'s yours to defend.'
  },
  {
    id: 'drafts',
    name: 'First Draft Generation',
    fit: 'good',
    notes: 'Raw material, not finished work. Rewrite it in your own words. Nothing goes out that you haven\'t read, understood, and would defend.',
    verification: 'Read every line, check every claim and citation, then rewrite it as yours'
  },
  {
    id: 'explaining',
    name: 'Explaining Concepts',
    fit: 'good',
    notes: 'Good for learning. Verify against authoritative sources for accuracy.',
    verification: 'Cross-check key claims with trusted sources'
  },
  {
    id: 'code',
    name: 'Code Scaffolding',
    fit: 'moderate',
    notes: 'Requires adversarial testing beyond standard unit tests. AI-generated code often contains subtle bugs at boundaries.',
    verification: 'Read every line. Test edge cases. Deliberately try to break it. Be able to explain every line.'
  },
  {
    id: 'literature',
    name: 'Literature Discovery',
    fit: 'moderate',
    notes: 'Will hallucinate citations: one study found 55% of GPT-3.5 and 18% of GPT-4 references were fabricated (Walters & Wilder, Scientific Reports, 2023). Every reference must be verified independently.',
    verification: 'Find every reference yourself: confirm the DOI resolves to the right authors and year, then read it. Don\'t cite what you haven\'t read.'
  },
  {
    id: 'summarization',
    name: 'Summarization',
    fit: 'moderate',
    notes: 'May conflate sources or miss nuance. Read the original. If the summary goes in your work, rewrite it yourself.',
    verification: 'Read original sources to verify summary accuracy'
  },
  {
    id: 'data-cleaning',
    name: 'Data Cleaning & Formatting',
    fit: 'moderate',
    notes: 'Good for transformations. Verify edge cases and spot-check results.',
    verification: 'Sample checking, boundary testing'
  },
  {
    id: 'analysis',
    name: 'Data Analysis',
    fit: 'caution',
    notes: 'May produce plausible but wrong analysis. Requires domain expertise to validate.',
    verification: 'Independent methodology review. Manual calculation checks.'
  },
  {
    id: 'statistics',
    name: 'Statistical Work',
    fit: 'caution',
    notes: 'AI may apply wrong tests or misinterpret results. Expert validation required.',
    verification: 'Statistical expert review of methodology and interpretation'
  },
  {
    id: 'factual',
    name: 'Factual Research',
    fit: 'poor',
    notes: 'High hallucination risk for specific facts. AI does not have reliable memory.',
    verification: 'Verify ALL facts against primary sources'
  },
  {
    id: 'citations',
    name: 'Citation Generation',
    fit: 'poor',
    notes: 'Will fabricate plausible-looking citations (Walters & Wilder, Scientific Reports, 2023). Do not trust any AI-generated citation.',
    verification: 'Look up every citation, confirm it exists, and read it. Assume each one is fabricated until you\'ve held the source.'
  },
  {
    id: 'legal',
    name: 'Legal/Compliance Text',
    fit: 'poor',
    notes: 'Requires expert review regardless. AI may miss jurisdiction-specific requirements.',
    verification: 'Full legal expert review required'
  },
  {
    id: 'clinical',
    name: 'Clinical Decisions',
    fit: 'regulated',
    notes: 'Not "no," but heavily governed. Talk to your IRB and compliance office. Some uses need an FDA pathway; FDA\'s Clinical Decision Support Software guidance (Jan 2026) explains which.',
    verification: 'Regulatory compliance pathway required'
  }
]

// Selected task
const selectedTask = ref(null)

// Complete state
const isComplete = computed(() => selectedTask.value !== null)

// Fit level info
const fitLevels = {
  good: { label: 'Good Fit', color: 'green', icon: CheckCircle },
  moderate: { label: 'Moderate Fit', color: 'yellow', icon: Info },
  caution: { label: 'Use with Caution', color: 'orange', icon: AlertTriangle },
  poor: { label: 'Poor Fit', color: 'red', icon: XCircle },
  regulated: { label: 'Requires Regulatory Pathway', color: 'purple', icon: AlertTriangle }
}

function selectTask(task) {
  selectedTask.value = task
  aiStore.completeApplet(APPLET_ID, {
    taskType: task.id,
    fit: task.fit,
    verification: task.verification
  })
}

function getFitClasses(fit) {
  const colors = {
    good: 'border-green-200 hover:bg-green-50 dark:border-green-700 dark:hover:bg-green-900/30',
    moderate: 'border-yellow-200 hover:bg-yellow-50 dark:border-yellow-700 dark:hover:bg-yellow-900/30',
    caution: 'border-orange-200 hover:bg-orange-50 dark:border-orange-700 dark:hover:bg-orange-900/30',
    poor: 'border-red-200 hover:bg-red-50 dark:border-red-700 dark:hover:bg-red-900/30',
    regulated: 'border-purple-200 hover:bg-purple-50 dark:border-purple-700 dark:hover:bg-purple-900/30'
  }
  return colors[fit] || colors.moderate
}

function getSelectedClasses(fit) {
  const colors = {
    good: 'bg-green-50 border-green-400 dark:bg-green-900/30 dark:border-green-500',
    moderate: 'bg-yellow-50 border-yellow-400 dark:bg-yellow-900/30 dark:border-yellow-500',
    caution: 'bg-orange-50 border-orange-400 dark:bg-orange-900/30 dark:border-orange-500',
    poor: 'bg-red-50 border-red-400 dark:bg-red-900/30 dark:border-red-500',
    regulated: 'bg-purple-50 border-purple-400 dark:bg-purple-900/30 dark:border-purple-500'
  }
  return colors[fit] || colors.moderate
}

function getNextApplet() {
  return 'verification-gate'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Task Fit"
    core-question="Is AI the right approach for this task?"
    :icon="Target"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <h3 class="font-semibold mb-2 text-text">
        Select Your Task Type
      </h3>
      <p class="text-sm text-text-secondary">
        Different tasks have different AI fit levels. Each comes with specific verification requirements.
        Select the category that best matches what you're trying to do.
      </p>
      <p class="text-sm mt-2 text-text-secondary">
        Whatever the fit, you own what you submit: read it, understand it, rewrite it in your own words.
      </p>
    </div>

    <!-- Task Grid -->
    <div class="grid gap-3">
      <button
        v-for="task in taskCategories"
        :key="task.id"
        @click="selectTask(task)"
        class="p-4 rounded-lg border-2 text-left transition-all bg-surface"
        :class="
          selectedTask?.id === task.id
            ? getSelectedClasses(task.fit)
            : getFitClasses(task.fit)
        "
      >
        <div class="flex items-start gap-3">
          <component
            :is="fitLevels[task.fit].icon"
            class="w-5 h-5 flex-shrink-0 mt-0.5"
            :class="{
              'text-green-500': task.fit === 'good',
              'text-yellow-500': task.fit === 'moderate',
              'text-orange-500': task.fit === 'caution',
              'text-red-500': task.fit === 'poor',
              'text-purple-500': task.fit === 'regulated'
            }"
          />
          <div class="flex-1">
            <div class="flex items-center justify-between">
              <h4 class="font-medium text-text">
                {{ task.name }}
              </h4>
              <span
                class="text-xs px-2 py-0.5 rounded-full"
                :class="{
                  'bg-green-100 text-green-700': task.fit === 'good',
                  'bg-yellow-100 text-yellow-700': task.fit === 'moderate',
                  'bg-orange-100 text-orange-700': task.fit === 'caution',
                  'bg-red-100 text-red-700': task.fit === 'poor',
                  'bg-purple-100 text-purple-700': task.fit === 'regulated'
                }"
              >
                {{ fitLevels[task.fit].label }}
              </span>
            </div>
            <p class="text-sm mt-1 text-text-secondary">
              {{ task.notes }}
            </p>
          </div>
        </div>
      </button>
    </div>

    <!-- Selected Task Details -->
    <div
      v-if="selectedTask"
      class="mt-6 p-4 rounded-lg border bg-surface border-border"
    >
      <h3 class="font-semibold mb-3 text-text">
        Verification Required
      </h3>
      <p class="text-text-secondary">
        {{ selectedTask.verification }}
      </p>

      <div
        v-if="selectedTask.fit === 'poor' || selectedTask.fit === 'caution'"
        class="mt-4 p-3 rounded-lg bg-orange-50 dark:bg-orange-900/20"
      >
        <p class="text-sm font-medium text-orange-800 dark:text-orange-300">
          ⚠️ Consider alternatives
        </p>
        <p class="text-sm mt-1 text-orange-700 dark:text-orange-400">
          For this task type, the time spent on verification may approach or exceed the time saved by using AI.
          In one 2025 study, experienced developers were 19% slower with AI while believing they were faster
          (METR, 2025). Consider whether traditional approaches might be more efficient.
        </p>
      </div>
    </div>
  </AppletFrame>
</template>
