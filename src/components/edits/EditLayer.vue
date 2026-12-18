<script setup>
// Suggest-edits mode, switched on from the gear (a debug mode).
//
// A yellow bar stays on screen for as long as the mode is on, so a screenshot
// can never pass for the live site.  "Suggest a change" arms a picker: the
// next click chooses a piece of text instead of doing what it normally does.
// Text that comes from the config resolves to the exact value (lib/configEdits);
// anything else is recorded as page text.
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { PencilLine, ListChecks, MousePointerClick, Power } from 'lucide-vue-next'
import { useEditsStore } from '@/stores/editsStore'
import { useConfigStore } from '@/stores/configStore'
import { buildIndex, lookup, getAt, labelFor, fileFor, squash, corroborated, SHORT_TEXT } from '@/lib/configEdits'
import { renderMarkdown } from '@/lib/markdown'
import EditDialog from './EditDialog.vue'
import EditPanel from './EditPanel.vue'

const edits = useEditsStore()
const configStore = useConfigStore()
const route = useRoute()

// ---------------------------------------------------------------- the bar
// The header and a couple of panels stick below `--site-bar-height` (an
// institution's own bar can set it).  While the mode is on, the bar adds its
// height to that, and puts back what was there when it goes.
const bar = ref(null)
const baseOffset = ref(0)
let previousInline = null
let observer = null
const root = () => document.documentElement

function syncOffset() {
  if (bar.value) root().style.setProperty('--site-bar-height', `${baseOffset.value + bar.value.offsetHeight}px`)
}
function attachBar() {
  previousInline = root().style.getPropertyValue('--site-bar-height')
  root().style.removeProperty('--site-bar-height')
  baseOffset.value = parseFloat(getComputedStyle(root()).getPropertyValue('--site-bar-height')) || 0
  syncOffset()
  observer = new ResizeObserver(syncOffset)
  if (bar.value) observer.observe(bar.value)
}
function detachBar() {
  observer?.disconnect()
  observer = null
  if (previousInline) root().style.setProperty('--site-bar-height', previousInline)
  else root().style.removeProperty('--site-bar-height')
}
watch(() => edits.enabled, async (on) => {
  if (on) { await nextTick(); attachBar() } else detachBar()
}, { immediate: true })

// ---------------------------------------------------------------- finding what was clicked
// The config as shown (with this reviewer's rewrites), indexed by its words.
// Built when the picker is first armed: it renders every Markdown value once.
const index = shallowRef(null)
watch(() => configStore.config, () => { index.value = null })
function ensureIndex() {
  if (!index.value && configStore.config) index.value = buildIndex(configStore.config, { renderMarkdown })
  return index.value || new Map()
}

const SKIP = '.sr-only, [aria-hidden="true"], [data-edit-ui], script, style, svg'
const LIMIT = 20000
function textOf(el, limit = LIMIT) {
  let out = ''
  const walk = (n) => {
    if (out.length > limit) return
    if (n.nodeType === 3) { out += n.nodeValue; return }
    if (n.nodeType !== 1 || n.matches(SKIP)) return
    for (const c of n.childNodes) walk(c)
  }
  walk(el)
  return out
}

/** What a click on `target` would edit: { kind, el, paths } | { kind: 'text', el, text } | null */
function resolve(target) {
  if (!(target instanceof Element) || target.closest('[data-edit-ui]')) return null
  const tagged = target.closest('[data-edit-path]')
  if (tagged) return { kind: 'config', el: tagged, paths: [tagged.dataset.editPath] }
  const idx = ensureIndex()
  let el = target
  for (let depth = 0; el && el !== document.body && depth < 12; depth++, el = el.parentElement) {
    const text = textOf(el)
    if (text.length > LIMIT) break
    const hits = lookup(idx, text)
    if (hits.length) return sure(el, target, text, hits)
  }
  // Not from the config: take the words under the pointer.
  el = target
  while (el && el !== document.body && squash(textOf(el)).length < 2) el = el.parentElement
  if (!el || el === document.body) return null
  const text = textOf(el).replace(/\s+/g, ' ').trim()
  if (text.length > 1200) return null   // a whole section: click the words themselves
  return { kind: 'text', el, text }
}

// A long sentence is proof enough.  A few words can match a setting that has
// nothing to do with this page, so a short match is believed only when other
// text from the same entry is on the page too (lib/configEdits corroborated).
// Otherwise it is offered as page text first, with the setting as a second choice.
let pageKeys = new WeakMap()
function pageKeyFor(target) {
  const scope = target.closest('[role="dialog"]') || document.querySelector('main') || document.body
  if (!pageKeys.has(scope)) pageKeys.set(scope, squash(textOf(scope, 400000)))
  return pageKeys.get(scope)
}
function sure(el, target, text, hits) {
  const all = { kind: 'config', el, paths: hits.map(h => h.path), markdown: hits[0].markdown }
  if (squash(text).length >= SHORT_TEXT) return all
  const pageKey = pageKeyFor(target)
  const backed = hits.filter(h => corroborated(configStore.config, h.path, pageKey, { renderMarkdown }))
  if (backed.length) return { ...all, paths: backed.map(h => h.path), markdown: backed[0].markdown }
  return { kind: 'text', el, text: text.replace(/\s+/g, ' ').trim(), maybe: all.paths }
}

// ---------------------------------------------------------------- the picker
const outline = ref(null)   // { top, left, width, height, kind }
const target = ref(null)    // what the edit window is open on
let lastEl = null
let frame = 0

