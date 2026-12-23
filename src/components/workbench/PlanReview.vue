<script setup>
import { ref, computed, watch } from 'vue'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import { useConfigStore } from '@/stores/configStore'
import { usePdfExport } from '@/composables/usePdfExport'
import { reviewPlan, reviewReply, formatMoney } from '@/lib/planReview'
import { startingPoint } from '@/lib/startingPoint'
import { renderMarkdown } from '@/lib/markdown'
import {
  User,
  Mail,
  Building,
  Calendar,
  FileText,
  MessageSquare,
  Check,
  AlertTriangle,
  Clock,
  ChevronDown,
  ChevronUp,
  Trash2,
  Download,
  FileCheck,
  CheckCircle2,
  XCircle,
  Info,
  Copy,
  ExternalLink,
  MessagesSquare,
  ListChecks
} from 'lucide-vue-next'

const workbenchStore = useWorkbenchStore()
const configStore = useConfigStore()
const { downloadApprovalPdf } = usePdfExport()

const plan = computed(() => workbenchStore.activePlan)
const slate = computed(() => plan.value?.data?.slate || {})
const contact = computed(() => plan.value?.data?.contact || null)

// Track which items are expanded
const expandedItems = ref(new Set())

// Item notes being edited
const editingNotes = ref({})

function toggleItem(itemId) {
  if (expandedItems.value.has(itemId)) {
    expandedItems.value.delete(itemId)
  } else {
    expandedItems.value.add(itemId)
  }
}

function getServiceName(serviceSlug) {
  return configStore.servicesBySlug[serviceSlug]?.name || serviceSlug
}

const formatCurrency = formatMoney

// What the app can check before the reviewer reads a line: tier fit per
// service, catalog and price drift, the tier's approval path.  Recomputed
// whenever the plan (or its statuses and notes) changes.
const review = computed(() => (plan.value ? reviewPlan(plan.value.data, configStore.config) : null))
const itemInfo = computed(() => Object.fromEntries((review.value?.items || []).map(i => [i.id, i])))
const told = computed(() => startingPoint(configStore.config).short)

