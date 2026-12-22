<script setup>
// "Your plans" on the home page: every plan saved in this browser, and the way
// in for one that arrives as a file.  Opening a plan drops you at the step you
// left it on (WizardView follows the session).
import { computed, nextTick, ref } from 'vue'
import { Copy, Download, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { useConfigStore } from '@/stores/configStore'
import { useDraftsStore } from '@/stores/draftsStore'
import { MAX_PLAN_FILE_BYTES, planName, summarizePlan } from '@/lib/planFile'

const configStore = useConfigStore()
const drafts = useDraftsStore()

const plans = computed(() => drafts.sorted.map(d => {
  const s = summarizePlan(d, configStore.config, configStore.servicesBySlug)
  return {
    id: d.session.id,
    name: planName(d),
    active: d.session.id === drafts.activeId,
    detail: [
      s.tier && (s.tier.short_name || s.tier.name),
      `${s.services} service${s.services === 1 ? '' : 's'}`,
      s.annual > 0 && `$${Math.round(s.annual).toLocaleString()}/yr`,
      `saved ${new Date(d.saved_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
    ].filter(Boolean).join(' · ')
  }
}))

// Rename in place
const editingId = ref(null)
const draftName = ref('')
const nameInput = ref(null)
function startRename(plan) {
  editingId.value = plan.id
  draftName.value = plan.name
  nextTick(() => nameInput.value?.[0]?.select())
}
function finishRename(save) {
  if (editingId.value && save) drafts.rename(editingId.value, draftName.value)
  editingId.value = null
}

function removePlan(plan) {
  if (confirm(`Delete "${plan.name}" from this browser? This can't be undone.`)) drafts.remove(plan.id)
}

// Open a file
const fileInput = ref(null)
const message = ref(null)   // { error } or { text, id }
async function onFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''   // so choosing the same file again still fires
  if (!file) return
  if (file.size > MAX_PLAN_FILE_BYTES) {
    message.value = { error: 'That file is too big to be a plan.' }
    return
  }
  const result = drafts.importFile(await file.text())
  if (!result.ok) {
    message.value = { error: result.error }
    return
  }
  const missing = result.left_out.length
    ? ` Left out, because this site doesn't list them: ${result.left_out.join(', ')}.`
    : ''
  message.value = { text: `Added "${result.name}" to your plans.${missing}`, id: result.id }
}

function openPlan(id) {
  message.value = null
  drafts.open(id)
}

const iconButton = 'rounded-md p-2 text-text-muted hover:bg-surface-alt hover:text-text'
</script>

<template>
  <section id="your-plans" aria-labelledby="your-plans-title">
    <div v-if="plans.length" class="rounded-2xl border border-border bg-surface p-5 md:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="your-plans-title" class="text-xl font-bold text-text">Your plans</h2>
          <p class="text-sm text-text-secondary">
            Saved in this browser as you go. To use one on another computer, download it and open the file there.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 py-2 text-sm font-medium text-text-secondary hover:bg-surface-alt"
            @click="fileInput.click()"
          >
            <FolderOpen class="h-4 w-4" aria-hidden="true" />
            Open a plan file
          </button>
          <button
            v-if="drafts.hasContent"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 py-2 text-sm font-medium text-text-secondary hover:bg-surface-alt"
            @click="drafts.startNew()"
          >
            <Plus class="h-4 w-4" aria-hidden="true" />
            New plan
          </button>
        </div>
      </div>

      <p v-if="drafts.saveFailed" role="alert" class="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
        This browser wouldn't store your latest changes. Download your plan to keep a copy.
      </p>

      <ul class="mt-4 divide-y divide-border">
        <li v-for="plan in plans" :key="plan.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div class="min-w-0 flex-1 basis-56">
            <form v-if="editingId === plan.id" class="flex gap-2" @submit.prevent="finishRename(true)">
              <input
                ref="nameInput"
                v-model="draftName"
                type="text"
                maxlength="120"
                aria-label="Plan name"
                class="min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2 py-1 text-text"
                @keydown.esc.stop="finishRename(false)"
              />
              <button type="submit" class="rounded-md bg-primary px-3 py-1 text-sm font-medium text-on-primary">Save</button>
            </form>
            <p v-else class="flex items-center gap-2 font-medium text-text">
              <span class="truncate">{{ plan.name }}</span>
              <span v-if="plan.active" class="flex-shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Open now</span>
            </p>
            <p class="text-sm text-text-muted">{{ plan.detail }}</p>
          </div>
          <div class="flex items-center gap-1">
            <button
              v-if="!plan.active"
              type="button"
              class="mr-1 rounded-lg bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/20"
              :aria-label="`Open ${plan.name}`"
              @click="openPlan(plan.id)"
            >
              Open
            </button>
            <button type="button" :class="iconButton" :aria-label="`Rename ${plan.name}`" title="Rename" @click="startRename(plan)">
              <Pencil class="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" :class="iconButton" :aria-label="`Make a copy of ${plan.name}`" title="Make a copy" @click="drafts.duplicate(plan.id)">
              <Copy class="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" :class="iconButton" :aria-label="`Download ${plan.name}`" title="Download" @click="drafts.download(plan.id)">
              <Download class="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" :class="iconButton" :aria-label="`Delete ${plan.name}`" title="Delete" @click="removePlan(plan)">
              <Trash2 class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ul>
    </div>

    <p v-else class="text-center text-sm text-text-secondary">
      <span id="your-plans-title" class="sr-only">Your plans</span>
      Have a plan file from another computer or a colleague?
      <button type="button" class="font-medium text-primary hover:underline" @click="fileInput.click()">Open it</button>
    </p>

    <div aria-live="polite">
      <p v-if="message?.error" class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
        {{ message.error }}
      </p>
      <p v-else-if="message" class="mt-3 rounded-lg bg-surface-alt p-3 text-sm text-text">
        {{ message.text }}
        <button type="button" class="font-medium text-primary hover:underline" @click="openPlan(message.id)">Open it now</button>
      </p>
    </div>

    <input ref="fileInput" type="file" accept=".json,application/json" class="hidden" aria-label="Plan file" @change="onFile" />
  </section>
</template>
