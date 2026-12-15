<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import DecisionFlow from '../components/DecisionFlow.vue'
import {
  DISCLOSURE_QUESTIONS,
  DISCLOSURE_GUIDANCE,
  resolveDisclosureRequirement
} from '@/lib/flows/disclosureFramework'
import { withIcons } from '@/lib/flows/withIcons'
import {
  Eye,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Copy,
  FileText
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'disclosure-framework'

// Get context from previous applets
const taskOutput = computed(() => aiStore.getAppletOutput('task-fit'))

const questions = DISCLOSURE_QUESTIONS

const result = ref(null)
const isComplete = computed(() => result.value !== null)
const copiedLanguage = ref(false)

// Keyed by the `requirement` value the answers write (see
// src/lib/flows/disclosureFramework.js) — tests/decisionFlows.test.js fails if
// a path lands on a key that isn't here.
const disclosureGuidance = withIcons(DISCLOSURE_GUIDANCE, {
  prohibited: XCircle,
  required: AlertTriangle,
  recommended: Eye,
  optional: CheckCircle,
  ask: AlertTriangle,
  'per-policy': FileText,
  'per-sponsor': FileText,
  emerging: Eye,
  check: AlertTriangle,
  advisor: FileText,
  'review-confidential': XCircle,
  nih: AlertTriangle,
  nsf: FileText,
  'research-images': XCircle
})

// Adapted from Elsevier's generative AI declaration template (linked in the
// template below), with the house rule's own-the-output wording added.
const sampleDisclosureLanguage = `The authors used [Tool Name, version/date] for [specific purpose, e.g., initial draft generation, code scaffolding, literature organization]. The authors read and checked all AI-assisted material, rewrote it in their own words, confirmed that every cited source exists and supports the claim made, and take full responsibility for the work.`

function handleComplete({ output, flags }) {
  const requirement = resolveDisclosureRequirement(output)
  const guidance = disclosureGuidance[requirement] || disclosureGuidance.recommended

  result.value = {
    requirement,
    ...guidance,
    flags,
    output
  }

  aiStore.completeApplet(APPLET_ID, {
    requirement,
    context: output.context,
    aiRole: output.aiRole,
    flags
  })
}

async function copyLanguage() {
  try {
    await navigator.clipboard.writeText(sampleDisclosureLanguage)
    copiedLanguage.value = true
    setTimeout(() => copiedLanguage.value = false, 2000)
  } catch (err) {
    console.error('Failed to copy:', err)
  }
}

function getLevelColorClasses(color) {
  const colors = {
    green: 'bg-green-50 border-green-200 text-green-700 dark:bg-green-900/30 dark:border-green-700 dark:text-green-400',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-900/30 dark:border-yellow-700 dark:text-yellow-400',
    orange: 'bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-900/30 dark:border-orange-700 dark:text-orange-400',
    blue: 'bg-surface-alt border-border text-primary',
    red: 'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/30 dark:border-red-700 dark:text-red-400'
  }
  return colors[color] || colors.blue
}

function getNextApplet() {
  return 'reproducibility-checkpoint'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Disclosure Framework"
    core-question="Do I need to disclose AI use? How?"
    :icon="Eye"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- Intro -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <p class="text-sm text-text-secondary">
        Norms and requirements for AI disclosure vary by context. Some venues require it;
        others prohibit AI use entirely. This wizard helps you determine what applies to your situation.
      </p>
      <p class="text-sm mt-2 text-text-secondary">
        Disclosing AI use doesn't share the blame. Disclosed or not, you own every word.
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

              <div class="p-3 rounded-lg mb-4 bg-surface">
                <p class="text-sm font-medium">
                  <strong>Action:</strong> {{ result.action }}
                </p>
              </div>

              <ul v-if="result.links" class="text-sm mb-4 space-y-1">
                <li v-for="link in result.links" :key="link.url">
                  <a
                    :href="link.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="underline hover:no-underline"
                  >{{ link.label }}</a>
                </li>
              </ul>

              <div v-if="flags.length > 0" class="flex flex-wrap gap-2">
                <span
                  v-for="flag in flags"
                  :key="flag"
                  class="px-2 py-1 text-xs rounded-full font-medium uppercase bg-surface-alt text-text-secondary"
                >
                  {{ flag.replace(/-/g, ' ') }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- Sample Disclosure Language -->
        <div
          v-if="['required', 'recommended', 'emerging', 'nsf', 'nih', 'per-sponsor'].includes(result.requirement)"
          class="mt-6 p-4 rounded-lg border bg-surface border-border"
        >
          <div class="flex items-center justify-between mb-3">
            <h4 class="font-semibold text-text">
              Sample Disclosure Language
            </h4>
            <button
              @click="copyLanguage"
              class="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
              :class="copiedLanguage
                ? 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300'
                : 'bg-primary/10 text-primary hover:bg-primary/20'"
            >
              <component :is="copiedLanguage ? CheckCircle : Copy" class="w-4 h-4" />
              {{ copiedLanguage ? 'Copied!' : 'Copy' }}
            </button>
          </div>
          <blockquote class="text-sm italic p-3 rounded-lg bg-canvas text-text-secondary">
            "{{ sampleDisclosureLanguage }}"
          </blockquote>
          <p class="text-xs mt-2 text-text-muted">
            Edit this to match what you actually did, and only sign it if it's true.
            Adapted from
            <a
              href="https://www.elsevier.com/about/policies-and-standards/generative-ai-policies-for-journals"
              target="_blank"
              rel="noopener noreferrer"
              class="underline hover:no-underline"
            >Elsevier's declaration template</a>.
          </p>
        </div>

        <!-- Where to Include Disclosure -->
        <div
          v-if="!['prohibited', 'review-confidential'].includes(result.requirement)"
          class="mt-6 p-4 rounded-lg border bg-surface-alt border-border"
        >
          <h4 class="font-medium mb-2 text-primary">
            Where to Include Disclosure
          </h4>
          <ul class="text-sm space-y-1 text-primary">
            <li v-if="output.context === 'publication'">• A dedicated AI declaration section, if the venue has one (Elsevier asks for it just before the references)</li>
            <li v-if="output.context === 'publication'">• Methods section (for research methodology)</li>
            <li v-if="output.context === 'publication'">• Acknowledgments, if the venue asks for writing help to go there</li>
            <li v-if="output.aiRole === 'figures-illustration'">• The figure caption, as well as your AI statement</li>
            <li v-if="output.sponsor === 'nsf'">• The Project Description (where NSF encourages it)</li>
            <li v-if="output.context === 'thesis'">• Acknowledgments or methodology chapter</li>
            <li v-if="output.context === 'grant'">• As appropriate per sponsor requirements</li>
            <li v-if="output.context === 'course'">• Per instructor's specified format</li>
            <li>• Author note (for general transparency)</li>
          </ul>
        </div>
      </template>
    </DecisionFlow>
  </AppletFrame>
</template>
