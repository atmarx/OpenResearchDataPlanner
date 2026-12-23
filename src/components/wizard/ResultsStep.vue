<script setup>
import { computed, ref } from 'vue'
import { marked } from 'marked'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useDraftsStore } from '@/stores/draftsStore'
import { useWizard } from '@/composables/useWizard'
import { useDMPGenerator } from '@/composables/useDMPGenerator'
import { computeBudget, sessionPricingContext, sessionSoftwareLines } from '@/lib/pricing.js'
import { useCountUp } from '@/composables/useCountUp'
import { Download, FileText, Plus, ExternalLink, FileCode, Copy, Check } from 'lucide-vue-next'
import StartingPointNote from '@/components/StartingPointNote.vue'
import { startingPointMarkdown } from '@/lib/startingPoint'
import { sizingLabel } from '@/lib/serviceFamilies'
import PageFeedback from '@/components/feedback/PageFeedback.vue'
import ExplainerJit from '@/components/explainers/ExplainerJit.vue'

const configStore = useConfigStore()
const sessionStore = useSessionStore()
const draftsStore = useDraftsStore()
const wizard = useWizard()
const dmpGenerator = useDMPGenerator()

// Active tab
const activeTab = ref('budget')

// Copy state
const copied = ref(false)

// Costs flow through the shared pricing engine (src/lib/pricing.js) so the
// on-screen budget, the exported DMP, and the slate all agree. The old inline
// reimplementation here used flat-tier pricing and skipped free allocations on
// tiered services, so it could disagree with the numbers the user just saw.
//
// computeBudget adds what the slate export already carried and Results didn't:
// software licences over the grant and F&A (indirects) on everything that
// isn't fa_exempt. Same F&A base as the slate export, so the two agree.
const indirect = computed(() => configStore.config?.meta?.indirect_costs || null)
const costBreakdown = computed(() => computeBudget(
  sessionStore.session.selected_services,
  sessionSoftwareLines(
    sessionStore.session.selected_software,
    configStore.config?.software?.software || []
  ),
  {
    servicesBySlug: configStore.servicesBySlug,
    ...sessionPricingContext(sessionStore.session, configStore.config?.retention?.schedules),
    fandaRate: indirect.value?.default_rate ?? 0
  }
))

// "54% MTDC" — rate label + basis, for the F&A rows.
const fandaLabel = computed(() => {
  const ic = indirect.value
  if (!ic) return ''
  return [ic.rate_label || `${Math.round((ic.default_rate || 0) * 100)}%`, ic.rate_basis].filter(Boolean).join(' ')
})
const hasFanda = computed(() => costBreakdown.value.fanda.rate > 0)

// Software with a vendor-estimate range: listed, never summed.
const softwareRanges = computed(() =>
  costBreakdown.value.software.filter(sw => sw.annual === 0 && sw.costEstimate)
)
const softwareCosted = computed(() =>
  costBreakdown.value.software.filter(sw => sw.annual > 0)
)

// Rendered DMP HTML for the v-html preview — not sanitized. Service sections
// are Handlebars output (its {{ }} HTML-escapes session values); the header
// useDMPGenerator builds around them interpolates grant dates and flag labels
// raw, which only matters for a hand-edited imported session.
const dmpHtml = computed(() => {
  return marked(dmpGenerator.dmpContent.value)
})

// Format currency
// "2 x nimbus.m8 at $0.42/hr, 730 hr/mo" when a service's dollar budget was
// worked out from an hourly rate on the Estimate step; '' otherwise.
function sizingFor(serviceSlug) {
  return sizingLabel(sessionStore.session.selected_services.find(s => s.service_slug === serviceSlug)?.sizing)
}

function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(value)
}

// Count-up figures — the estimate payoff ticks up when it lands. Each snaps to
// the target when motion is off (opt-out or OS reduced-motion). The grand total
// leads; the three summary cards animate alongside.
const { display: grandDisplay } = useCountUp(() => costBreakdown.value.totalWithFanda)
// Cards match the table's "Direct costs" row: services + software licences.
const monthlyDirect = computed(() =>
  costBreakdown.value.monthlyTotal + costBreakdown.value.softwareTotal / costBreakdown.value.grantMonths
)
const grantDirect = computed(() => costBreakdown.value.grantTotal + costBreakdown.value.softwareTotal)
const { display: monthlyDisplay } = useCountUp(() => monthlyDirect.value)
const { display: grantDisplay } = useCountUp(() => grantDirect.value)
const { display: archiveDisplay } = useCountUp(() => costBreakdown.value.archiveTotal)

