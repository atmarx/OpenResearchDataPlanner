<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import {
  FileText,
  Copy,
  CheckCircle,
  Info,
  Calendar,
  MessageSquare,
  Settings,
  FileOutput,
  Edit,
  ClipboardCheck
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'documentation-guide'

// Get context from previous applets (not yet used by the template — the
// context picker below doesn't pre-select from stakes or task type)
const stakesLevel = computed(() => aiStore.stakesLevel)
const taskOutput = computed(() => aiStore.getAppletOutput('task-fit'))

// Documentation elements
const documentationElements = [
  {
    id: 'tool',
    name: 'Tool Used',
    why: 'Different tools produce different outputs',
    how: 'Full model ID string including version/date (provider, model, release date)',
    example: 'The exact model ID/version and how you accessed it (e.g., institutional API or local deployment)',
    icon: Settings,
    required: true
  },
  {
    id: 'date',
    name: 'Date of Use',
    why: 'Models change over time, even without version changes',
    how: 'Timestamp of interaction',
    example: '2026-02-15 14:30 UTC',
    icon: Calendar,
    required: true
  },
  {
    id: 'prompts',
    name: 'Prompts Used',
    why: 'Same prompt can give different results; enables reproduction',
    how: 'Save full prompt text verbatim',
    example: 'System: You are a helpful assistant... User: Analyze this dataset...',
    icon: MessageSquare,
    required: true
  },
  {
    id: 'parameters',
    name: 'Parameters',
    why: 'Reasoning effort (thinking), temperature and sampling all change outputs',
    how: 'Document all non-default settings, including reasoning effort or thinking budget',
    example: 'reasoning effort=high, temperature=0.3, max_tokens=16000',
    icon: Settings,
    required: false
  },
  {
    id: 'outputs',
    name: 'Outputs Received',
    why: 'For verification and reproducibility',
    how: 'Save full response, not just excerpts',
    example: 'Complete AI response saved to project-logs/2026-02-15-analysis.md',
    icon: FileOutput,
    required: true
  },
  {
    id: 'modifications',
    name: 'Modifications Made',
    why: 'Track human contribution vs AI contribution',
    how: 'Version history or diff showing changes',
    example: 'Git diff between raw AI output and final version',
    icon: Edit,
    required: false
  },
  {
    id: 'verification',
    name: 'Verification Performed',
    why: 'Evidence of due diligence',
    how: 'Checklist or notes documenting verification steps',
    example: 'Opened and read all 12 cited sources; DOIs resolve; hand-checked 3 calculations',
    icon: ClipboardCheck,
    required: false
  }
]

// Documentation levels by context
const contextLevels = [
  {
    id: 'personal',
    name: 'Personal Exploration',
    minimum: 'None required',
    recommended: 'Tool + date for your records',
    requiredElements: []
  },
  {
    id: 'team',
    name: 'Lab / Team Work',
    minimum: 'Tool + prompts',
    recommended: 'Full conversation logs in version control',
    requiredElements: ['tool', 'prompts', 'outputs']
  },
  {
    id: 'grant',
    name: 'Grant Applications',
    minimum: 'Tool + what was AI-assisted. NIH won\'t accept applications substantially developed by AI (NOT-OD-25-132)',
    recommended: 'Detailed prompts and outputs',
    requiredElements: ['tool', 'date', 'prompts', 'outputs', 'verification']
  },
  {
    id: 'publication',
    name: 'Publications',
    minimum: 'Per journal policy, plus the reporting guideline for your study type if it uses or evaluates an LLM (e.g., TRIPOD-LLM, CHART)',
    recommended: 'Full audit trail',
    requiredElements: ['tool', 'date', 'prompts', 'parameters', 'outputs', 'modifications', 'verification']
  },
  {
    id: 'regulatory',
    name: 'Regulatory Submissions',
    minimum: 'Complete audit trail',
    recommended: 'Everything, timestamped',
    requiredElements: ['tool', 'date', 'prompts', 'parameters', 'outputs', 'modifications', 'verification']
  }
]

// State
const selectedContext = ref(null)
const checkedElements = ref(new Set())
const copiedTemplate = ref(false)

const isComplete = computed(() => selectedContext.value !== null)

const selectedContextConfig = computed(() => {
  return contextLevels.find(c => c.id === selectedContext.value)
})

const requiredForContext = computed(() => {
  if (!selectedContextConfig.value) return []
  return selectedContextConfig.value.requiredElements
})

function selectContext(context) {
  selectedContext.value = context.id
  // Pre-check required elements for this context
  checkedElements.value = new Set(context.requiredElements)

  aiStore.completeApplet(APPLET_ID, {
    context: context.id,
    requiredElements: context.requiredElements,
    recommendedLevel: context.recommended
  })
}

function toggleElement(elementId) {
  if (checkedElements.value.has(elementId)) {
    checkedElements.value.delete(elementId)
  } else {
    checkedElements.value.add(elementId)
  }
  checkedElements.value = new Set(checkedElements.value) // belt-and-braces: Vue 3 already tracks Set mutations on a ref
}

function isElementRequired(elementId) {
  return requiredForContext.value.includes(elementId)
}

function isElementChecked(elementId) {
  return checkedElements.value.has(elementId)
}

const documentationTemplate = computed(() => {
  const elements = documentationElements.filter(e => checkedElements.value.has(e.id))
  let template = `# AI Usage Documentation

## Session Details
- **Date:** [YYYY-MM-DD HH:MM UTC]
- **Project/Task:** [Description]

`
  elements.forEach(e => {
    template += `## ${e.name}
[${e.example}]

`
  })

  template += `## Notes
[Any additional context or observations]
`
  return template
})

async function copyTemplate() {
  try {
    await navigator.clipboard.writeText(documentationTemplate.value)
    copiedTemplate.value = true
    setTimeout(() => copiedTemplate.value = false, 2000)
  } catch (err) {
    console.error('Failed to copy:', err)
  }
}

function getNextApplet() {
  return 'reproducibility-checkpoint'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Documentation Guide"
    core-question="What do I need to save/record?"
    :icon="FileText"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- Why Documentation Matters -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <p class="font-medium text-lg mb-2 text-text">
        Our rule: if you can't show how you got a result, you can't stand behind it.
      </p>
      <p class="text-sm text-text-secondary">
        AI-assisted work requires documentation for reproducibility. Documentation shows what
        AI did. It doesn't make AI responsible for the result. You are.
        LLMs are stochastic — even the same prompt can give different outputs.
        For models you build, document them in a model card
        (<a href="https://doi.org/10.1145/3287560.3287596" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline">Mitchell et al., FAT* 2019</a>);
        for datasets, a datasheet
        (<a href="https://doi.org/10.1145/3458723" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline">Gebru et al., CACM 2021</a>).
        For clinical decision support, HTI-1 required "source attributes" disclosure at 45 CFR § 170.315(b)(11);
        <a href="https://www.healthit.gov/hti5" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline">ONC's HTI-5 final rule</a>
        drops that requirement as of December 28, 2026. Document it anyway.
      </p>
    </div>

    <!-- Context Selection -->
    <div class="mb-6">
      <h3 class="font-semibold mb-3 text-text">
        What's the context for this work?
      </h3>
      <div class="grid gap-2">
        <button
          v-for="context in contextLevels"
          :key="context.id"
          @click="selectContext(context)"
          class="p-4 rounded-lg border-2 text-left transition-all bg-surface"
          :class="
            selectedContext === context.id
              ? 'border-primary'
              : 'border-border hover:border-border-strong'
          "
        >
          <div class="flex justify-between items-start">
            <div>
              <h4 class="font-medium text-text">
                {{ context.name }}
              </h4>
              <p class="text-sm mt-1 text-text-secondary">
                <span class="font-medium">Minimum:</span> {{ context.minimum }}
              </p>
            </div>
            <CheckCircle
              v-if="selectedContext === context.id"
              class="w-5 h-5 text-primary flex-shrink-0"
            />
          </div>
        </button>
      </div>
    </div>

    <!-- Documentation Elements Checklist -->
    <div v-if="selectedContext" class="mb-6">
      <h3 class="font-semibold mb-3 text-text">
        Documentation Elements
      </h3>
      <p class="text-sm mb-4 text-text-secondary">
        <span class="font-medium">Recommended for {{ selectedContextConfig.name }}:</span>
        {{ selectedContextConfig.recommended }}
      </p>

      <div class="space-y-3">
        <div
          v-for="element in documentationElements"
          :key="element.id"
          @click="toggleElement(element.id)"
          class="p-4 rounded-lg border cursor-pointer transition-all"
          :class="[
            isElementChecked(element.id)
              ? 'bg-green-50 border-green-300 dark:bg-green-900/20 dark:border-green-700'
              : 'bg-surface border-border hover:border-border-strong'
          ]"
        >
          <div class="flex items-start gap-3">
            <div
              class="w-5 h-5 rounded border-2 flex-shrink-0 mt-0.5 flex items-center justify-center"
              :class="isElementChecked(element.id)
                ? 'bg-green-500 border-green-500'
                : 'border-border-strong'"
            >
              <CheckCircle v-if="isElementChecked(element.id)" class="w-3 h-3 text-white" />
            </div>
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <component
                  :is="element.icon"
                  class="w-4 h-4 text-text-muted"
                />
                <h4 class="font-medium text-text">
                  {{ element.name }}
                </h4>
                <span
                  v-if="isElementRequired(element.id)"
                  class="px-2 py-0.5 text-xs rounded-full bg-primary text-on-primary"
                >
                  Required
                </span>
              </div>
              <p class="text-sm mt-1 text-text-secondary">
                <span class="font-medium">Why:</span> {{ element.why }}
              </p>
              <p class="text-sm mt-1 text-text-muted">
                <span class="font-medium">Example:</span> {{ element.example }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Template Generator -->
    <div
      v-if="selectedContext && checkedElements.size > 0"
      class="p-4 rounded-lg border bg-canvas border-border"
    >
      <div class="flex items-center justify-between mb-3">
        <h3 class="font-semibold text-text">
          Documentation Template
        </h3>
        <button
          @click="copyTemplate"
          class="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
          :class="copiedTemplate
            ? 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300'
            : 'bg-surface text-text-secondary hover:bg-surface-alt'"
        >
          <component :is="copiedTemplate ? CheckCircle : Copy" class="w-4 h-4" />
          {{ copiedTemplate ? 'Copied!' : 'Copy Template' }}
        </button>
      </div>
      <pre
        class="text-sm p-3 rounded-lg overflow-x-auto bg-surface text-text-secondary"
      >{{ documentationTemplate }}</pre>
    </div>

    <!-- Storage Recommendations -->
    <div
      v-if="selectedContext"
      class="mt-6 p-4 rounded-lg border bg-surface border-primary"
    >
      <div class="flex items-start gap-3">
        <Info class="w-5 h-5 flex-shrink-0 mt-0.5 text-primary" />
        <div>
          <h4 class="font-medium text-primary">
            Storage Recommendations
          </h4>
          <ul class="text-sm mt-2 space-y-1 text-text-secondary">
            <li>• Save conversations as markdown or PDF</li>
            <li>• Include in project documentation folder</li>
            <li>• Use version control for prompts (like code)</li>
            <li>• Retention: follow your institution's records-retention policy and the award terms; both often run past the end of the project</li>
          </ul>
        </div>
      </div>
    </div>
  </AppletFrame>
</template>
