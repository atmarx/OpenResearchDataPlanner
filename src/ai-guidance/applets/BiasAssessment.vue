<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import {
  Scale,
  CheckCircle,
  AlertTriangle,
  Info,
  Users,
  Code,
  FileText,
  Image,
  TrendingUp,
  ChevronDown,
  ChevronRight
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'bias-assessment'

// Get task type from previous applets
const taskOutput = computed(() => aiStore.getAppletOutput('task-fit'))

// Use case relevance
const useCaseRelevance = [
  { useCase: 'Text about/affecting people', relevance: 'high', icon: Users },
  { useCase: 'Image generation with people', relevance: 'high', icon: Image },
  { useCase: 'Classification of people', relevance: 'very-high', icon: Users },
  { useCase: 'Decision support about people', relevance: 'very-high', icon: TrendingUp },
  { useCase: 'Code generation (general)', relevance: 'low-medium', icon: Code },
  { useCase: 'Scientific data analysis', relevance: 'domain-dependent', icon: FileText },
  { useCase: 'Physical sciences (no human element)', relevance: 'lower', icon: FileText },
  { useCase: 'Pure math/logic tasks', relevance: 'lower', icon: FileText }
]

// Where bias enters.  Stages adapted from Suresh & Guttag, "A Framework for
// Understanding Sources of Harm throughout the Machine Learning Life Cycle"
// (EAAMO 2021); automation bias is from the human-factors literature.
const biasStages = [
  {
    stage: 'Training data',
    source: 'Historical patterns in data',
    example: 'Models reflecting societal biases'
  },
  {
    stage: 'Measurement & labels',
    source: 'A stand-in variable measures something other than what you mean',
    example: 'Using health-care cost as a proxy for health need (Obermeyer et al., 2019)'
  },
  {
    stage: 'Model design',
    source: 'Optimization objectives',
    example: 'What the model learned to prioritize'
  },
  {
    stage: 'Deployment context',
    source: 'Who uses it and how',
    example: 'Different accuracy across demographics'
  },
  {
    stage: 'User interaction',
    source: 'How you prompt and interpret',
    example: 'Confirmation of existing assumptions'
  },
  {
    stage: 'Automation bias',
    source: 'Trusting the system over your own judgment',
    example: 'Accepting a confident AI answer you would have questioned from a person'
  }
]

// Bias risk by use case
const biasRisks = [
  { useCase: 'Text generation', risk: 'medium-high', concerns: 'Gender, cultural, political bias in framing' },
  { useCase: 'Code generation', risk: 'medium', concerns: 'Perpetuating coding style biases; security patterns' },
  { useCase: 'Analysis/summarization', risk: 'medium', concerns: 'Emphasis, framing, what\'s included/excluded, claims the source never made. Read the source.' },
  { useCase: 'Image generation', risk: 'high', concerns: 'Demographics, stereotypes, representation' },
  { useCase: 'Recommendation', risk: 'high', concerns: 'Filter bubbles, popularity bias' },
  { useCase: 'Classification (people)', risk: 'very-high', concerns: 'Demographic disparities in accuracy' },
  { useCase: 'Decision support', risk: 'context-dependent', concerns: 'Amplifies historical decision patterns' }
]

// Discipline-specific concerns
const disciplineConcerns = [
  { track: 'Human subjects / social sciences', concerns: 'Demographic representation, cultural assumptions, stereotype reinforcement' },
  { track: 'Physical sciences / engineering', concerns: 'Training data coverage of physical phenomena, domain shift' },
  { track: 'Quantitative / financial', concerns: 'Market data biases, survivorship bias, look-ahead bias' },
  { track: 'Creative / humanities', concerns: 'Cultural representation, Western-centric training, appropriation' }
]

// Mitigation strategies
const mitigationStrategies = [
  'Test with diverse inputs across relevant dimensions',
  'Disaggregate results by relevant demographics (when applicable)',
  'Have diverse reviewers check outputs',
  'Document known limitations',
  'Don\'t deploy for high-stakes decisions on people without audit',
  'Report bias issues you discover',
  'Once you publish it, AI bias is your bias. Review output as the person accountable for it.'
]

// State
const selectedRelevance = ref(null)
const checkedStrategies = ref(new Set())
const showBiasStages = ref(false)

const isComplete = computed(() => selectedRelevance.value !== null)

const relevanceInfo = {
  'high': { label: 'High Relevance', color: 'red', description: 'Proceed with full bias assessment' },
  'very-high': { label: 'Very High Relevance', color: 'red', description: 'Proceed with full bias assessment' },
  'medium': { label: 'Medium Relevance', color: 'yellow', description: 'Consider bias implications for your specific use' },
  'low-medium': { label: 'Low-Medium Relevance', color: 'blue', description: 'Check for style/pattern biases' },
  'domain-dependent': { label: 'Domain Dependent', color: 'yellow', description: 'Check training data representativeness' },
  'lower': { label: 'Lower Relevance', color: 'green', description: 'Demographic bias may not be primary concern' }
}

// Snapshots `strategies` at selection time only; strategies ticked afterwards
// aren't written back to the store.
function selectRelevance(relevance) {
  selectedRelevance.value = relevance

  aiStore.completeApplet(APPLET_ID, {
    relevance,
    strategies: Array.from(checkedStrategies.value)
  })
}

function toggleStrategy(strategy) {
  if (checkedStrategies.value.has(strategy)) {
    checkedStrategies.value.delete(strategy)
  } else {
    checkedStrategies.value.add(strategy)
  }
  checkedStrategies.value = new Set(checkedStrategies.value)
}

function isStrategyChecked(strategy) {
  return checkedStrategies.value.has(strategy)
}

function getRelevanceClasses(relevance, selected) {
  const info = relevanceInfo[relevance] || relevanceInfo['medium']
  const colors = {
    red: selected
      ? 'bg-red-50 border-red-400 dark:bg-red-900/30 dark:border-red-500'
      : 'border-red-200 hover:border-red-300 dark:border-red-800 dark:hover:border-red-700',
    yellow: selected
      ? 'bg-yellow-50 border-yellow-400 dark:bg-yellow-900/30 dark:border-yellow-500'
      : 'border-yellow-200 hover:border-yellow-300 dark:border-yellow-800 dark:hover:border-yellow-700',
    blue: selected
      ? 'bg-surface-alt border-primary'
      : 'border-border hover:border-primary',
    green: selected
      ? 'bg-green-50 border-green-400 dark:bg-green-900/30 dark:border-green-500'
      : 'border-green-200 hover:border-green-300 dark:border-green-800 dark:hover:border-green-700'
  }
  return colors[info.color] || colors.yellow
}

function getRiskBadgeClass(risk) {
  const classes = {
    'very-high': 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300',
    'high': 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300',
    'medium-high': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300',
    'medium': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300',
    'context-dependent': 'bg-surface-alt text-primary'
  }
  return classes[risk] || classes.medium
}

function getNextApplet() {
  return null // Last applet
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Bias Assessment"
    core-question="Could AI bias affect my results?"
    :icon="Scale"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- Intro -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <p class="text-sm text-text-secondary">
        Every AI system carries bias: from its training data, from how it was built and measured, and from the people and institutions using it. This is not a bug to be fixed later — it is fundamental.
        Different use cases have different bias relevance. Select yours below to see tailored guidance.
        Framework: NIST SP 1270, "Towards a Standard for Identifying and Managing Bias in Artificial Intelligence" (2022), which treats bias as systemic and human as well as statistical.
        The "where bias enters" stages follow Suresh &amp; Guttag (EAAMO 2021).
      </p>
    </div>

    <!-- Applicability Check -->
    <div class="mb-6">
      <h3 class="font-semibold mb-3 text-text">
        Is Bias Assessment Relevant to Your Use Case?
      </h3>
      <div class="space-y-2">
        <button
          v-for="item in useCaseRelevance"
          :key="item.useCase"
          @click="selectRelevance(item.relevance)"
          class="w-full p-3 rounded-lg border-2 text-left transition-all flex items-center gap-3 bg-surface"
          :class="getRelevanceClasses(item.relevance, selectedRelevance === item.relevance)"
        >
          <component
            :is="item.icon"
            class="w-5 h-5 flex-shrink-0 text-text-muted"
          />
          <div class="flex-1">
            <span class="font-medium text-sm text-text">
              {{ item.useCase }}
            </span>
          </div>
          <span
            class="px-2 py-0.5 text-xs rounded-full"
            :class="getRiskBadgeClass(item.relevance)"
          >
            {{ relevanceInfo[item.relevance]?.label || item.relevance }}
          </span>
        </button>
      </div>
    </div>

    <!-- Relevance Result -->
    <div
      v-if="selectedRelevance"
      class="mb-6 p-4 rounded-lg border-2"
      :class="getRelevanceClasses(selectedRelevance, true)"
    >
      <div class="flex items-center gap-3">
        <component
          :is="relevanceInfo[selectedRelevance]?.color === 'green' ? Info : AlertTriangle"
          class="w-6 h-6 flex-shrink-0"
        />
        <div>
          <h4 class="font-semibold text-text">
            {{ relevanceInfo[selectedRelevance]?.label }}
          </h4>
          <p class="text-sm">{{ relevanceInfo[selectedRelevance]?.description }}</p>
        </div>
      </div>
    </div>

    <!-- Where Bias Enters (Collapsible) -->
    <div
      v-if="selectedRelevance && ['high', 'very-high', 'medium', 'medium-high'].includes(selectedRelevance)"
      class="mb-6"
    >
      <button
        @click="showBiasStages = !showBiasStages"
        class="flex items-center gap-2 w-full text-left mb-3"
      >
        <component
          :is="showBiasStages ? ChevronDown : ChevronRight"
          class="w-5 h-5 text-text-muted"
        />
        <h3 class="font-semibold text-text">
          Where Bias Enters
        </h3>
      </button>

      <div v-if="showBiasStages" class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-border">
              <th class="text-left p-2 border-b text-text-secondary">Stage</th>
              <th class="text-left p-2 border-b text-text-secondary">Bias Source</th>
              <th class="text-left p-2 border-b text-text-secondary">Example</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in biasStages"
              :key="item.stage"
              class="border-border"
            >
              <td class="p-2 border-b font-medium text-text">{{ item.stage }}</td>
              <td class="p-2 border-b text-text-secondary">{{ item.source }}</td>
              <td class="p-2 border-b text-text-secondary">{{ item.example }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Bias Risk by Use Case -->
    <div
      v-if="selectedRelevance && ['high', 'very-high', 'medium', 'medium-high'].includes(selectedRelevance)"
      class="mb-6"
    >
      <h3 class="font-semibold mb-3 text-text">
        Bias Risk by Use Case
      </h3>
      <div class="space-y-2">
        <div
          v-for="item in biasRisks"
          :key="item.useCase"
          class="p-3 rounded-lg border bg-surface border-border"
        >
          <div class="flex items-center justify-between mb-1">
            <span class="font-medium text-sm text-text">
              {{ item.useCase }}
            </span>
            <span
              class="px-2 py-0.5 text-xs rounded-full"
              :class="getRiskBadgeClass(item.risk)"
            >
              {{ item.risk }}
            </span>
          </div>
          <p class="text-sm text-text-secondary">
            {{ item.concerns }}
          </p>
        </div>
      </div>
    </div>

    <!-- Mitigation Strategies -->
    <div
      v-if="selectedRelevance"
      class="p-4 rounded-lg border bg-surface border-border"
    >
      <h3 class="font-semibold mb-3 text-text">
        Bias Mitigation Strategies
      </h3>
      <p class="text-xs mb-3 text-text-muted">
        In healthcare, disaggregate performance by demographic group and audit for disparate impact —
        see Obermeyer et al., Science 2019 (DOI 10.1126/science.aax2342) and NIST SP 1270 (2022).
        Document results in a model card (Mitchell et al., 2019).
      </p>
      <div class="space-y-2">
        <div
          v-for="strategy in mitigationStrategies"
          :key="strategy"
          @click="toggleStrategy(strategy)"
          class="flex items-start gap-3 p-2 rounded cursor-pointer transition-colors hover:bg-surface-alt"
        >
          <div
            class="w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center"
            :class="isStrategyChecked(strategy)
              ? 'bg-green-500 border-green-500'
              : 'border-border-strong'"
          >
            <CheckCircle v-if="isStrategyChecked(strategy)" class="w-3 h-3 text-white" />
          </div>
          <span class="text-sm text-text-secondary">
            {{ strategy }}
          </span>
        </div>
      </div>
    </div>

    <!-- Physical Sciences Note -->
    <div
      v-if="selectedRelevance === 'lower'"
      class="mt-6 p-4 rounded-lg border bg-surface-alt border-border"
    >
      <div class="flex items-start gap-3">
        <Info class="w-5 h-5 flex-shrink-0 mt-0.5 text-primary" />
        <div>
          <h4 class="font-medium text-primary">
            For Non-Human Element Tasks
          </h4>
          <p class="text-sm mt-1 text-primary">
            If your use case has no human element (e.g., analyzing crystal structures, physics simulations),
            the demographic bias framing may not apply. However, consider: Is your training/prompt data
            representative of the phenomena you're studying?
          </p>
        </div>
      </div>
    </div>

    <!-- Completion Message -->
    <div
      v-if="isComplete"
      class="mt-6 p-4 rounded-lg border bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-800"
    >
      <p class="font-medium text-green-800 dark:text-green-300">
        ✅ You've reached the end of this path
      </p>
      <p class="text-sm mt-1 text-green-700 dark:text-green-400">
        Bias Assessment is the last guide in the sequence.  Return to AI Guidance to review your
        results or pick another guide.
      </p>
    </div>
  </AppletFrame>
</template>
