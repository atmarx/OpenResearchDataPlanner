import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { spotOf, kindOf } from '../lib/configEdits.js'

// Suggest-edits mode (the gear's debug switch).  Holds what a reviewer has
// suggested so far.  Everything stays in this browser until they download the
// file: nothing here changes the site for anyone else.
const STORAGE_KEY = 'odp-suggested-edits'

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}   // no storage (tests, private mode): start empty
  }
}

export const useEditsStore = defineStore('edits', () => {
  const saved = read()
  const enabled = ref(Boolean(saved.enabled))
  // Each: { id, kind: 'config'|'text', path?, file?, label, page, was, now, note, at, by? }
  //   now === null  →  flagged without a rewrite
  const changes = ref(Array.isArray(saved.changes) ? saved.changes : [])
  const author = ref({ name: saved.author?.name || '', office: saved.author?.office || '' })

  // Not saved: where the reviewer is in the flow right now.
  const picking = ref(false)      // the next click chooses what to edit
  const panelOpen = ref(false)    // the list of suggestions

  const count = computed(() => changes.value.length)
  const rewrites = computed(() => changes.value.filter(c => kindOf(c) === 'rewrite').length)

  watch([enabled, changes, author], () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: enabled.value, changes: changes.value, author: author.value }))
    } catch { /* nowhere to keep it: the session still works */ }
  }, { deep: true })

  function setEnabled(on) {
    enabled.value = Boolean(on)
    if (!enabled.value) { picking.value = false; panelOpen.value = false }
  }

  /** The suggestion already made at this spot, if any. */
  function at(change) {
    const spot = spotOf(change)
    return changes.value.find(c => spotOf(c) === spot) || null
  }

  /** Add a suggestion, or replace the one already made at the same spot. */
  function save(change) {
    const existing = at(change)
    const next = {
      ...change,
      id: existing?.id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      at: new Date().toISOString()
    }
    if (existing) changes.value.splice(changes.value.indexOf(existing), 1, next)
    else changes.value.push(next)
    return next
  }

  function remove(id) {
    changes.value = changes.value.filter(c => c.id !== id)
  }

  function clear() {
    changes.value = []
  }

  /** Lay someone else's file over this list, to look at their version of the site. */
  function load(set) {
    const from = [set.author?.name, set.author?.office && `(${set.author.office})`].filter(Boolean).join(' ') || null
    for (const c of set.changes) save({ ...c, by: c.by || from })
    return set.changes.length
  }

  return { enabled, changes, author, picking, panelOpen, count, rewrites, setEnabled, at, save, remove, clear, load }
})
