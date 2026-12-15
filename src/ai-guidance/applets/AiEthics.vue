<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import {
  Scale,
  CheckCircle,
  AlertTriangle,
  ExternalLink,
  Eye,
  Users,
  Shield,
  Heart,
  Lock
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'ai-ethics'

// General principles
const principles = [
  {
    id: 'transparency',
    name: 'Transparency',
    description: 'Be clear about AI\'s role in your work',
    icon: Eye
  },
  {
    id: 'accountability',
    name: 'Accountability',
    description: 'You own every AI-assisted output. Read it, understand it, stand behind it.',
    icon: Users
  },
  {
    id: 'fairness',
    name: 'Fairness',
    description: 'Consider disparate impacts across groups',
    icon: Scale
  },
  {
    id: 'privacy',
    name: 'Privacy',
    description: 'Protect data subjects; minimize data exposure',
    icon: Lock
  },
  {
    id: 'beneficence',
    name: 'Beneficence',
    description: 'AI use should aim to benefit, not harm (the Belmont Report\'s principle for research with people, 1979)',
    icon: Heart
  }
]

// Discipline-specific resources
const disciplineResources = [
  {
    discipline: 'Computing',
    guidelines: 'ACM Code of Ethics (2018); IEEE 7000-2021; NIST AI RMF 1.0 (2023)',
    focus: 'Algorithmic fairness, privacy, security'
  },
  {
    discipline: 'Medicine',
    guidelines: 'AMA augmented-intelligence policy; FDA GMLP (2021); WHO AI-for-health ethics (2021) and large multi-modal models guidance (2025)',
    focus: 'Patient safety, clinical validation, informed consent'
  },
  {
    discipline: 'Psychology',
    guidelines: 'APA Ethical Principles; APA guidance on AI in research/practice',
    focus: 'Research subjects, assessment validity'
  },
  {
    discipline: 'Journalism',
    guidelines: 'SPJ Code of Ethics; emerging newsroom AI standards',
    focus: 'Transparency, accuracy, attribution'
  },
  {
    discipline: 'Education',
    guidelines: 'UNESCO, "Guidance for generative AI in education and research" (2023)',
    focus: 'Academic integrity, equitable access'
  },
  {
    discipline: 'Law',
    guidelines: 'ABA Formal Opinion 512 on generative AI tools (July 2024); state bar AI ethics opinions',
    focus: 'Confidentiality, competence, supervision'
  }
]

// Research ethics considerations
const researchEthics = [
  {
    id: 'dual-use',
    title: 'Dual Use',
    description: 'Could your AI application be misused?',
    icon: AlertTriangle
  },
  {
    id: 'environmental',
    title: 'Environmental Impact',
    description: 'Training large models and running them at scale both use significant energy and water',
    icon: Shield
  },
  {
    id: 'labor',
    title: 'Labor Implications',
    description: 'AI trained on human-created content; attribution concerns',
    icon: Users
  },
  {
    id: 'authorship',
    title: 'Authorship & Citations',
    description: 'AI can\'t be an author (COPE, ICMJE). Open and confirm every source you cite.',
    icon: Users
  },
  {
    id: 'power',
    title: 'Power Concentration',
    description: 'Who controls the AI systems you depend on?',
    icon: Lock
  }
]

// Further reading (every entry links to the publisher's own page)
const furtherReading = [
  { label: 'NIST AI Risk Management Framework 1.0 (NIST AI 100-1, 2023)', href: 'https://www.nist.gov/itl/ai-risk-management-framework' },
  { label: 'NIST Generative AI Profile (NIST AI 600-1, 2024)', href: 'https://doi.org/10.6028/NIST.AI.600-1' },
  { label: 'WHO — Ethics and governance of artificial intelligence for health (2021)', href: 'https://www.who.int/publications/i/item/9789240029200' },
  { label: 'WHO — Guidance on large multi-modal models (2025)', href: 'https://www.who.int/publications/i/item/9789240084759' },
  { label: 'OECD AI Principles (2019, updated 2024)', href: 'https://oecd.ai/en/ai-principles' },
  { label: 'UNESCO Recommendation on the Ethics of AI (2021)', href: 'https://www.unesco.org/en/artificial-intelligence/recommendation-ethics' },
  { label: 'UNESCO — Guidance for generative AI in education and research (2023)', href: 'https://www.unesco.org/en/articles/guidance-generative-ai-education-and-research' },
  { label: 'The Belmont Report (1979)', href: 'https://www.hhs.gov/ohrp/regulations-and-policy/belmont-report/index.html' }
]

// Red flags
const redFlags = [
  'AI making decisions that affect people\'s opportunities',
  'AI used on populations not represented in training',
  'AI outputs used without a person who read, checked, and owns them',
  'AI application that concentrates power or reduces accountability',
  'AI use that would be controversial if publicly known'
]

// State
const selectedDiscipline = ref(null)
const checkedFlags = ref(new Set())
const isComplete = ref(false)

// Fires once from the mount timer below, so it snapshots whatever was picked
// in the first 2s (usually nothing) — later picks aren't saved. The red-flag
// list is stored as `flagsChecked`, not `flags`: a `flags` key would be merged
// into the store's session-wide flags that ToolPicker reads.
function markComplete() {
  isComplete.value = true
  aiStore.completeApplet(APPLET_ID, {
    disciplineViewed: selectedDiscipline.value,
    flagsChecked: Array.from(checkedFlags.value)
  })
}

function toggleFlag(flag) {
  if (checkedFlags.value.has(flag)) {
    checkedFlags.value.delete(flag)
  } else {
    checkedFlags.value.add(flag)
  }
  checkedFlags.value = new Set(checkedFlags.value)
}

function isFlagChecked(flag) {
  return checkedFlags.value.has(flag)
}

// Auto-complete on mount (informational applet)
import { onMounted } from 'vue'
onMounted(() => {
  setTimeout(markComplete, 2000)
})

function getNextApplet() {
  return 'bias-assessment'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="AI Ethics Quick Reference"
    core-question="What ethical guidelines apply to my AI use?"
    :icon="Scale"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- Intro -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <p class="text-sm text-text-muted">
        A reference linking to discipline-specific ethics guidelines for AI development and deployment,
        separate from academic integrity concerns. The cross-cutting principles below align with the
        NIST AI Risk Management Framework (2023) and the WHO guidance on AI for health (2021, updated 2025).
      </p>
    </div>

    <!-- General Principles -->
    <div class="mb-6">
      <h3 class="font-semibold mb-4 text-text">
        General Principles
      </h3>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div
          v-for="principle in principles"
          :key="principle.id"
          class="p-4 rounded-lg border bg-surface border-border"
        >
          <div class="flex items-center gap-2 mb-2">
            <component
              :is="principle.icon"
              class="w-5 h-5 text-primary"
            />
            <h4 class="font-medium text-text">
              {{ principle.name }}
            </h4>
          </div>
          <p class="text-sm text-text-muted">
            {{ principle.description }}
          </p>
        </div>
      </div>
    </div>

    <!-- Discipline-Specific Resources -->
    <div class="mb-6">
      <h3 class="font-semibold mb-4 text-text">
        Discipline-Specific Resources
      </h3>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-border">
              <th class="text-left p-3 border-b text-text-secondary">Discipline</th>
              <th class="text-left p-3 border-b text-text-secondary">Key Guidelines</th>
              <th class="text-left p-3 border-b text-text-secondary">Focus Areas</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="resource in disciplineResources"
              :key="resource.discipline"
              class="border-b border-border cursor-pointer transition-colors hover:bg-surface-alt"
              :class="selectedDiscipline === resource.discipline ? 'bg-surface-alt' : ''"
              @click="selectedDiscipline = resource.discipline"
            >
              <td class="p-3 font-medium text-text">
                {{ resource.discipline }}
              </td>
              <td class="p-3 text-text-muted">
                {{ resource.guidelines }}
              </td>
              <td class="p-3 text-text-muted">
                {{ resource.focus }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Research Ethics Beyond Academic Integrity -->
    <div class="mb-6">
      <h3 class="font-semibold mb-4 text-text">
        Research Ethics Considerations
      </h3>
      <p class="text-sm mb-4 text-text-muted">
        Beyond academic integrity, research ethics for AI include:
      </p>
      <div class="grid gap-3 sm:grid-cols-2">
        <div
          v-for="item in researchEthics"
          :key="item.id"
          class="p-4 rounded-lg border bg-surface border-border"
        >
          <div class="flex items-center gap-2 mb-2">
            <component
              :is="item.icon"
              class="w-4 h-4 text-yellow-600 dark:text-yellow-400"
            />
            <h4 class="font-medium text-sm text-text">
              {{ item.title }}
            </h4>
          </div>
          <p class="text-sm text-text-muted">
            {{ item.description }}
          </p>
        </div>
      </div>
    </div>

    <!-- Red Flags Checklist -->
    <div
      class="p-4 rounded-lg border bg-red-50 border-red-200 dark:bg-red-900/20 dark:border-red-800"
    >
      <div class="flex items-center gap-2 mb-4">
        <AlertTriangle class="w-5 h-5 text-red-600 dark:text-red-400" />
        <h3 class="font-semibold text-red-800 dark:text-red-300">
          Red Flags for Ethical Concern
        </h3>
      </div>
      <p class="text-sm mb-4 text-red-700 dark:text-red-400">
        Check any that apply to your AI use:
      </p>
      <div class="space-y-2">
        <div
          v-for="flag in redFlags"
          :key="flag"
          @click="toggleFlag(flag)"
          class="flex items-start gap-3 p-2 rounded cursor-pointer transition-colors hover:bg-red-100 dark:hover:bg-red-900/30"
        >
          <div
            class="w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center"
            :class="isFlagChecked(flag)
              ? 'bg-red-500 border-red-500'
              : 'border-red-300 dark:border-red-700'"
          >
            <CheckCircle v-if="isFlagChecked(flag)" class="w-3 h-3 text-white" />
          </div>
          <span class="text-sm text-red-700 dark:text-red-300">
            {{ flag }}
          </span>
        </div>
      </div>

      <div
        v-if="checkedFlags.size > 0"
        class="mt-4 p-3 rounded-lg bg-red-100 dark:bg-red-900/40"
      >
        <p class="text-sm font-medium text-red-800 dark:text-red-200">
          {{ checkedFlags.size }} flag(s) checked.
          Consider consulting with colleagues or your IRB about these concerns.
        </p>
      </div>
    </div>

    <!-- Links to More -->
    <div
      class="mt-6 p-4 rounded-lg border bg-surface-alt border-primary"
    >
      <h4 class="font-medium mb-2 text-primary">
        Further Reading
      </h4>
      <ul class="text-sm space-y-1 text-primary">
        <li v-for="link in furtherReading" :key="link.href" class="flex items-start gap-1">
          <ExternalLink class="w-3 h-3 mt-1 flex-shrink-0" />
          <a :href="link.href" target="_blank" rel="noopener noreferrer" class="hover:underline">{{ link.label }}</a>
        </li>
        <li class="pl-4">
          <span>Your professional organization's AI guidelines and your institution's AI policy</span>
        </li>
      </ul>
    </div>
  </AppletFrame>
</template>