// Download the plan file, to open on another computer or share
function exportJSON() {
  draftsStore.download()
}

// Export budget as markdown
function exportBudget() {
  const gp = sessionStore.session.grant_period
  const grantPeriodStr = gp.start_date && gp.end_date
    ? `${gp.start_date} to ${gp.end_date} (${sessionStore.grantMonths} months)`
    : `${sessionStore.grantMonths} months (${(sessionStore.grantMonths / 12).toFixed(1)} years)`
  const lines = [
    '# Research Data Budget Estimate (draft)',
    '',
    startingPointMarkdown(configStore.config),
    '',
    `**Generated:** ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`,
    `**Institution:** ${configStore.config?.meta?.institution?.name}`,
    `**Template Version:** ${configStore.config?.meta?.version}`,
    '',
    '## Project Parameters',
    '',
    `- **Data Classification:** ${configStore.tiersBySlug[sessionStore.selectedTier]?.name}`,
    `- **Grant Period:** ${grantPeriodStr}`,
    `- **Retention Requirement:** ${sessionStore.session.retention.longest_years} years`,
    '',
    '## Cost Summary',
    '',
    '| Service | Monthly | Grant Period | Archive |',
    '|---------|---------|--------------|---------|'
  ]

  const b = costBreakdown.value
  for (const service of b.byService) {
    const sized = [sizingFor(service.service_slug), service.oneTime > 0 ? 'charged once' : null].filter(Boolean).join('; ')
    lines.push(`| ${service.name}${sized ? ` (${sized})` : ''} | ${formatCurrency(service.monthly)} | ${formatCurrency(service.grant)} | ${service.archive > 0 ? formatCurrency(service.archive) : '—'} |`)
  }
  for (const sw of softwareCosted.value) {
    lines.push(`| ${sw.id} (software licence) | ${formatCurrency(sw.annual / 12)} | ${formatCurrency(sw.grant)} | — |`)
  }

  lines.push(`| **Direct costs** | **${formatCurrency(monthlyDirect.value)}** | **${formatCurrency(grantDirect.value)}** | **${formatCurrency(b.archiveTotal)}** |`)
  lines.push('')
  if (softwareRanges.value.length) {
    lines.push('Software priced by vendor estimate (not totalled): ' +
      softwareRanges.value.map(sw => `${sw.id} ${sw.costEstimate}/${sw.costPeriod || 'yr'}`).join('; '))
    lines.push('')
  }
  lines.push(`**Direct costs (grant + archive${b.softwareTotal > 0 ? ' + software' : ''}):** ${formatCurrency(b.directTotal)}`)
  if (hasFanda.value) {
    lines.push(`**F&A (${fandaLabel.value}):** ${formatCurrency(b.fanda.amount)}` +
      (b.fanda.exempt > 0 ? ` — not charged on ${formatCurrency(b.fanda.exempt)} of F&A-exempt services` : ''))
    lines.push(`**Total with F&A:** ${formatCurrency(b.totalWithFanda)}`)
  }
  lines.push('')
  lines.push('---')
  lines.push('*' + (configStore.config?.meta?.cost_disclaimer?.long || 'Planning estimate, not a quote. Prices are subject to change.') + ' Generated using Research Data Planner.*')

  downloadFile(lines.join('\n'), 'budget-estimate.md', 'text/markdown')
}

// Export DMP as markdown
function exportDMP() {
  downloadFile(dmpGenerator.dmpContent.value, 'data-management-plan.md', 'text/markdown')
}

