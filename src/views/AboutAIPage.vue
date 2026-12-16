<script setup>
import { useConfigStore } from '@/stores/configStore'
import { computed } from 'vue'
import {
  Bot,
  Code,
  FileText,
  Users,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  ArrowLeft
} from 'lucide-vue-next'
import PageFeedback from '@/components/feedback/PageFeedback.vue'
import PageShell from '@/components/layout/PageShell.vue'
import { fillDisclosureTokens } from '@/lib/aiDisclosure.js'
import { renderMarkdown } from '@/lib/markdown'

const configStore = useConfigStore()

const institutionName = computed(() =>
  configStore.config?.meta?.institution?.name || 'Research IT'
)

// Config-driven content
const aiDisclosure = computed(() => configStore.config?.meta?.ai_disclosure)
const aboutPage = computed(() => aiDisclosure.value?.about_page || {})

// Same issue tracker the welcome banner links to (meta.ai_disclosure.banner.report_issue_url).
// Unset => no GitHub button; the feedback form below the fold still works.
const reportIssueUrl = computed(() => aiDisclosure.value?.banner?.report_issue_url || '')

// "Contact" goes where the rest of the app sends people: meta.contact.primary
// ({ type: 'email' | 'url', value, label }).  Unset => no button.
const primaryContact = computed(() => {
  const p = configStore.config?.meta?.contact?.primary
  if (!p?.value) return null
  const label = `Contact ${p.label || institutionName.value}`
  if (p.type === 'email') return { href: `mailto:${p.value}`, label }
  if (p.value.startsWith('/')) return { to: p.value, label }
  return { href: p.value, label, external: true }
})

// AI vendor name — single config knob (meta.ai_disclosure.assistant). Absent =>
// the upstream default; "" => no vendor named anywhere. See src/lib/aiDisclosure.js.
const assistantName = computed(() => {
  const a = aiDisclosure.value?.assistant
  return a === undefined ? 'Claude (Anthropic)' : a
})

const pageIntro = computed(() =>
  aboutPage.value.intro || 'How we used AI to build this tool, and why transparency matters.'
)

const citationText = computed(() => {
  const template = aboutPage.value.citation ||
    'Research Data Planner. (2024-2026). Developed by {institution} with AI coding assistance from {assistant}. A human reads, tests, and owns every change.'
  return fillDisclosureTokens(template, {
    institution: institutionName.value,
    assistant: assistantName.value
  })
})

// Terms & responsibilities (config/legal.yaml) — the full term bodies surface
// here, per the config's own surface notes ("modals, About page, exported
// artifacts"); the footer carries only the no_warranty short line.
const legalSections = computed(() => {
  const legal = configStore.config?.legal
  if (!legal) return []
  return ['terms_of_use', 'acceptable_use', 'data_responsibility', 'no_warranty']
    .map((key) => legal[key])
    .filter((section) => section?.heading && section?.body)
})
</script>

