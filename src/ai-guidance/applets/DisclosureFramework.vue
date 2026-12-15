<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import DecisionFlow from '../components/DecisionFlow.vue'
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

const questions = [
  {
    id: 'context',
    question: 'What is the context of this work?',
    helpText: 'Different contexts have different disclosure norms and requirements.',
    options: [
      {
        value: 'course',
        label: 'Course assignment',
        description: 'Work submitted for academic credit',
        setsOutput: { context: 'course' },
        next: 'course-policy'
      },
      {
        value: 'thesis',
        label: 'Thesis or dissertation',
        description: 'Graduate research work',
        setsOutput: { context: 'thesis' },
        next: 'thesis-policy'
      },
      {
        value: 'publication',
        label: 'Publication (journal/conference)',
        description: 'Academic publishing',
        setsOutput: { context: 'publication' },
        next: 'venue-policy'
      },
      {
        value: 'grant',
        label: 'Grant proposal',
        description: 'Funding application',
        setsOutput: { context: 'grant' },
        next: 'sponsor-policy'
      },
      {
        value: 'internal',
        label: 'Internal document',
        description: 'Lab notes, team docs, presentations',
        setsOutput: { context: 'internal', requirement: 'optional' },
        next: 'ai-role'
      },
      {
        value: 'public',
        label: 'Public communication',
        description: 'Blog, social media, outreach',
        setsOutput: { context: 'public' },
        next: 'ai-role'
      },
      {
        value: 'review',
        label: 'Reviewing someone else\'s work',
        description: 'Peer review of a manuscript or grant proposal',
        setsOutput: { context: 'review', requirement: 'review-confidential' },
        setsFlags: ['confidential-review'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'course-policy',
    question: 'Does your instructor have an explicit AI policy?',
    helpText: 'Check your syllabus or ask your instructor.',
    options: [
      {
        value: 'prohibits',
        label: 'Yes — policy prohibits AI',
        description: 'AI use is not permitted for this course/assignment',
        setsOutput: { policyExists: true, policyType: 'prohibits', requirement: 'prohibited' },
        setsFlags: ['ai-prohibited'],
        next: 'complete'
      },
      {
        value: 'requires-disclosure',
        label: 'Yes — requires disclosure',
        description: 'AI is allowed with proper documentation',
        setsOutput: { policyExists: true, policyType: 'disclosure', requirement: 'required' },
        next: 'ai-role'
      },
      {
        value: 'permits',
        label: 'Yes — permits without disclosure',
        description: 'AI use is fine, no documentation required',
        setsOutput: { policyExists: true, policyType: 'permitted', requirement: 'optional' },
        next: 'ai-role'
      },
      {
        value: 'unclear',
        label: 'No policy or unclear',
        description: 'Syllabus doesn\'t address AI',
        setsOutput: { policyExists: false, requirement: 'ask' },
        setsFlags: ['ask-instructor'],
        next: 'complete'
      }
    ]
  },
  {
    id: 'thesis-policy',
    question: 'Does your institution/department have a thesis AI policy?',
    helpText: 'Check with your graduate school or department.',
    options: [
      {
        value: 'has-policy',
        label: 'Yes — explicit policy exists',
        description: 'Graduate school has guidelines',
        setsOutput: { policyExists: true, requirement: 'per-policy' },
        next: 'ai-role'
      },
      {
        value: 'advisor',
        label: 'No policy — advisor discretion',
        description: 'Department defers to advisor',
        setsOutput: { policyExists: false, requirement: 'advisor' },
        setsFlags: ['consult-advisor'],
        next: 'ai-role'
      },
      {
        value: 'unknown',
        label: 'I don\'t know',
        description: 'Need to check',
        setsOutput: { policyExists: 'unknown', requirement: 'check' },
        setsFlags: ['check-policy'],
        next: 'ai-role'
      }
    ]
  },
  {
    id: 'venue-policy',
    question: 'Does the venue (journal/conference) have an AI policy?',
    helpText: 'Check author guidelines and submission requirements.',
    options: [
      {
        value: 'prohibits',
        label: 'Yes — prohibits AI use',
        description: 'Venue does not allow AI-generated content',
        setsOutput: { policyExists: true, policyType: 'prohibits', requirement: 'prohibited' },
        setsFlags: ['venue-prohibits-ai'],
        next: 'complete'
      },
      {
        value: 'requires-disclosure',
        label: 'Yes — requires disclosure',
        description: 'Must disclose AI use in specific format',
        setsOutput: { policyExists: true, policyType: 'disclosure', requirement: 'required' },
        next: 'ai-role'
      },
      {
        value: 'permits',
        label: 'Yes — permits (disclosure optional)',
        description: 'AI allowed, documentation not mandatory',
        setsOutput: { policyExists: true, policyType: 'permitted', requirement: 'recommended' },
        next: 'ai-role'
      },
      {
        value: 'no-policy',
        label: 'No explicit policy',
        description: 'Author guidelines silent on AI',
        setsOutput: { policyExists: false, requirement: 'recommended' },
        next: 'ai-role'
      }
    ]
  },
  {
    id: 'sponsor-policy',
    question: 'Does the funding sponsor have AI guidance?',
    helpText: 'Check the RFP and sponsor policies.',
    options: [
      {
        value: 'nih',
        label: 'NIH',
        description: 'NIH has an explicit rule on AI-developed applications',
        setsOutput: { policyExists: true, sponsor: 'nih', requirement: 'nih' },
        next: 'ai-role'
      },
      {
        value: 'nsf',
        label: 'NSF',
        description: 'NSF encourages disclosure in the Project Description',
        setsOutput: { policyExists: true, sponsor: 'nsf', requirement: 'nsf' },
        next: 'ai-role'
      },
      {
        value: 'has-guidance',
        label: 'Another sponsor that addresses AI',
        description: 'RFP or sponsor policy mentions AI',
        setsOutput: { policyExists: true, requirement: 'per-sponsor' },
        next: 'ai-role'
      },
      {
        value: 'no-guidance',
        label: 'Another sponsor, no explicit guidance',
        description: 'Sponsor silent on AI use (check the RFP first)',
        setsOutput: { policyExists: false, requirement: 'emerging' },
        next: 'ai-role'
      }
    ]
  },
  {
    id: 'ai-role',
    question: 'What role did AI play in this work?',
    helpText: 'Different roles may have different disclosure expectations.',
    options: [
      {
        value: 'brainstorming',
        label: 'Brainstorming / ideation',
        description: 'Used for generating ideas you developed further',
        setsOutput: { aiRole: 'brainstorming', disclosureLevel: 'may-not-require' },
        next: 'complete'
      },
      {
        value: 'drafting',
        label: 'Drafting text',
        description: 'AI produced a draft you then rewrote in your own words',
        setsOutput: { aiRole: 'drafting', disclosureLevel: 'usually-required' },
        next: 'complete'
      },
      {
        value: 'editing',
        label: 'Editing / polishing',
        description: 'AI improved existing text',
        setsOutput: { aiRole: 'editing', disclosureLevel: 'gray-area' },
        next: 'complete'
      },
      {
        value: 'analysis',
        label: 'Analysis / results',
        description: 'AI helped with analysis steps you checked and can defend',
        setsOutput: { aiRole: 'analysis', disclosureLevel: 'definitely-required' },
        next: 'complete'
      },
      {
        value: 'code',
        label: 'Code generation',
        description: 'AI wrote code you read, understood, and tested',
        setsOutput: { aiRole: 'code', disclosureLevel: 'usually-required' },
        next: 'complete'
      },
      {
        value: 'figures-research',
        label: 'Research images',
        description: 'AI made or altered images that are your data: micrographs, gels, scans, photos',
        setsOutput: { aiRole: 'figures-research', disclosureLevel: 'usually-prohibited', requirement: 'research-images' },
        setsFlags: ['research-images'],
        next: 'complete'
      },
      {
        value: 'figures-illustration',
        label: 'Illustrations / schematics',
        description: 'AI helped make diagrams or concept art that aren\'t data',
        setsOutput: { aiRole: 'figures-illustration', disclosureLevel: 'usually-required' },
        next: 'complete'
      }
    ]
  }
]

const result = ref(null)
const isComplete = computed(() => result.value !== null)
const copiedLanguage = ref(false)

// Keyed by the `requirement` value each terminal option's setsOutput writes
// above — add a key here whenever a new requirement value is introduced, or
// the result falls back to 'recommended'.
const disclosureGuidance = {
  prohibited: {
    label: 'AI Use Not Permitted',
    description: 'Based on the policy, you should not use AI for this work.',
    color: 'red',
    icon: XCircle,
    action: 'Do not use AI assistance for this work.'
  },
  required: {
    label: 'Disclosure Required',
    description: 'You must disclose AI use according to the relevant policy.',
    color: 'yellow',
    icon: AlertTriangle,
    action: 'Document AI use and include disclosure in your submission.'
  },
  recommended: {
    label: 'Disclosure Recommended',
    description: 'While not strictly required, disclosure is best practice for transparency.',
    color: 'blue',
    icon: Eye,
    action: 'Consider including a disclosure statement.'
  },
  optional: {
    label: 'Disclosure Optional',
    description: 'No disclosure requirement, but document for your own records.',
    color: 'green',
    icon: CheckCircle,
    action: 'Keep personal records of AI use for reproducibility.'
  },
  ask: {
    label: 'Clarification Needed',
    description: 'Ask your instructor before using AI for this assignment.',
    color: 'orange',
    icon: AlertTriangle,
    action: 'Contact your instructor to clarify the AI policy.'
  },
  'per-policy': {
    label: 'Follow Institutional Policy',
    description: 'Follow your institution\'s specific requirements.',
    color: 'blue',
    icon: FileText,
    action: 'Review and follow the institutional AI policy.'
  },
  'per-sponsor': {
    label: 'Follow Sponsor Guidance',
    description: 'Adhere to the funding agency\'s requirements.',
    color: 'blue',
    icon: FileText,
    action: 'Follow sponsor-specific AI guidance.'
  },
  emerging: {
    label: 'Emerging Norms',
    description: 'Norms are developing. Default to transparency.',
    color: 'blue',
    icon: Eye,
    action: 'Err on the side of disclosure for transparency.'
  },
  check: {
    label: 'Check Policy First',
    description: 'Verify your institution\'s requirements before proceeding.',
    color: 'orange',
    icon: AlertTriangle,
    action: 'Contact your graduate school or department for guidance.'
  },
  advisor: {
    label: 'Consult Advisor',
    description: 'Discuss AI use with your thesis advisor.',
    color: 'blue',
    icon: FileText,
    action: 'Talk to your advisor about appropriate AI use and disclosure.'
  },
  'review-confidential': {
    label: 'Don\'t Put It Into an AI Tool',
    description: 'A manuscript or proposal under review is confidential. NIH treats putting it into an AI tool as a breach of confidentiality, NSF bars reviewers from uploading proposal content to non-approved AI tools, and many journals have the same rule.',
    color: 'red',
    icon: XCircle,
    action: 'Don\'t upload or paste the work, or your notes on it, into an AI tool. Follow the venue\'s or sponsor\'s reviewer rules.',
    links: [
      { label: 'NIH: Using AI in peer review is a breach of confidentiality', url: 'https://www.csr.nih.gov/reviewmatters/2023/06/23/using-ai-in-peer-review-is-a-breach-of-confidentiality/' },
      { label: 'NSF: AI in merit review', url: 'https://www.nsf.gov/policies/ai/merit-review' }
    ]
  },
  nih: {
    label: 'NIH: The Application Has to Be Yours',
    description: 'NIH won\'t consider applications substantially developed by AI, or with sections substantially developed by AI, to be the applicant\'s original ideas. The same notice limits each PI to six applications per calendar year.',
    color: 'yellow',
    icon: AlertTriangle,
    action: 'Write the application yourself. If AI touched it at all, be ready to show the ideas and the words are your own.',
    links: [
      { label: 'NIH NOT-OD-25-132', url: 'https://grants.nih.gov/grants/guide/notice-files/NOT-OD-25-132.html' }
    ]
  },
  nsf: {
    label: 'NSF: Disclosure Encouraged',
    description: 'NSF encourages proposers to say in the Project Description whether and how they used generative AI. You remain responsible for the accuracy and authenticity of everything in the proposal.',
    color: 'blue',
    icon: FileText,
    action: 'Add a short statement on AI use to the Project Description.',
    links: [
      { label: 'NSF: AI in proposals and merit review', url: 'https://www.nsf.gov/policies/ai/merit-review' }
    ]
  },
  'research-images': {
    label: 'AI-Made Research Images: Usually Not Allowed',
    description: 'Major publishers, including Elsevier and Nature Portfolio, don\'t allow generative AI to create or alter images that are research data. The narrow exceptions include AI that is itself part of the research method, described in Methods.',
    color: 'red',
    icon: XCircle,
    action: 'Don\'t use AI to make or edit images that are your data. If AI is part of your method, describe it in Methods and check the venue\'s image policy.',
    links: [
      { label: 'Elsevier: Generative AI policies for journals', url: 'https://www.elsevier.com/about/policies-and-standards/generative-ai-policies-for-journals' },
      { label: 'Nature Portfolio: AI editorial policy', url: 'https://www.nature.com/nature-portfolio/editorial-policies/ai' }
    ]
  }
}

// Adapted from Elsevier's generative AI declaration template (linked in the
// template below), with the house rule's own-the-output wording added.
const sampleDisclosureLanguage = `The authors used [Tool Name, version/date] for [specific purpose, e.g., initial draft generation, code scaffolding, literature organization]. The authors read and checked all AI-assisted material, rewrote it in their own words, confirmed that every cited source exists and supports the claim made, and take full responsibility for the work.`

function handleComplete({ output, flags }) {
  const requirement = output.requirement || 'recommended'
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