// Copy DMP to clipboard
async function copyDMP() {
  try {
    await navigator.clipboard.writeText(dmpGenerator.dmpContent.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch (e) {
    console.error('Failed to copy:', e)
  }
}

// Download helper
function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

</script>

<template>
  <div class="p-8">
    <div class="mb-6 flex items-start justify-between">
      <div>
        <h2
          class="text-2xl font-bold mb-2 flex items-center gap-2 text-text"
        >
          <FileText class="w-7 h-7 text-primary" />
          Your draft is ready to talk through
        </h2>
        <p class="text-text-secondary">
          A draft cost estimate and data management plan, built from your answers.
        </p>
      </div>
    </div>

    <!-- The message every output carries: this starts a conversation with
         research IT support; it isn't the finished plan. -->
    <StartingPointNote variant="panel" class="mb-6" />

    <!-- Tab navigation -->
    <div class="border-b mb-6 border-border">
      <nav class="flex gap-4" aria-label="Results tabs">
        <button
          @click="activeTab = 'budget'"
          class="py-3 px-1 border-b-2 font-medium text-sm transition-colors"
          :class="activeTab === 'budget'
            ? 'border-primary text-primary'
            : 'border-transparent text-text-muted hover:text-text hover:border-border-strong'"
        >
          Budget Estimate
        </button>
        <button
          @click="activeTab = 'dmp'"
          class="py-3 px-1 border-b-2 font-medium text-sm transition-colors"
          :class="activeTab === 'dmp'
            ? 'border-primary text-primary'
            : 'border-transparent text-text-muted hover:text-text hover:border-border-strong'"
        >
          Data Management Plan
        </button>
      </nav>
    </div>

    <!-- Budget Tab -->
    <div v-show="activeTab === 'budget'">
      <!-- Summary cards -->
      <div class="grid gap-4 md:grid-cols-3 mb-8">
        <div class="rounded-lg p-4 bg-surface-alt">
          <p class="text-sm text-primary font-medium">Monthly Cost</p>
          <p class="text-2xl font-bold text-text tabular-nums">
            {{ formatCurrency(monthlyDisplay) }}
          </p>
        </div>
        <div class="rounded-lg p-4 bg-green-50 dark:bg-green-900/30">
          <p class="text-sm text-green-500 font-medium">Grant Period ({{ costBreakdown.grantMonths }} mo)</p>
          <p class="text-2xl font-bold text-green-900 dark:text-green-200 tabular-nums">
            {{ formatCurrency(grantDisplay) }}
          </p>
        </div>
        <div class="rounded-lg p-4 bg-purple-50 dark:bg-purple-900/30">
          <p class="text-sm text-purple-500 font-medium">
            Archive ({{ costBreakdown.archiveYears.toFixed(1) }} yr)
          </p>
          <p class="text-2xl font-bold text-purple-900 dark:text-purple-200 tabular-nums">
            {{ formatCurrency(archiveDisplay) }}
          </p>
          <!-- Answers "why does storage after the grant carry F&A?" before it's
               asked: federal awards only pay costs incurred during the award
               (NIH DMS: NOT-OD-21-015), so the archive is prepaid — a direct
               cost like any other, F&A-bearing unless the archive service is
               fa_exempt. -->
          <p
            v-if="costBreakdown.archiveTotal > 0"
            class="mt-1 text-xs text-purple-700 dark:text-purple-300"
          >
            Prepaid from the grant before it closes<template
              v-if="hasFanda && costBreakdown.fanda.archiveBase > 0"
            > — so it carries F&amp;A like any other direct cost</template>.
          </p>
        </div>
      </div>

      <!-- Grand total — the payoff. Larger, accent-colored, tabular so the
           count-up digits don't jitter the layout as they tick. -->
      <div class="bg-canvas text-text rounded-lg p-6 mb-8">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-text-muted">
              {{ hasFanda ? 'Total with F&A' : 'Grand Total (Grant + Archive)' }}
            </p>
            <p class="text-4xl sm:text-5xl font-bold text-primary tabular-nums">
              {{ formatCurrency(grandDisplay) }}
            </p>
            <p v-if="hasFanda" class="mt-1 text-sm text-text-muted tabular-nums">
              {{ formatCurrency(costBreakdown.directTotal) }} direct
              + {{ formatCurrency(costBreakdown.fanda.amount) }} F&amp;A ({{ fandaLabel }})
            </p>
          </div>
          <div class="text-right text-sm text-text-muted">
            <p>{{ configStore.tiersBySlug[sessionStore.selectedTier]?.name }}</p>
            <p>{{ sessionStore.grantMonths }} month grant</p>
            <p>{{ sessionStore.session.retention.longest_years }} year retention</p>
          </div>
        </div>
        <!-- JIT explainer nudge (config/explainers.yaml — jit.anchors: tier-cost) -->
        <div class="mt-3">
          <ExplainerJit anchor="tier-cost" />
        </div>
      </div>

      <!-- Cost breakdown table -->
      <div class="mb-8">
        <h3
          class="text-lg font-semibold mb-4 text-text"
        >Cost Breakdown by Service</h3>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-border">
                <th
                  class="text-left py-3 px-4 font-medium text-text-secondary"
                >Service</th>
                <th
                  class="text-right py-3 px-4 font-medium text-text-secondary"
                >Monthly</th>
                <th
                  class="text-right py-3 px-4 font-medium text-text-secondary"
                >Grant Period</th>
                <th
                  class="text-right py-3 px-4 font-medium text-text-secondary"
                >Archive</th>
                <th
                  class="text-right py-3 px-4 font-medium text-text-secondary"
                >Total</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="service in costBreakdown.byService"
                :key="service.service_slug"
                class="border-b border-border"
              >
                <td class="py-3 px-4 text-text">
                  {{ service.name }}
                  <span v-if="sizingFor(service.service_slug)" class="block text-xs text-text-muted">
                    Budgeted as {{ sizingFor(service.service_slug) }}
                  </span>
                  <span v-if="service.oneTime > 0" class="block text-xs text-text-muted">
                    Charged once; the monthly figure spreads it over the grant
                  </span>
                </td>
                <td
                  class="py-3 px-4 text-right text-text-secondary"
                >{{ formatCurrency(service.monthly) }}</td>
                <td
                  class="py-3 px-4 text-right text-text-secondary"
                >{{ formatCurrency(service.grant) }}</td>
                <td
                  class="py-3 px-4 text-right text-text-secondary"
                >
                  {{ service.archive > 0 ? formatCurrency(service.archive) : '—' }}
                </td>
                <td
                  class="py-3 px-4 text-right font-medium text-text"
                >
                  {{ formatCurrency(service.grant + service.archive) }}
                </td>
              </tr>
              <!-- Software licences (numeric seat prices), over the grant -->
              <tr
                v-for="sw in softwareCosted"
                :key="'sw-' + sw.id"
                class="border-b border-border"
              >
                <td class="py-3 px-4 text-text">
                  {{ sw.id }} <span class="text-xs text-text-muted">software licence</span>
                </td>
                <td class="py-3 px-4 text-right text-text-secondary">{{ formatCurrency(sw.annual / 12) }}</td>
                <td class="py-3 px-4 text-right text-text-secondary">{{ formatCurrency(sw.grant) }}</td>
                <td class="py-3 px-4 text-right text-text-secondary">—</td>
                <td class="py-3 px-4 text-right font-medium text-text">{{ formatCurrency(sw.grant) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="bg-surface-alt">
                <td
                  class="py-3 px-4 font-semibold text-text"
                >{{ hasFanda ? 'Direct costs' : 'Total' }}</td>
                <td
                  class="py-3 px-4 text-right font-semibold text-text"
                >
                  {{ formatCurrency(monthlyDirect) }}
                </td>
                <td
                  class="py-3 px-4 text-right font-semibold text-text"
                >
                  {{ formatCurrency(grantDirect) }}
                </td>
                <td
                  class="py-3 px-4 text-right font-semibold text-text"
                >
                  {{ formatCurrency(costBreakdown.archiveTotal) }}
                </td>
                <td
                  class="py-3 px-4 text-right font-semibold text-text"
                >
                  {{ formatCurrency(costBreakdown.directTotal) }}
                </td>
              </tr>
              <tr v-if="hasFanda" class="bg-surface-alt">
                <td colspan="4" class="py-2 px-4 text-text-secondary">
                  F&amp;A ({{ fandaLabel }})
                  <span v-if="costBreakdown.fanda.exempt > 0" class="text-xs text-text-muted">
                    — not charged on {{ formatCurrency(costBreakdown.fanda.exempt) }} of F&amp;A-exempt services
                  </span>
                </td>
                <td class="py-2 px-4 text-right text-text-secondary">
                  {{ formatCurrency(costBreakdown.fanda.amount) }}
                </td>
              </tr>
              <tr v-if="hasFanda" class="bg-surface-alt">
                <td colspan="4" class="py-3 px-4 font-semibold text-text">Total with F&amp;A</td>
                <td class="py-3 px-4 text-right font-semibold text-text">
                  {{ formatCurrency(costBreakdown.totalWithFanda) }}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <p v-if="softwareRanges.length" class="-mt-4 mb-8 text-sm text-text-muted">
        Software priced by vendor estimate, not included in the totals:
        <span v-for="(sw, i) in softwareRanges" :key="'swr-' + sw.id">
          {{ sw.id }} {{ sw.costEstimate }}/{{ sw.costPeriod || 'yr' }}<span v-if="i < softwareRanges.length - 1">; </span>
        </span>
      </p>

      <!-- Export buttons -->
      <div class="flex flex-wrap gap-4 mb-8">
        <button
          @click="exportBudget"
          class="inline-flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-md hover:bg-primary-dark"
        >
          <Download class="w-4 h-4" />
          Export Budget (Markdown)
        </button>
        <button
          @click="exportJSON"
          class="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary rounded-md hover:bg-primary/20"
        >
          <FileText class="w-4 h-4" />
          Download plan file
        </button>
      </div>
    </div>

    <!-- DMP Tab -->
    <div v-show="activeTab === 'dmp'">
      <!-- DMP info -->
      <div class="rounded-lg p-4 mb-6 bg-surface-alt">
        <p class="text-sm text-text-secondary">
          <strong>Data Management Plan</strong> - This document describes how your research data will be stored,
          protected, and retained. It is a draft: review it with your research IT support and your grants office, then adapt it for your proposal.
        </p>
      </div>

      <!-- DMP content -->
      <div class="border rounded-lg mb-6 border-border">
        <div
          class="flex items-center justify-between px-4 py-2 border-b bg-surface-alt border-border"
        >
          <span
            class="text-sm font-medium text-text-secondary"
          >Preview</span>
          <div class="flex gap-2">
            <button
              @click="copyDMP"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors text-text-secondary hover:text-text hover:bg-surface-alt"
            >
              <component :is="copied ? Check : Copy" class="w-4 h-4" />
              {{ copied ? 'Copied!' : 'Copy' }}
            </button>
            <button
              @click="exportDMP"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm bg-primary text-on-primary rounded-md hover:bg-primary-dark transition-colors"
            >
              <Download class="w-4 h-4" />
              Download
            </button>
          </div>
        </div>
        <div
          class="p-6 prose prose-sm max-w-none overflow-auto max-h-[60vh] dark:prose-invert"
          v-html="dmpHtml"
        />
      </div>

      <!-- Services without templates warning -->
      <div
        v-if="dmpGenerator.servicesWithoutTemplates.value.length > 0"
        class="rounded-lg p-4 mb-6 bg-yellow-50 dark:bg-yellow-900/30"
      >
        <p class="text-sm text-yellow-800 dark:text-yellow-200">
          <strong>Note:</strong> Some services do not have DMP templates and are not included above:
          {{ dmpGenerator.servicesWithoutTemplates.value.map(s => configStore.servicesBySlug[s.service_slug]?.name).join(', ') }}
        </p>
      </div>
    </div>

    <!-- Disclaimer and contact (shown on both tabs) -->
    <div class="rounded-lg p-4 mb-6 bg-yellow-50 dark:bg-yellow-900/30">
      <p class="text-sm text-yellow-800 dark:text-yellow-200">
        <strong>Note:</strong> {{ configStore.config?.meta?.cost_disclaimer?.long || 'This is a planning estimate, not a quote. Prices are subject to change.' }}
        Please consult with
        <a
          :href="(configStore.config?.meta?.contact?.primary?.type === 'email' ? 'mailto:' : '') + configStore.config?.meta?.contact?.primary?.value"
          class="text-primary hover:underline"
        >
          {{ configStore.config?.meta?.contact?.primary?.label || configStore.config?.meta?.contact?.primary?.value }}
        </a>
        for final budget approval.
      </p>
    </div>

    <!-- Feedback -->
    <PageFeedback
      page-id="wizard-complete"
      prompt="Was the Research Data Planner helpful for your grant planning?"
      :metadata="{ tier: sessionStore.session?.selected_tier }"
    />

    <!-- Actions -->
    <div
      class="flex items-center justify-between pt-4 border-t border-border"
    >
      <button
        @click="draftsStore.startNew()"
        class="inline-flex items-center gap-2 px-4 py-2 text-text-muted hover:text-text"
      >
        <Plus class="w-4 h-4" />
        Start a new plan
      </button>

      <a
        v-if="configStore.config?.meta?.contact?.consultation_url"
        :href="configStore.config.meta.contact.consultation_url"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700"
      >
        Schedule Consultation
        <ExternalLink class="w-4 h-4" />
      </a>
    </div>
  </div>
</template>

<style scoped>
/* Tailwind v4 compiles each scoped <style> in isolation; @reference pulls in the
   app's @theme tokens (text-text, border-border, ...) so @apply can resolve them
   without re-emitting the whole stylesheet. */
@reference "../../assets/styles/main.css";

/* Prose styling for markdown content */
.prose h1 { @apply text-2xl font-bold text-text mb-4 mt-0; }
.prose h2 { @apply text-xl font-semibold text-text mb-3 mt-6; }
.prose h3 { @apply text-lg font-semibold text-text mb-2 mt-4; }
.prose h4 { @apply text-base font-semibold text-text mb-2 mt-3; }
.prose p { @apply text-text-secondary mb-3; }
.prose ul { @apply list-disc list-inside mb-3 text-text-secondary; }
.prose ol { @apply list-decimal list-inside mb-3 text-text-secondary; }
.prose li { @apply mb-1; }
.prose strong { @apply font-semibold text-text; }
.prose hr { @apply my-6 border-border; }
.prose a { @apply text-primary hover:underline; }
</style>
