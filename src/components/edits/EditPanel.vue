<script setup>
// The reviewer's list: everything they have suggested, who they are, and the
// file they send in.  Also where someone loads a file they were sent, to look
// at the site the way its author wants it.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { X, Download, Upload, Trash2, Mail, AlertTriangle } from 'lucide-vue-next'
import { useEditsStore } from '@/stores/editsStore'
import { useConfigStore } from '@/stores/configStore'
import { buildChangeSet, summarize, parseChangeSet, kindOf } from '@/lib/configEdits'

const emit = defineEmits(['close'])
const edits = useEditsStore()
const configStore = useConfigStore()

const stale = computed(() => new Set(configStore.staleEdits))
const sendTo = computed(() => {
  const opts = configStore.baseConfig?.help?.contact_options || []
  return opts.find(o => o.action?.type === 'email' && o.action?.address)?.action.address || null
})

function changeSet() {
  const meta = configStore.baseConfig?.meta || {}
  return buildChangeSet({
    changes: edits.changes,
    author: edits.author,
    site: { institution: meta.institution?.name, version: meta.version, url: window.location.origin }
  })
}

const fileName = computed(() => {
  const name = (edits.author.name || 'unnamed').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unnamed'
  return `suggested-edits-${name}-${new Date().toISOString().slice(0, 10)}.json`
})

// A file nobody can put a name to is little use to whoever receives it, so the
// name comes first.
const nameInput = ref(null)
const askedForName = ref(false)
const needsName = computed(() => askedForName.value && !edits.author.name.trim())
function named() {
  if (edits.author.name.trim()) return true
  askedForName.value = true
  nameInput.value?.focus()
  return false
}