const LEVEL = {
  block: { icon: XCircle, text: 'text-red-600 dark:text-red-400', chip: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300' },
  warn: { icon: AlertTriangle, text: 'text-amber-600 dark:text-amber-400', chip: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300' },
  info: { icon: Info, text: 'text-text-muted', chip: 'bg-surface-alt text-text-secondary' },
  ok: { icon: CheckCircle2, text: 'text-green-600 dark:text-green-400', chip: 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300' }
}
const level = l => LEVEL[l] || LEVEL.info

// The reviewer's reply, as text for an email.  The planner can't open a
// reviewed file yet, so this is how notes reach the researcher.
const reply = computed(() => (plan.value ? reviewReply(plan.value, configStore.config, { staffName: workbenchStore.staffName }) : ''))
const replyCopied = ref(false)
async function copyReply() {
  try {
    await navigator.clipboard.writeText(reply.value)
    replyCopied.value = true
    setTimeout(() => { replyCopied.value = false }, 2000)
  } catch {
    replyCopied.value = false
  }
}
watch(() => plan.value?.id, () => { replyCopied.value = false; expandedItems.value = new Set() })

function formatDate(iso) {
  if (!iso) return 'N/A'
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
}

// Item status management. Items are mutated in place: they're the store's own
// reactive objects (activePlan → plans[]), so edits render live and
// savePlans() persists the whole plan list to localStorage. The it* fields ride
// along in the round-trip export back to the researcher.
function getItemStatus(item) {
  return item.itStatus || 'pending'
}

function setItemStatus(item, status) {
  // Update item in the plan data
  item.itStatus = status
  item.itReviewedAt = new Date().toISOString()
  item.itReviewedBy = workbenchStore.staffName
  workbenchStore.savePlans()
}

function saveItemNotes(item) {
  const notes = editingNotes.value[item.id]
  if (notes !== undefined) {
    item.itNotes = notes || null
    item.itReviewedAt = new Date().toISOString()
    item.itReviewedBy = workbenchStore.staffName
    delete editingNotes.value[item.id]
    workbenchStore.savePlans()
  }
}

function startEditingNotes(item) {
  editingNotes.value[item.id] = item.itNotes || ''
}

function cancelEditingNotes(item) {
  delete editingNotes.value[item.id]
}

// Plan-level actions
function updatePlanStatus(status) {
  if (plan.value) {
    workbenchStore.updatePlanStatus(plan.value.id, status)
  }
}

function removePlan() {
  if (plan.value && confirm(`Remove "${plan.value.projectName}" from the workbench?`)) {
    workbenchStore.removePlan(plan.value.id)
  }
}

// Export for round-trip
const showExportModal = ref(false)
const exportNote = ref('')

function openExportModal() {
  exportNote.value = getDefaultExportNote()
  showExportModal.value = true
}

function getDefaultExportNote() {
  const status = plan.value?.status
  if (status === 'approved') return 'Plan approved, ready for provisioning'
  if (status === 'needs_revision') return 'Please review IT comments and resubmit'
  return 'Support review completed'
}

function handleExport() {
  if (plan.value) {
    workbenchStore.downloadPlanJSON(plan.value.id, exportNote.value || 'Support review')
    showExportModal.value = false
  }
}

// PDF generation for approved plans
const isGeneratingPdf = ref(false)

async function handleDownloadPdf() {
  if (plan.value && !isGeneratingPdf.value) {
    isGeneratingPdf.value = true
    try {
      await downloadApprovalPdf(plan.value, {
        approvedBy: workbenchStore.staffName
      })
    } finally {
      isGeneratingPdf.value = false
    }
  }
}

// Calculate review progress
const reviewProgress = computed(() => {
  const items = slate.value.items || []
  if (items.length === 0) return { reviewed: 0, total: 0, percent: 0 }

  const reviewed = items.filter(i => i.itStatus && i.itStatus !== 'pending').length
  return {
    reviewed,
    total: items.length,
    percent: Math.round((reviewed / items.length) * 100)
  }
})

// PER-ITEM review states. Distinct from the plan-level status vocabulary
// (pending_review / needs_revision / approved) set by the Plan Status buttons.
const statusOptions = [
  { value: 'pending', label: 'Pending', icon: Clock, color: 'gray' },
  { value: 'approved', label: 'Approved', icon: Check, color: 'green' },
  { value: 'needs_info', label: 'Needs Info', icon: MessageSquare, color: 'yellow' },
  { value: 'flagged', label: 'Flagged', icon: AlertTriangle, color: 'red' }
]

const PLAN_STATUS_LABEL = { pending_review: 'Pending Review', in_review: 'In Review', needs_revision: 'Needs Revision', approved: 'Approved' }

function getStatusOption(status) {
  return statusOptions.find(o => o.value === status) || statusOptions[0]
}

function getStatusClasses(status) {
  const option = getStatusOption(status)
  const colors = {
    gray: 'bg-surface-alt text-text-secondary',
    green: 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300',
    yellow: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300',
    red: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300'
  }
  return colors[option.color]
}
</script>

<template>
  <div v-if="plan && review" class="space-y-6">
    <!-- Plan header -->
    <div class="rounded-lg border p-5 bg-surface border-border">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <h2 class="text-xl font-semibold text-text break-words">{{ plan.projectName }}</h2>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <span
              v-if="review.tier"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-sm bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300"
            >
              {{ review.tierLabel }} data
            </span>
            <span
              v-else
              class="inline-flex items-center px-2.5 py-1 rounded-full text-sm bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
            >
              No data tier given
            </span>
            <span
              v-if="plan.data?.sample"
              class="inline-flex items-center px-2.5 py-1 rounded-full text-sm bg-surface-alt text-text-secondary border border-border"
            >
              Sample plan, not a real request
            </span>
          </div>
        </div>
        <button
          @click="removePlan"
          class="p-2 rounded-lg transition-colors text-text-muted hover:text-red-500 hover:bg-surface-alt"
          title="Remove from workbench"
          aria-label="Remove this plan from the workbench"
        >
          <Trash2 class="w-4 h-4" />
        </button>
      </div>

      <!-- Who sent it -->
      <div
        v-if="contact"
        class="mt-4 pt-4 border-t flex flex-wrap gap-x-4 gap-y-2 text-sm border-border text-text-secondary"
      >
        <div v-if="contact.name" class="flex items-center gap-1.5"><User class="w-4 h-4" />{{ contact.name }}</div>
        <div v-if="contact.email" class="flex items-center gap-1.5">
          <Mail class="w-4 h-4" />
          <a :href="`mailto:${contact.email}`" class="hover:underline text-primary">{{ contact.email }}</a>
        </div>
        <div v-if="contact.department" class="flex items-center gap-1.5"><Building class="w-4 h-4" />{{ contact.department }}</div>
      </div>

      <!-- What they told the planner -->
      <dl class="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-muted">
        <div class="flex items-center gap-1"><Calendar class="w-3 h-3" /><dt>Exported</dt><dd>{{ formatDate(plan.data?.exported_at) }}</dd></div>
        <div class="flex items-center gap-1"><Clock class="w-3 h-3" /><dt>Imported</dt><dd>{{ formatDate(plan.importedAt) }}</dd></div>
        <div v-if="review.context.grantPeriod" class="flex items-center gap-1"><dt>Grant period</dt><dd class="text-text-secondary">{{ review.context.grantPeriod }}</dd></div>
        <div v-if="review.context.retentionYears != null" class="flex items-center gap-1"><dt>Keep data</dt><dd class="text-text-secondary">{{ review.context.retentionYears }} yr after the grant</dd></div>
        <div v-if="review.context.flags.length" class="flex items-center gap-1"><dt>Flags</dt><dd class="text-text-secondary uppercase">{{ review.context.flags.join(', ') }}</dd></div>
      </dl>

      <div v-if="plan.data?.final_notes" class="mt-4 pt-4 border-t border-border">
        <div class="flex items-center gap-2 mb-2 text-sm font-medium text-text-secondary">
          <FileText class="w-4 h-4" />
          Researcher's note
        </div>
        <p class="text-sm whitespace-pre-wrap text-text-secondary">{{ plan.data.final_notes }}</p>
      </div>

      <!-- The frame: this is a first draft, and the researcher was told so -->
      <p class="mt-4 pt-4 border-t border-border flex items-start gap-2 text-xs text-text-muted">
        <MessagesSquare class="mt-0.5 w-3.5 h-3.5 flex-none" aria-hidden="true" />
        <span>This is the researcher's first draft.  The planner told them: “{{ told }}”</span>
      </p>
    </div>

    <!-- What the app checked -->
    <section class="rounded-lg border p-5 bg-surface border-border" aria-labelledby="wb-checked">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="wb-checked" class="flex items-center gap-2 font-semibold text-text">
          <ListChecks class="w-4 h-4 text-primary" aria-hidden="true" />
          Checked against today's catalog
        </h3>
        <p class="text-xs text-text-muted">The checks point at what to talk about.  The decision is yours.</p>
      </div>
      <ul class="mt-3 space-y-2">
        <li v-for="(f, i) in review.findings" :key="i" class="flex items-start gap-2 text-sm">
          <component :is="level(f.level).icon" class="mt-0.5 w-4 h-4 flex-none" :class="level(f.level).text" aria-hidden="true" />
          <span class="text-text-secondary">{{ f.text }}</span>
        </li>
        <li v-if="!review.findings.length" class="text-sm text-text-muted">This plan has no services to check.</li>
      </ul>
    </section>

    <!-- Review progress -->
    <div class="rounded-lg border p-4 bg-surface border-border">
      <div class="flex items-center justify-between mb-2">
        <span class="text-sm font-medium text-text-secondary">Your review</span>
        <span class="text-sm text-text-muted">{{ reviewProgress.reviewed }} of {{ reviewProgress.total }} services</span>
      </div>
      <div class="h-2 rounded-full overflow-hidden bg-border">
        <div class="h-full bg-green-500 transition-all" :style="{ width: `${reviewProgress.percent}%` }" />
      </div>
    </div>

    <!-- Requested services -->
    <div class="space-y-3">
      <h3 class="text-sm font-medium text-text-secondary">Requested services ({{ slate.items?.length || 0 }})</h3>

      <div
        v-for="item in slate.items || []"
        :key="item.id"
        class="rounded-lg border overflow-hidden bg-surface border-border"
      >
        <button
          class="w-full p-4 text-left transition-colors hover:bg-surface-alt"
          :aria-expanded="expandedItems.has(item.id)"
          @click="toggleItem(item.id)"
        >
          <div class="flex items-start gap-3">
            <component
              :is="expandedItems.has(item.id) ? ChevronUp : ChevronDown"
              class="w-4 h-4 mt-1 flex-none text-text-muted"
            />
            <div class="flex-1 min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium text-text">{{ itemInfo[item.id]?.name || getServiceName(item.service) }}</span>
                <span class="px-2 py-0.5 text-xs rounded-full" :class="level(itemInfo[item.id]?.verdict.level).chip">
                  {{ itemInfo[item.id]?.verdict.label }}
                </span>
                <span class="px-2 py-0.5 text-xs rounded-full" :class="getStatusClasses(getItemStatus(item))">
                  You: {{ getStatusOption(getItemStatus(item)).label }}
                </span>
              </div>
              <div class="mt-1 text-sm text-text-muted">
                {{ itemInfo[item.id]?.quantityLabel }}
                <template v-if="itemInfo[item.id]?.sizingLabel"> · budgeted as {{ itemInfo[item.id].sizingLabel }}</template>
              </div>
            </div>
            <div class="text-right flex-none">
              <template v-if="item.oneTimeEstimate > 0">
                <div class="font-medium text-text">{{ formatCurrency(item.oneTimeEstimate) }} once</div>
                <div class="text-xs text-text-muted">{{ formatCurrency(item.annualEstimate) }}/yr over the grant</div>
              </template>
              <template v-else>
                <div class="font-medium text-text">{{ formatCurrency(item.annualEstimate) }}/yr</div>
                <div class="text-xs text-text-muted">{{ formatCurrency(item.monthlyEstimate) }}/mo</div>
              </template>
            </div>
          </div>
        </button>

        <div v-if="expandedItems.has(item.id)" class="px-4 pb-4 pt-3 border-t border-border space-y-4">
          <!-- What the check found for this service -->
          <div class="text-sm">
            <div class="flex items-start gap-2">
              <component :is="level(itemInfo[item.id]?.verdict.level).icon" class="mt-0.5 w-4 h-4 flex-none" :class="level(itemInfo[item.id]?.verdict.level).text" aria-hidden="true" />
              <div class="text-text-secondary">
                <template v-if="review.tier && itemInfo[item.id]?.known">
                  {{ itemInfo[item.id].verdict.label }} for {{ review.tierLabel }} data.
                </template>
                <template v-else>{{ itemInfo[item.id]?.verdict.label }}.</template>
                <!-- The mapping's notes are Markdown from the school's own config -->
                <div
                  v-if="itemInfo[item.id]?.verdict.notes"
                  class="md-body mt-1 text-text-muted"
                  v-html="renderMarkdown(String(itemInfo[item.id].verdict.notes).trim())"
                />
                <span v-if="itemInfo[item.id]?.priceChanged" class="block mt-0.5 text-text-muted">
                  Today's price for this amount: {{ formatCurrency(itemInfo[item.id].priceNow.annual) }}/yr.
                </span>
              </div>
            </div>
            <a
              v-if="itemInfo[item.id]?.documentationUrl"
              :href="itemInfo[item.id].documentationUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="mt-2 inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              Service page <ExternalLink class="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>

          <div v-if="item.notes">
            <div class="text-xs font-medium mb-1 text-text-muted">Researcher's note</div>
            <p class="text-sm p-3 rounded-lg bg-surface-alt text-text-secondary">{{ item.notes }}</p>
          </div>

          <div v-if="item.fromCalculator" class="text-xs text-text-muted">
            Sized with the {{ item.fromCalculator }} calculator
          </div>

          <!-- The reviewer's call -->
          <div>
            <div class="text-xs font-medium mb-2 text-text-muted">Your call</div>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="option in statusOptions"
                :key="option.value"
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors"
                :class="getItemStatus(item) === option.value
                  ? getStatusClasses(option.value)
                  : 'bg-primary/10 text-primary hover:bg-primary/20'"
                :aria-pressed="getItemStatus(item) === option.value"
                @click="setItemStatus(item, option.value)"
              >
                <component :is="option.icon" class="w-3.5 h-3.5" />
                {{ option.label }}
              </button>
            </div>
          </div>

          <div>
            <div class="text-xs font-medium mb-2 text-text-muted">Your note to the researcher</div>
            <div v-if="editingNotes[item.id] !== undefined">
              <textarea
                v-model="editingNotes[item.id]"
                rows="3"
                placeholder="What should they know or change?"
                class="w-full px-3 py-2 rounded-lg border text-sm resize-none bg-surface border-border-strong text-text placeholder-text-muted"
              />
              <div class="flex gap-2 mt-2">
                <button class="px-3 py-1.5 rounded-lg text-sm bg-primary text-on-primary hover:opacity-90" @click="saveItemNotes(item)">Save</button>
                <button class="px-3 py-1.5 rounded-lg text-sm transition-colors bg-primary/10 text-primary hover:bg-primary/20" @click="cancelEditingNotes(item)">Cancel</button>
              </div>
            </div>
            <div v-else>
              <p v-if="item.itNotes" class="text-sm p-3 rounded-lg mb-2 bg-surface-alt text-primary">{{ item.itNotes }}</p>
              <button class="text-sm text-primary hover:underline" @click="startEditingNotes(item)">
                {{ item.itNotes ? 'Edit note' : 'Add a note' }}
              </button>
            </div>
            <p v-if="item.itReviewedBy" class="mt-3 text-xs text-text-muted">
              Last reviewed by {{ item.itReviewedBy }} on {{ formatDate(item.itReviewedAt) }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- Software -->
    <div v-if="review.software.length" class="rounded-lg border p-4 bg-surface border-border">
      <h3 class="text-sm font-medium mb-3 text-text-secondary">Software ({{ review.software.length }})</h3>
      <ul class="divide-y divide-border">
        <li v-for="sw in review.software" :key="sw.id" class="py-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
          <span class="font-medium text-text">{{ sw.name }}</span>
          <span class="text-text-muted">{{ sw.cost }}</span>
          <span v-if="sw.note" class="basis-full text-xs text-text-muted">{{ sw.note }}</span>
        </li>
      </ul>
    </div>

    <!-- Cost summary -->
    <div class="rounded-lg border p-4 bg-surface border-border">
      <h3 class="text-sm font-medium mb-3 text-text-secondary">What the researcher was quoted as an estimate</h3>
      <dl class="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div>
          <dt class="text-xs text-text-muted">Monthly</dt>
          <dd class="text-lg font-semibold text-text">{{ formatCurrency(review.totals.monthly) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-text-muted">Annual (direct)</dt>
          <dd class="text-lg font-semibold text-text">{{ formatCurrency(review.totals.annual) }}</dd>
        </div>
        <div v-if="review.totals.fandaAnnual != null">
          <dt class="text-xs text-text-muted">F&amp;A ({{ review.totals.fandaLabel }})</dt>
          <dd class="text-lg font-semibold text-text">{{ formatCurrency(review.totals.fandaAnnual) }}</dd>
        </div>
        <div v-if="review.totals.totalAnnualWithFanda != null">
          <dt class="text-xs text-text-muted">Annual with F&amp;A</dt>
          <dd class="text-lg font-semibold text-text">{{ formatCurrency(review.totals.totalAnnualWithFanda) }}</dd>
        </div>
        <div v-if="review.totals.archive">
          <dt class="text-xs text-text-muted">Archive after the grant ({{ review.totals.archiveYears }} yr)</dt>
          <dd class="text-lg font-semibold text-text">{{ formatCurrency(review.totals.archive) }}</dd>
        </div>
        <div v-if="review.totals.softwareAnnual">
          <dt class="text-xs text-text-muted">Of which software</dt>
          <dd class="text-lg font-semibold text-text">{{ formatCurrency(review.totals.softwareAnnual) }}/yr</dd>
        </div>
      </dl>
      <p class="mt-3 text-xs text-text-muted">Planning estimates from the day of export, not a quote.</p>
    </div>

    <!-- The tier's approval path -->
    <div v-if="review.workflow" class="rounded-lg border p-4 bg-surface border-border">
      <div class="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h3 class="text-sm font-medium text-text-secondary">The path for {{ review.tierLabel }} data</h3>
        <span v-if="review.workflow.typicalTime" class="text-xs text-text-muted">Typically {{ review.workflow.typicalTime }}</span>
      </div>
      <ol class="space-y-2">
        <li v-for="(step, i) in review.workflow.steps" :key="i" class="flex items-start gap-3 text-sm">
          <span class="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs font-medium bg-surface-alt text-text-secondary">{{ i + 1 }}</span>
          <div class="min-w-0 flex-1">
            <span class="font-medium text-text">{{ step.step }}</span>
            <span v-if="step.staff" class="ml-2 px-1.5 py-0.5 text-xs rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">Staff</span>
            <span v-if="step.time" class="ml-2 text-xs text-text-muted">{{ step.time }}</span>
            <p v-if="step.description" class="text-text-muted">{{ step.description }}</p>
          </div>
        </li>
      </ol>
    </div>

    <!-- Plan status -->
    <div class="rounded-lg border p-4 bg-surface border-border">
      <h3 class="text-sm font-medium mb-3 text-text-secondary">Where this plan stands</h3>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="opt in [
            { value: 'pending_review', label: 'Pending Review', on: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300' },
            { value: 'needs_revision', label: 'Needs Revision', on: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300' },
            { value: 'approved', label: 'Approved', on: 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300' }
          ]"
          :key="opt.value"
          class="px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          :class="plan.status === opt.value ? opt.on : 'bg-primary/10 text-primary hover:bg-primary/20'"
          :aria-pressed="plan.status === opt.value"
          @click="updatePlanStatus(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
      <p v-if="plan.status === 'approved' && review.counts.block" class="mt-3 flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300">
        <AlertTriangle class="mt-0.5 w-4 h-4 flex-none" aria-hidden="true" />
        Approved with {{ review.counts.block }} service{{ review.counts.block === 1 ? '' : 's' }} the catalog says this tier doesn't offer.  Make sure your notes say why.
      </p>

      <div v-if="plan.status === 'approved'" class="mt-4 pt-4 border-t border-border">
        <button
          :disabled="isGeneratingPdf"
          class="flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors bg-green-600 text-white hover:bg-green-700 dark:hover:bg-green-500"
          :class="isGeneratingPdf ? 'opacity-50 cursor-wait' : ''"
          @click="handleDownloadPdf"
        >
          <FileCheck class="w-4 h-4" />
          {{ isGeneratingPdf ? 'Generating PDF...' : 'Download approval receipt (PDF)' }}
        </button>
        <p class="mt-2 text-xs text-text-muted">A receipt the researcher can keep with their grant paperwork.</p>
      </div>
    </div>

    <!-- The reply -->
    <div class="rounded-lg border p-4 bg-surface border-border">
      <h3 class="text-sm font-medium text-text-secondary">Reply to the researcher</h3>
      <p class="mt-1 text-sm text-text-muted">
        Your calls and notes, written up for an email.  Copy it, edit it, send it from your own mail.
      </p>
      <pre class="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg p-3 text-sm font-sans bg-surface-alt text-text-secondary">{{ reply }}</pre>
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <button
          class="flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors bg-primary text-on-primary hover:opacity-90"
          @click="copyReply"
        >
          <component :is="replyCopied ? Check : Copy" class="w-4 h-4" />
          {{ replyCopied ? 'Copied' : 'Copy reply' }}
        </button>
        <button
          class="flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors bg-primary/10 text-primary hover:bg-primary/20"
          @click="openExportModal"
        >
          <Download class="w-4 h-4" />
          Download reviewed plan (JSON)
        </button>
      </div>
      <p class="mt-2 text-xs text-text-muted">
        The JSON file is your record of the review.  The planner can't open a reviewed file yet, so the reply above is what reaches the researcher.
      </p>
    </div>

    <!-- Export modal -->
    <Teleport to="body">
      <div
        v-if="showExportModal"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
        @click.self="showExportModal = false"
      >
        <div class="rounded-xl shadow-2xl max-w-md w-full bg-surface" role="dialog" aria-modal="true" aria-labelledby="wb-export-title">
          <div class="px-5 py-4 border-b border-border">
            <h2 id="wb-export-title" class="text-lg font-semibold text-text">Download reviewed plan</h2>
          </div>
          <div class="p-5 space-y-4">
            <div>
              <label for="wb-export-note" class="block text-sm font-medium mb-1.5 text-text-secondary">Review summary</label>
              <textarea
                id="wb-export-note"
                v-model="exportNote"
                rows="3"
                placeholder="Brief note about this review..."
                class="w-full px-3 py-2 rounded-lg border text-sm resize-none bg-surface border-border-strong text-text placeholder-text-muted"
              />
              <p class="mt-1 text-xs text-text-muted">Saved in the file's version history.</p>
            </div>
            <div class="p-3 rounded-lg text-sm bg-surface-alt text-text-secondary">
              <div class="flex items-center justify-between">
                <span>Plan status:</span>
                <span>{{ PLAN_STATUS_LABEL[plan.status] || 'Pending Review' }}</span>
              </div>
              <div class="flex items-center justify-between mt-1">
                <span>Services reviewed:</span>
                <span>{{ reviewProgress.reviewed }} / {{ reviewProgress.total }}</span>
              </div>
            </div>
            <div class="flex gap-3 pt-2">
              <button class="flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-colors bg-primary/10 text-primary hover:bg-primary/20" @click="showExportModal = false">Cancel</button>
              <button class="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors bg-primary text-on-primary hover:opacity-90" @click="handleExport">
                <Download class="w-4 h-4" />
                Download JSON
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>

  <div v-else class="text-center py-12">
    <FileText class="w-12 h-12 mx-auto mb-3 text-text-muted" />
    <p class="text-sm text-text-muted">Select a plan to review</p>
  </div>
</template>