function onMove(e) {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    if (e.target === lastEl) return
    lastEl = e.target
    const hit = resolve(e.target)
    if (!hit) { outline.value = null; return }
    const r = hit.el.getBoundingClientRect()
    outline.value = { top: r.top, left: r.left, width: r.width, height: r.height, kind: hit.kind }
  })
}
const isOurs = e => e.target instanceof Element && e.target.closest('[data-edit-ui]')
function swallow(e) {
  if (!isOurs(e)) e.stopPropagation()
}
function onClick(e) {
  if (isOurs(e)) return
  e.preventDefault()
  e.stopPropagation()
  e.stopImmediatePropagation()
  const hit = resolve(e.target)
  if (!hit) return   // nothing to edit there: keep picking
  edits.picking = false
  open(hit)
}
function onKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); edits.picking = false }
}
const clearOutline = () => { outline.value = null; lastEl = null }

const LISTENERS = [['mousemove', onMove], ['click', onClick], ['mousedown', swallow], ['pointerdown', swallow], ['mouseup', swallow], ['keydown', onKey], ['scroll', clearOutline]]
function arm(on) {
  for (const [name, fn] of LISTENERS) {
    if (on) document.addEventListener(name, fn, true)
    else document.removeEventListener(name, fn, true)
  }
  root().classList.toggle('edit-picking', on)
  pageKeys = new WeakMap()   // the page may have changed since the last pick
  if (!on) clearOutline()
}
watch(() => edits.picking, arm)
onUnmounted(() => { arm(false); detachBar() })

// The edit window gets a list of things the click could mean, likeliest first.
function fromSettings(paths, markdown) {
  return (paths || [])
    .map(path => ({
      kind: 'config',
      path,
      label: labelFor(path, configStore.config),
      file: fileFor(path),
      was: getAt(configStore.baseConfig, path),
      markdown: Boolean(markdown)
    }))
    .filter(c => typeof c.was === 'string' || typeof c.was === 'number')
}
function open(hit) {
  const page = route.fullPath
  pageKeys.delete(hit.el.closest('[role="dialog"]') || document.querySelector('main') || document.body)
  const settings = fromSettings(hit.kind === 'config' ? hit.paths : hit.maybe, hit.markdown)
  if (hit.kind === 'config' && settings.length) { target.value = { page, options: settings, unsure: false }; return }
  const text = hit.kind === 'text' ? hit.text : textOf(hit.el).replace(/\s+/g, ' ').trim()
  const asText = { kind: 'text', was: text, label: `Page text on ${route.path}` }
  target.value = { page, options: [asText, ...settings], unsure: settings.length > 0 }
}

function turnOff() {
  edits.setEnabled(false)
}
</script>

<template>
  <div
    v-if="edits.enabled"
    ref="bar"
    data-edit-ui
    class="edit-bar sticky z-[60] border-b border-amber-600 bg-amber-300 text-amber-950"
    :style="{ top: `${baseOffset}px` }"
    role="region"
    aria-label="Suggest-edits mode"
  >
    <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 text-sm">
      <p class="flex min-w-0 flex-1 items-center gap-2 font-medium">
        <PencilLine class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span v-if="edits.picking">Click the text you want to change.  <span class="font-normal">Esc to cancel.</span></span>
        <span v-else>
          Suggest-edits mode<span class="hidden font-normal sm:inline"> · not the live site: this page may show your own suggested wording</span>
        </span>
      </p>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold"
          :class="edits.picking ? 'bg-white text-amber-950 ring-2 ring-amber-950' : 'bg-amber-950 text-amber-50 hover:bg-amber-900'"
          :aria-pressed="edits.picking"
          @click="edits.picking = !edits.picking"
        >
          <MousePointerClick class="h-4 w-4" aria-hidden="true" />
          {{ edits.picking ? 'Cancel' : 'Suggest a change' }}
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-md border border-amber-950/40 px-2.5 py-1 text-sm font-medium hover:bg-amber-200"
          @click="edits.picking = false; edits.panelOpen = true"
        >
          <ListChecks class="h-4 w-4" aria-hidden="true" />
          Suggestions <span class="rounded-full bg-amber-950 px-1.5 text-xs font-semibold text-amber-50">{{ edits.count }}</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm hover:bg-amber-200"
          title="Turn suggest-edits mode off.  Your suggestions are kept."
          @click="turnOff"
        >
          <Power class="h-4 w-4" aria-hidden="true" />
          <span class="hidden sm:inline">Turn off</span><span class="sr-only sm:hidden">Turn off</span>
        </button>
      </div>
    </div>
  </div>

  <!-- What the next click would pick -->
  <div
    v-if="edits.picking && outline"
    data-edit-ui
    aria-hidden="true"
    class="pointer-events-none fixed z-[65] rounded-sm"
    :class="outline.kind === 'config' ? 'outline outline-2 outline-amber-500 bg-amber-300/20' : 'outline-dashed outline-2 outline-amber-500 bg-amber-300/10'"
    :style="{ top: `${outline.top - 2}px`, left: `${outline.left - 2}px`, width: `${outline.width + 4}px`, height: `${outline.height + 4}px` }"
  />

  <EditDialog v-if="target" :target="target" @close="target = null" />
  <EditPanel v-if="edits.panelOpen" @close="edits.panelOpen = false" />
</template>

<style>
/* While the picker is armed every click chooses text, so say so with the pointer. */
html.edit-picking, html.edit-picking * { cursor: crosshair !important; }
html.edit-picking [data-edit-ui], html.edit-picking [data-edit-ui] * { cursor: auto !important; }
html.edit-picking [data-edit-ui] button { cursor: pointer !important; }
</style>
