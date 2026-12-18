<script setup>
// One suggestion: what the text is now, the reviewer's version, and why.
// Leaving the text alone and writing a reason flags it without a rewrite.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { X, Trash2 } from 'lucide-vue-next'
import { useEditsStore } from '@/stores/editsStore'
import { coerce } from '@/lib/configEdits'

const props = defineProps({
  // { page, unsure, options: [...] }, likeliest first.  Each option is
  //   { kind: 'config', path, label, file, was, markdown }   a value in the settings
  //   { kind: 'text', label, was }                           words written into the page
  // `unsure`: the words are short and match a setting that may be unrelated.
  target: { type: Object, required: true }
})
const emit = defineEmits(['close'])
const edits = useEditsStore()

const choice = ref(0)
const option = computed(() => props.target.options[choice.value] || props.target.options[0])
const fromConfig = computed(() => option.value.kind === 'config')
const cand = computed(() => (fromConfig.value ? option.value : null))
const was = computed(() => option.value.was)
const label = computed(() => option.value.label)
const isNumber = computed(() => typeof was.value === 'number')
const spot = computed(() => (cand.value
  ? { kind: 'config', path: cand.value.path }
  : { kind: 'text', page: props.target.page, was: option.value.was }))
const existing = computed(() => edits.at(spot.value))

const draft = ref('')
const note = ref('')
watch([cand, existing], () => {
  draft.value = String(existing.value?.now ?? was.value ?? '')
  note.value = existing.value?.note || ''
}, { immediate: true })

const next = computed(() => coerce(isNumber.value ? draft.value : draft.value.replace(/\s+$/, ''), was.value))
const changed = computed(() => (isNumber.value
  ? next.value !== was.value
  : String(next.value).trim() !== String(was.value ?? '').trim()))
const canSave = computed(() => changed.value || Boolean(note.value.trim()))
const rows = computed(() => Math.min(14, Math.max(3, Math.ceil(String(was.value ?? '').length / 70) + 1)))

function save() {
  if (!canSave.value) return
  edits.save({
    ...spot.value,
    ...(cand.value ? { file: cand.value.file } : {}),
    label: label.value,
    page: props.target.page,
    was: was.value,
    now: changed.value ? next.value : null,
    note: note.value.trim() || null
  })
  emit('close')
}
function remove() {
  if (existing.value) edits.remove(existing.value.id)
  emit('close')
}

// Esc closes this window and nothing under it (it can sit on another dialog).
function onKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); emit('close') }
}
const box = ref(null)
onMounted(() => {
  document.addEventListener('keydown', onKey, true)
  box.value?.querySelector('textarea, input')?.focus()
})
onUnmounted(() => document.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <div
      data-edit-ui
      class="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-dialog-title"
      @click.self="emit('close')"
    >
      <div ref="box" class="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border-t-4 border-amber-400 bg-surface shadow-2xl sm:max-w-xl sm:rounded-xl">
        <div class="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div class="min-w-0">
            <h2 id="edit-dialog-title" class="text-lg font-semibold text-text">Suggest a change</h2>
            <p class="mt-0.5 break-words text-sm text-text-secondary">{{ label }}</p>
          </div>
          <button type="button" class="rounded-lg p-1.5 text-text-muted hover:bg-surface-alt" aria-label="Close" @click="emit('close')">
            <X class="h-5 w-5" />
          </button>
        </div>

        <div class="space-y-4 px-5 py-4">
          <!-- The same words can live in more than one place -->
          <div v-if="target.options.length > 1">
            <label for="edit-which" class="block text-xs font-medium text-text-secondary">
              <template v-if="target.unsure">These few words also appear in the site's settings, perhaps for something else.  Which did you mean?</template>
              <template v-else>These words appear in {{ target.options.length }} places in the settings.  Which one?</template>
            </label>
            <select id="edit-which" v-model.number="choice" class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-2 py-1.5 text-sm text-text">
              <option v-for="(o, i) in target.options" :key="o.path || 'page'" :value="i">{{ o.kind === 'text' ? 'The words on this page' : `Settings: ${o.label}` }}</option>
            </select>
          </div>

          <p class="rounded-md bg-surface-alt px-3 py-2 text-xs text-text-secondary">
            <template v-if="fromConfig">
              This comes from the site's settings (<code>{{ cand.file }}</code>), so your change can be applied exactly as you write it.
            </template>
            <template v-else>
              This text is written into the page itself.  Your suggestion is recorded with the page and these words, and someone makes the change by hand.
            </template>
          </p>

          <div>
            <p class="text-xs font-medium text-text-secondary">Now</p>
            <pre class="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-surface-alt px-3 py-2 font-sans text-sm text-text-secondary">{{ was }}</pre>
          </div>

          <div>
            <label for="edit-draft" class="block text-xs font-medium text-text-secondary">Your version</label>
            <input
              v-if="isNumber"
              id="edit-draft"
              v-model="draft"
              type="number"
              step="any"
              class="mt-1 block w-40 rounded-md border border-border-strong bg-surface px-3 py-2 text-sm tabular-nums text-text"
            />
            <textarea
              v-else
              id="edit-draft"
              v-model="draft"
              :rows="rows"
              class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-text"
            />
            <p v-if="cand?.markdown" class="mt-1 text-xs text-text-muted">
              This text uses Markdown: <code>**bold**</code>, <code>- list item</code>, a blank line between paragraphs.
            </p>
          </div>

          <div>
            <label for="edit-note" class="block text-xs font-medium text-text-secondary">Why <span class="font-normal text-text-muted">(optional for a rewrite)</span></label>
            <textarea
              id="edit-note"
              v-model="note"
              rows="2"
              placeholder="The reason, or what worries you about it"
              class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-text"
            />
            <p class="mt-1 text-xs text-text-muted">
              To flag this without rewriting it, leave the text as it is and say why.
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
          <button
            v-if="existing"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
            @click="remove"
          >
            <Trash2 class="h-4 w-4" aria-hidden="true" /> Remove this suggestion
          </button>
          <span class="ml-auto" />
          <button type="button" class="rounded-md border border-border-strong px-3 py-2 text-sm text-text-secondary hover:bg-surface-alt" @click="emit('close')">Cancel</button>
          <button
            type="button"
            class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="!canSave"
            @click="save"
          >
            {{ changed ? 'Save suggestion' : 'Flag it' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
