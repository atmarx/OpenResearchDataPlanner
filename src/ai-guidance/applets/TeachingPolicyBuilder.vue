<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import {
  GraduationCap,
  CheckCircle,
  Copy,
  AlertTriangle,
  XCircle,
  Info,
  FileText
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'teaching-policy-builder'

// Policy approaches
const policyApproaches = [
  {
    id: 'prohibition',
    name: 'Prohibition',
    description: 'No AI use permitted',
    bestFor: 'High-stakes assessment, foundational skills development',
    icon: XCircle,
    color: 'red'
  },
  {
    id: 'restricted',
    name: 'Restricted',
    description: 'AI permitted for specific tasks only',
    bestFor: 'Mixed use cases, scaffolded learning',
    icon: AlertTriangle,
    color: 'yellow'
  },
  {
    id: 'disclosure',
    name: 'Permitted with Disclosure',
    description: 'AI allowed if documented and the work is still yours',
    bestFor: 'Process-focused courses, research skills',
    icon: FileText,
    color: 'blue'
  },
  {
    id: 'encouraged',
    name: 'Encouraged',
    description: 'AI use is part of learning objectives',
    bestFor: 'AI literacy courses, professional preparation',
    icon: CheckCircle,
    color: 'green'
  },
  {
    id: 'required',
    name: 'Required',
    description: 'AI use is mandatory for assignments',
    bestFor: 'Teaching AI skills, computational courses',
    icon: CheckCircle,
    color: 'purple'
  }
]

// Decision questions
const decisionQuestions = [
  {
    id: 'objectives',
    question: 'What are your learning objectives?',
    options: [
      { value: 'skill-development', label: 'Skill development (practice/mastery)', suggests: 'prohibition' },
      { value: 'output-quality', label: 'Output quality (professional work)', suggests: 'encouraged' },
      { value: 'ai-literacy', label: 'AI literacy (learning to use AI)', suggests: 'required' },
      { value: 'mixed', label: 'Mixed objectives', suggests: 'restricted' }
    ]
  },
  {
    id: 'assessment',
    question: 'How will you assess learning?',
    options: [
      { value: 'ai-can-do', label: 'AI can complete the assignment', suggests: 'prohibition' },
      { value: 'human-judgment', label: 'Human judgment is key to success', suggests: 'disclosure' },
      { value: 'process-matters', label: 'Process matters as much as output', suggests: 'disclosure' },
      { value: 'ai-augments', label: 'AI augments but doesn\'t replace', suggests: 'encouraged' }
    ]
  },
  {
    id: 'enforcement',
    question: 'What\'s feasible to enforce?',
    options: [
      { value: 'can-detect', label: 'Can assess in person (oral exams, in-class work)', suggests: 'prohibition' },
      { value: 'honor-system', label: 'Rely on honor system/disclosure', suggests: 'disclosure' },
      { value: 'design-around', label: 'Design assignments AI can\'t do', suggests: 'restricted' },
      { value: 'embrace', label: 'Embrace AI, teach responsible use', suggests: 'encouraged' }
    ]
  }
]

// Policy components checklist
const policyComponents = [
  { id: 'permitted', label: 'Is AI use permitted, restricted, or prohibited?' },
  { id: 'which', label: 'For which assignments/activities?' },
  { id: 'disclosure', label: 'What disclosure is required?' },
  { id: 'documentation', label: 'What documentation must students keep?' },
  { id: 'ownership', label: 'What must students do to own AI-assisted work (rewrite, verify, cite only sources they\'ve read)?' },
  { id: 'evaluation', label: 'How will AI-assisted work be evaluated?' },
  { id: 'consequences', label: 'What are the consequences of policy violations?' },
  { id: 'help', label: 'Where can students get help with AI tools?' }
]

// State
const selectedApproach = ref(null)
const answers = ref({})
const checkedComponents = ref(new Set())
const copiedLanguage = ref(false)

const isComplete = computed(() => selectedApproach.value !== null)

// Majority vote over the approach id each answered question suggests. On a
// tie the first approach to reach the top count (in answer order) wins, since
// only a strictly greater count replaces it.
const suggestedApproach = computed(() => {
  const suggestions = Object.values(answers.value)
  if (suggestions.length === 0) return null

  const counts = {}
  suggestions.forEach(s => {
    counts[s] = (counts[s] || 0) + 1
  })

  let maxCount = 0
  let suggested = null
  Object.entries(counts).forEach(([approach, count]) => {
    if (count > maxCount) {
      maxCount = count
      suggested = approach
    }
  })

  return suggested
})

function selectApproach(approachId) {
  selectedApproach.value = approachId

  aiStore.completeApplet(APPLET_ID, {
    approach: approachId,
    approachName: policyApproaches.find(a => a.id === approachId)?.name,
    answers: answers.value,
    components: Array.from(checkedComponents.value)
  })
}

// Stores the option's suggested approach id, not its value — `answers` is a
// tally sheet for suggestedApproach, so `value` goes unused.
function selectAnswer(questionId, value, suggests) {
  answers.value = { ...answers.value, [questionId]: suggests }
}

function toggleComponent(componentId) {
  if (checkedComponents.value.has(componentId)) {
    checkedComponents.value.delete(componentId)
  } else {
    checkedComponents.value.add(componentId)
  }
  checkedComponents.value = new Set(checkedComponents.value)
}

function isComponentChecked(componentId) {
  return checkedComponents.value.has(componentId)
}

function getApproachColorClasses(approach, selected) {
  const colors = {
    red: selected
      ? 'bg-red-50 border-red-400 dark:bg-red-900/30 dark:border-red-500'
      : 'border-red-200 hover:border-red-300 dark:border-red-800 dark:hover:border-red-700',
    yellow: selected
      ? 'bg-yellow-50 border-yellow-400 dark:bg-yellow-900/30 dark:border-yellow-500'
      : 'border-yellow-200 hover:border-yellow-300 dark:border-yellow-800 dark:hover:border-yellow-700',
    blue: selected
      ? 'bg-surface-alt border-primary'
      : 'border-border hover:border-border-strong',
    green: selected
      ? 'bg-green-50 border-green-400 dark:bg-green-900/30 dark:border-green-500'
      : 'border-green-200 hover:border-green-300 dark:border-green-800 dark:hover:border-green-700',
    purple: selected
      ? 'bg-purple-50 border-purple-400 dark:bg-purple-900/30 dark:border-purple-500'
      : 'border-purple-200 hover:border-purple-300 dark:border-purple-800 dark:hover:border-purple-700'
  }
  return colors[approach.color] || colors.blue
}

const syllabusLanguage = computed(() => {
  if (!selectedApproach.value) return ''

  const approach = policyApproaches.find(a => a.id === selectedApproach.value)

  const templates = {
    prohibition: `AI Policy: Prohibited

The use of AI tools (such as ChatGPT, Claude, Copilot, etc.) is not permitted for any assignments in this course. All submitted work must be entirely your own.

Rationale: This course focuses on developing foundational skills that require independent practice and mastery. Using AI tools would undermine the learning objectives.

Violations will be treated as academic integrity violations per university policy.`,

    restricted: `AI Policy: Restricted Use

AI tools may be used ONLY for the following activities:
- [List specific permitted uses]

AI tools are NOT permitted for:
- [List prohibited uses]

For any permitted use, you must document what tools you used and how. Whatever you submit must be in your own words, and you must be able to explain it.`,

    disclosure: `AI Policy: Permitted with Disclosure

You may use AI tools to assist with coursework, but you must:
1. Disclose all AI use in your submissions
2. Specify which tools you used and for what purpose
3. Include your original prompts and AI outputs if requested
4. Submit only work you've read, understood, and rewritten in your own words. You answer for every sentence.
5. Open and read every source you cite. AI invents references, and a citation you didn't check is your error.

Remember: AI tools can produce plausible-sounding but incorrect information. Disclosure doesn't make it right. You do.`,

    encouraged: `AI Policy: Encouraged

AI literacy is a learning objective of this course. You are encouraged to use AI tools to enhance your work. When using AI:

1. Document your AI usage (tool, purpose, extent)
2. Critically evaluate AI outputs
3. Use AI to augment, not replace, your thinking
4. Be prepared to explain and defend your work
5. Everything you submit is in your own words, and every source you cite is one you opened and read

We will discuss effective and ethical AI use throughout the course.`,

    required: `AI Policy: Required

This course includes assignments that require AI tool usage. You will learn to:
- Effectively prompt AI systems
- Critically evaluate AI outputs
- Integrate AI into your workflow responsibly

Specific AI tool requirements will be outlined for each assignment. You must document your AI interactions and reflect on the experience.

You own what you submit: read, check, and rewrite AI output before it's graded. Code counts too. Be able to explain every line.`
  }

  return templates[selectedApproach.value] || ''
})

async function copySyllabusLanguage() {
  try {
    await navigator.clipboard.writeText(syllabusLanguage.value)
    copiedLanguage.value = true
    setTimeout(() => copiedLanguage.value = false, 2000)
  } catch (err) {
    console.error('Failed to copy:', err)
  }
}

function getNextApplet() {
  return 'student-guidance'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Teaching Policy Builder"
    core-question="How should I handle AI in my course?"
    :icon="GraduationCap"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- Intro -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <p class="text-sm text-text-secondary">
        Faculty need to make deliberate decisions about AI use in their courses,
        communicate clearly to students, and align with institutional norms.
        This tool helps you develop a coherent policy.
      </p>
    </div>

    <!-- Decision Questions -->
    <div class="mb-6">
      <h3 class="font-semibold mb-4 text-text">
        Consider Your Context
      </h3>
      <div class="space-y-4">
        <div
          v-for="question in decisionQuestions"
          :key="question.id"
          class="p-4 rounded-lg border bg-surface border-border"
        >
          <h4 class="font-medium mb-3 text-text">
            {{ question.question }}
          </h4>
          <div class="grid gap-2 sm:grid-cols-2">
            <button
              v-for="option in question.options"
              :key="option.value"
              @click="selectAnswer(question.id, option.value, option.suggests)"
              class="p-2 rounded-lg border text-left text-sm transition-all"
              :class="[
                answers[question.id] === option.suggests
                  ? 'bg-surface-alt border-primary'
                  : 'border-border hover:border-border-strong'
              ]"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- Suggestion -->
      <div
        v-if="suggestedApproach"
        class="mt-4 p-3 rounded-lg bg-surface-alt"
      >
        <p class="text-sm text-primary">
          <Info class="w-4 h-4 inline mr-1" />
          Based on your answers, consider the
          <strong>{{ policyApproaches.find(a => a.id === suggestedApproach)?.name }}</strong> approach.
        </p>
      </div>
    </div>

    <!-- Policy Spectrum -->
    <div class="mb-6">
      <h3 class="font-semibold mb-4 text-text">
        Select Your Approach
      </h3>
      <div class="space-y-3">
        <button
          v-for="approach in policyApproaches"
          :key="approach.id"
          @click="selectApproach(approach.id)"
          class="w-full p-4 rounded-lg border-2 text-left transition-all"
          :class="[
            getApproachColorClasses(approach, selectedApproach === approach.id),
            'bg-surface'
          ]"
        >
          <div class="flex items-start gap-3">
            <component
              :is="approach.icon"
              class="w-5 h-5 flex-shrink-0 mt-0.5"
              :class="{
                'text-red-500': approach.color === 'red',
                'text-yellow-500': approach.color === 'yellow',
                'text-primary': approach.color === 'blue',
                'text-green-500': approach.color === 'green',
                'text-purple-500': approach.color === 'purple'
              }"
            />
            <div class="flex-1">
              <div class="flex items-center gap-2">
                <h4 class="font-medium text-text">
                  {{ approach.name }}
                </h4>
                <span
                  v-if="suggestedApproach === approach.id"
                  class="px-2 py-0.5 text-xs rounded-full bg-surface-alt text-primary"
                >
                  Suggested
                </span>
              </div>
              <p class="text-sm mt-1 text-text-secondary">
                {{ approach.description }}
              </p>
              <p class="text-xs mt-1 text-text-muted">
                Best for: {{ approach.bestFor }}
              </p>
            </div>
          </div>
        </button>
      </div>
    </div>

    <!-- Policy Components Checklist -->
    <div
      v-if="selectedApproach"
      class="mb-6 p-4 rounded-lg border bg-surface border-border"
    >
      <h3 class="font-semibold mb-3 text-text">
        Policy Components to Address
      </h3>
      <div class="space-y-2">
        <div
          v-for="component in policyComponents"
          :key="component.id"
          @click="toggleComponent(component.id)"
          class="flex items-center gap-3 p-2 rounded cursor-pointer transition-colors hover:bg-surface-alt"
        >
          <div
            class="w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center"
            :class="isComponentChecked(component.id)
              ? 'bg-green-500 border-green-500'
              : 'border-border-strong'"
          >
            <CheckCircle v-if="isComponentChecked(component.id)" class="w-3 h-3 text-white" />
          </div>
          <span class="text-sm text-text-secondary">
            {{ component.label }}
          </span>
        </div>
      </div>
    </div>

    <!-- Template Syllabus Language -->
    <div
      v-if="selectedApproach"
      class="p-4 rounded-lg border bg-surface border-border"
    >
      <div class="flex items-center justify-between mb-3">
        <h3 class="font-semibold text-text">
          Template Syllabus Language
        </h3>
        <button
          @click="copySyllabusLanguage"
          class="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
          :class="copiedLanguage
            ? 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300'
            : 'bg-primary/10 text-primary hover:bg-primary/20'"
        >
          <component :is="copiedLanguage ? CheckCircle : Copy" class="w-4 h-4" />
          {{ copiedLanguage ? 'Copied!' : 'Copy' }}
        </button>
      </div>
      <pre
        class="text-sm p-3 rounded-lg overflow-x-auto whitespace-pre-wrap bg-canvas text-text-secondary"
      >{{ syllabusLanguage }}</pre>
      <p class="text-xs mt-2 text-text-muted">
        Customize this template for your specific course and assignments.
      </p>
    </div>
  </AppletFrame>
</template>