const saved = ref(null)   // the file name, once downloaded
function download() {
  if (!named()) return
  const blob = new Blob([JSON.stringify(changeSet(), null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName.value
  a.click()
  saved.value = fileName.value
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const copied = ref(false)
async function copySummary() {
  if (!named()) return
  try { await navigator.clipboard.writeText(summarize(changeSet())) } catch { return }
  copied.value = true
  setTimeout(() => { copied.value = false }, 1800)
}

const mailto = computed(() => {
  if (!sendTo.value || !edits.count) return null
  const set = changeSet()
  const body = `${set.summary}\n\nThe file is attached: ${fileName.value}\n`
  return `mailto:${sendTo.value}?subject=${encodeURIComponent('Suggested edits to the Research Data Planner')}&body=${encodeURIComponent(body)}`
})

// Loading a file someone sent
const picker = ref(null)
const loadMessage = ref(null)
async function onFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  const parsed = parseChangeSet(await file.text())
  if (!parsed.ok) { loadMessage.value = { ok: false, text: parsed.error }; return }
  const n = edits.load(parsed.set)
  loadMessage.value = { ok: true, text: `Loaded ${n} ${n === 1 ? 'suggestion' : 'suggestions'}.  ${parsed.set.summary}` }
}

function clearAll() {
  if (window.confirm('Remove every suggestion from this list?  This cannot be undone.')) edits.clear()
}

const show = v => (typeof v === 'string' ? v : JSON.stringify(v))

function onKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); emit('close') }
}
onMounted(() => document.addEventListener('keydown', onKey, true))
onUnmounted(() => document.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <div data-edit-ui class="fixed inset-0 z-[70] flex justify-end bg-black/40" @click.self="emit('close')">
      <aside
        class="flex h-full w-full max-w-md flex-col border-l-4 border-amber-400 bg-surface shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-panel-title"
      >
        <div class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 id="edit-panel-title" class="text-lg font-semibold text-text">
            Your suggestions <span class="font-normal text-text-muted">({{ edits.count }})</span>
          </h2>
          <button type="button" class="rounded-lg p-1.5 text-text-muted hover:bg-surface-alt" aria-label="Close" @click="emit('close')">
            <X class="h-5 w-5" />
          </button>
        </div>

        <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <p class="text-sm text-text-secondary">
            These exist only in this browser.  Nothing on the site changes for anyone else until someone applies the file you send.
          </p>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label for="edit-author-name" class="block text-xs font-medium text-text-secondary">Your name</label>
              <input id="edit-author-name" ref="nameInput" v-model="edits.author.name" type="text" :aria-invalid="needsName" autocomplete="name" class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-2 py-1.5 text-sm text-text" />
              <p v-if="needsName" class="mt-1 text-xs text-red-600 dark:text-red-400" role="alert">Add your name, so we know who these are from.</p>
            </div>
            <div>
              <label for="edit-author-office" class="block text-xs font-medium text-text-secondary">Office or role</label>
              <input id="edit-author-office" v-model="edits.author.office" type="text" placeholder="e.g. Privacy Office" class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-2 py-1.5 text-sm text-text" />
            </div>
          </div>

          <p v-if="!edits.count" class="rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-text-muted">
            Nothing yet.  Close this, choose <strong>Suggest a change</strong> in the yellow bar, then click the text you want to change.
          </p>

          <ol v-else class="space-y-3">
            <li v-for="(c, i) in edits.changes" :key="c.id" class="rounded-lg border border-border p-3 text-sm">
              <div class="flex items-start justify-between gap-2">
                <p class="min-w-0 break-words font-medium text-text">
                  <span class="text-text-muted">{{ i + 1 }}.</span> {{ c.label }}
                </p>
                <button type="button" class="shrink-0 rounded p-1 text-text-muted hover:bg-surface-alt hover:text-red-600" :aria-label="`Remove suggestion ${i + 1}`" @click="edits.remove(c.id)">
                  <Trash2 class="h-4 w-4" />
                </button>
              </div>
              <p class="mt-0.5 text-xs text-text-muted">
                <template v-if="c.kind === 'config'"><code>{{ c.file }}</code> · can be applied as written</template>
                <template v-else>Page text on <code>{{ c.page }}</code> · applied by hand</template>
                <template v-if="c.by"> · from {{ c.by }}</template>
              </p>
              <p v-if="stale.has(c.id)" class="mt-2 flex items-start gap-1.5 rounded bg-yellow-50 px-2 py-1 text-xs text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300">
                <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                The site's text has changed since this was suggested, so it isn't shown on the page.
              </p>
              <p class="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-text-muted line-through decoration-text-muted/50">{{ show(c.was) }}</p>
              <p v-if="kindOf(c) === 'rewrite'" class="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-green-700 dark:text-green-400">{{ show(c.now) }}</p>
              <p v-else class="mt-1 text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">Flagged, no rewrite</p>
              <p v-if="c.note" class="mt-1 whitespace-pre-wrap break-words text-text-secondary"><span class="font-medium">Why:</span> {{ c.note }}</p>
            </li>
          </ol>

          <p
            v-if="loadMessage"
            class="rounded-md px-3 py-2 text-sm"
            :class="loadMessage.ok ? 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-300' : 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300'"
            role="status"
          >{{ loadMessage.text }}</p>
        </div>

        <div class="space-y-2 border-t border-border px-5 py-3">
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-on-primary hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="!edits.count"
              @click="download"
            >
              <Download class="h-4 w-4" aria-hidden="true" /> Download the file
            </button>
            <a
              v-if="saved && mailto"
              :href="mailto"
              class="inline-flex items-center gap-1.5 rounded-md border border-border-strong px-3 py-2 text-sm text-text-secondary hover:bg-surface-alt"
            >
              <Mail class="h-4 w-4" aria-hidden="true" /> Start the email
            </a>
          </div>
          <!-- Two steps, in order: get the file, then send it. -->
          <p class="text-xs text-text-muted" role="status">
            <template v-if="saved">Saved as <code>{{ saved }}</code>.  Now attach it to an email to </template>
            <template v-else>Download the file, then email it to </template>
            <strong v-if="sendTo">{{ sendTo }}</strong><template v-else>whoever runs this site</template>.
          </p>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs">
            <button v-if="edits.count" type="button" class="text-primary hover:underline" @click="copySummary">{{ copied ? 'Copied' : 'Copy as text' }}</button>
            <button type="button" class="inline-flex items-center gap-1 text-primary hover:underline" @click="picker?.click()">
              <Upload class="h-3.5 w-3.5" aria-hidden="true" /> Load a file someone sent you
            </button>
            <input ref="picker" type="file" accept="application/json,.json" class="hidden" @change="onFile" />
            <button v-if="edits.count" type="button" class="ml-auto text-red-600 hover:underline dark:text-red-400" @click="clearAll">Clear the list</button>
          </div>
        </div>
      </aside>
    </div>
  </Teleport>
</template>