<template>
  <!-- Narrow reading column on small screens; on xl+ the page opens into a
       narrative spine (main) + a sticky reference rail (aside) so the wide
       viewport isn't wasted on one skinny column. -->
  <PageShell width="max-w-5xl xl:max-w-[77rem]" bare>
    <!-- Title + intro ride the opaque header bar (the page used to sit bare on
         the hero, so the title was unreadable). Back link lives here too. -->
    <template #header>
      <router-link
        to="/"
        class="inline-flex items-center gap-1 text-sm mb-4 text-text-muted hover:text-text"
      >
        <ArrowLeft class="w-4 h-4" />
        Back to home
      </router-link>
      <div class="flex items-center gap-3 mb-3">
        <div
          class="w-12 h-12 rounded-xl flex items-center justify-center bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400"
        >
          <Bot class="w-6 h-6" />
        </div>
        <h1 class="text-2xl font-bold text-text">
          AI in Research Data Planner
        </h1>
      </div>
      <p class="text-lg text-text-secondary max-w-3xl">
        {{ pageIntro }}
      </p>
    </template>

    <!-- Body: single reading column on narrow, spine + rail on xl+. The spine
         KEEPS its reading width — the rail is ADDED alongside it. -->
    <div class="xl:flex xl:gap-8 xl:items-start px-4 py-6">

      <!-- ============ Narrative spine (main column, original width) ============ -->
      <div class="space-y-8 xl:flex-none xl:w-[48rem] xl:max-w-full">
        <!-- How AI Was Used -->
        <section class="rounded-xl border p-6 bg-surface border-border">
          <h2 class="text-lg font-semibold mb-4 text-text">
            How AI Was Used
          </h2>

          <div class="space-y-4">
            <!-- Code Generation -->
            <div class="flex gap-4">
              <div
                class="flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center bg-surface-alt text-primary"
              >
                <Code class="w-5 h-5" />
              </div>
              <div>
                <h3 class="font-medium text-text">
                  Code Generation
                </h3>
                <p class="text-sm mt-1 text-text-muted">
                  Vue components, JavaScript logic, and CSS styling were developed with
                  AI coding assistance<template v-if="assistantName"> from {{ assistantName }}</template>. A human reads,
                  tests, and owns every change.
                </p>
              </div>
            </div>

            <!-- Documentation -->
            <div class="flex gap-4">
              <div
                class="flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center bg-green-100 text-green-600 dark:bg-green-900/50 dark:text-green-400"
              >
                <FileText class="w-5 h-5" />
              </div>
              <div>
                <h3 class="font-medium text-text">
                  Documentation Drafts
                </h3>
                <p class="text-sm mt-1 text-text-muted">
                  Initial drafts of help text, guidance content, and technical documentation
                  were AI-assisted. A human read, checked, and owns all of it before it
                  shipped.
                </p>
              </div>
            </div>
          </div>
        </section>

        <!-- Human Oversight -->
        <section class="rounded-xl border p-6 bg-surface border-border">
          <h2 class="text-lg font-semibold mb-4 text-text">
            Human Oversight
          </h2>

          <div class="flex gap-4 mb-4">
            <div
              class="flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center bg-purple-100 text-purple-600 dark:bg-purple-900/50 dark:text-purple-400"
            >
              <Users class="w-5 h-5" />
            </div>
            <p class="text-sm text-text-secondary">
              A human reads, tests, and owns every change. That means:
            </p>
          </div>

          <ul class="space-y-2 ml-14 text-text-secondary">
            <li class="flex items-start gap-2 text-sm">
              <CheckCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500 dark:text-green-400"
              />
              <span><strong>Architecture decisions</strong> made by humans based on project requirements</span>
            </li>
            <li class="flex items-start gap-2 text-sm">
              <CheckCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500 dark:text-green-400"
              />
              <span><strong>Code review</strong> for security, correctness, and maintainability</span>
            </li>
            <li class="flex items-start gap-2 text-sm">
              <CheckCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500 dark:text-green-400"
              />
              <span><strong>Content verification</strong> against institutional policies and best practices</span>
            </li>
            <li class="flex items-start gap-2 text-sm">
              <CheckCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500 dark:text-green-400"
              />
              <span><strong>Testing</strong> to ensure functionality works as intended</span>
            </li>
            <li class="flex items-start gap-2 text-sm">
              <CheckCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500 dark:text-green-400"
              />
              <span><strong>Domain expertise</strong> from Research IT and compliance specialists</span>
            </li>
          </ul>
        </section>

        <!-- What AI Did NOT Do -->
        <section class="rounded-xl border p-6 bg-surface border-border">
          <h2 class="text-lg font-semibold mb-4 text-text">
            What AI Didn't Decide
          </h2>

          <ul class="space-y-2 text-text-secondary">
            <li class="flex items-start gap-2 text-sm">
              <AlertCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-500 dark:text-amber-400"
              />
              <span>AI drafted policy text, pricing, and tier descriptions. A human decided what ships, and owns it.</span>
            </li>
            <li class="flex items-start gap-2 text-sm">
              <AlertCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-500 dark:text-amber-400"
              />
              <span>Our checks have missed things. An October 2026 sweep found AI-drafted errors in retention rules and compliance wording. We fixed them, and we're saying so here.</span>
            </li>
            <li class="flex items-start gap-2 text-sm">
              <AlertCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-500 dark:text-amber-400"
              />
              <span>AI did not have access to sensitive institutional data or user information</span>
            </li>
            <li class="flex items-start gap-2 text-sm">
              <AlertCircle
                class="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-500 dark:text-amber-400"
              />
              <span>AI didn't make the final call on accuracy. A human did, and owns it.</span>
            </li>
          </ul>
        </section>

        <!-- Terms & Responsibilities — the full term bodies from config/legal.yaml
             (the footer shows only the short no-warranty line; this is where the
             fuller notices live, per the config's own surface notes) -->
        <section
          v-if="legalSections.length"
          class="rounded-xl border p-6 bg-surface border-border"
        >
          <h2 class="text-lg font-semibold mb-4 text-text">
            Terms &amp; Responsibilities
          </h2>
          <div class="space-y-5">
            <div v-for="section in legalSections" :key="section.heading">
              <h3 class="font-medium mb-1 text-text">
                {{ section.heading }}
              </h3>
              <div class="text-sm md-body text-text-secondary"
                v-html="renderMarkdown(section.body.trim())"
              ></div>
            </div>
          </div>
        </section>

        <!-- Report Issues / Feedback (footer "Share your feedback" links to #feedback) -->
        <section id="feedback" class="rounded-xl border p-6 bg-surface border-border scroll-mt-24">
          <h2 class="text-lg font-semibold mb-3 text-text">
            Found an Issue? Tell Us What You Think
          </h2>
          <p class="mb-4 text-text-secondary">
            If you notice errors, have concerns, or want to suggest improvements, please let us know.
            Your feedback helps us improve the tool for everyone.
          </p>
          <div class="flex flex-wrap gap-3">
            <a
              v-if="reportIssueUrl"
              :href="reportIssueUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors bg-surface-alt text-text-secondary hover:bg-border-strong"
            >
              Report on GitHub
              <ExternalLink class="w-4 h-4" />
            </a>
            <router-link
              v-if="primaryContact?.to"
              :to="primaryContact.to"
              class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors bg-indigo-600 text-white hover:bg-indigo-700 dark:hover:bg-indigo-500"
            >
              {{ primaryContact.label }}
            </router-link>
            <a
              v-else-if="primaryContact"
              :href="primaryContact.href"
              :target="primaryContact.external ? '_blank' : undefined"
              :rel="primaryContact.external ? 'noopener noreferrer' : undefined"
              class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors bg-indigo-600 text-white hover:bg-indigo-700 dark:hover:bg-indigo-500"
            >
              {{ primaryContact.label }}
              <ExternalLink v-if="primaryContact.external" class="w-4 h-4" />
            </a>
          </div>

          <!-- Quick feedback — same widget used across the app; renders only when
               meta.feedback.enabled is true -->
          <div class="mt-5 pt-5 border-t border-border">
            <PageFeedback variant="card" page-id="/about" prompt="Was this tool useful?" />
          </div>
        </section>
      </div>

      <!-- ============ Reference rail (fixed sidebar width, sticky on xl+) ============ -->
      <aside class="xl:flex-none xl:w-[24rem] space-y-6 mt-8 xl:mt-0 xl:sticky xl:top-24">
        <!-- Why This Page Exists -->
        <section class="rounded-xl border p-6 bg-surface border-border">
          <h2 class="text-lg font-semibold mb-3 text-text">
            Why This Page Exists
          </h2>
          <p class="mb-4 text-sm text-text-secondary">
            Research Data Planner includes guidance on responsible AI use for researchers. We believe
            it's essential to practice what we teach. This page documents our own AI usage so
            you can see how we apply the same principles we recommend to faculty.
          </p>
          <p class="text-sm text-text-secondary">
            Transparency about AI involvement builds trust and helps others make informed
            decisions about using AI-assisted tools.
          </p>
        </section>

        <!-- Our Principles -->
        <section
          class="rounded-xl border p-6 bg-indigo-50 border-indigo-200 dark:bg-indigo-900/30 dark:border-indigo-800"
        >
          <h2
            class="text-lg font-semibold mb-4 text-indigo-900 dark:text-indigo-200"
          >
            The Same Principles We Recommend
          </h2>

          <p
            class="mb-4 text-sm text-indigo-700 dark:text-indigo-300"
          >
            We followed the guidance we provide in our
            <router-link
              to="/ai"
              class="underline font-medium text-indigo-800 dark:text-indigo-200"
            >AI Guidance section</router-link>:
          </p>

          <div
            class="grid gap-3 text-sm text-indigo-700 dark:text-indigo-300"
          >
            <div class="flex items-center gap-2">
              <span class="font-semibold">1. Transparent Disclosure</span>
              <span class="opacity-75">- You're reading it</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="font-semibold">2. Human Oversight</span>
              <span class="opacity-75">- A human owns every change</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="font-semibold">3. Appropriate Use</span>
              <span class="opacity-75">- AI assisted coding, not decision-making</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="font-semibold">4. Continuous Verification</span>
              <span class="opacity-75">- Ongoing testing and user feedback</span>
            </div>
          </div>
        </section>

        <!-- Citation -->
        <section class="rounded-xl border p-6 bg-surface border-border">
          <h2 class="text-lg font-semibold mb-3 text-text">
            Citation
          </h2>
          <p class="mb-3 text-sm text-text-muted">
            If referencing this tool's development approach:
          </p>
          <div
            class="p-3 rounded-lg font-mono text-sm whitespace-pre-line bg-canvas text-text-secondary"
          >{{ citationText.trim() }}</div>
        </section>
      </aside>

    </div>
  </PageShell>
</template>
