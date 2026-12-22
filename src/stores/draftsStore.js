import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useConfigStore } from './configStore'
import { useSessionStore } from './sessionStore'
import { useSlateStore } from './slateStore'
import { downloadFile } from '../lib/download.js'
import { planFileName, planName, readPlanFile, writePlanFile } from '../lib/planFile.js'

// Every plan this browser holds, the open one included.
//   localStorage  odp-drafts    { version: 1, drafts: [{ session, slate, saved_at }] }
//   sessionStorage odp-tab-plan the plan this tab has open
//
// A plan is its session (sessionStore) plus the slate items that didn't come
// from the wizard, and its identity is session.id.  sessionStore keeps saving
// the open plan to odp-session as it always has; this store files a copy under
// its id.  That's what keeps tabs apart: each tab writes its own plan's entry,
// reading the list fresh first, so two tabs on two plans never overwrite each
// other, and two tabs on one plan follow each other.
//
// read() and write() are the only storage access, for V1.2's folder sync.
const STORAGE_KEY = 'odp-drafts'
const TAB_KEY = 'odp-tab-plan'

const clone = (v) => JSON.parse(JSON.stringify(v))
const same = (a, b) => JSON.stringify([a.session, a.slate]) === JSON.stringify([b.session, b.slate])
// Which step a tab is on is its own business, so it doesn't count as a change
// for the other tabs.
const sameContent = (a, b) => {
  const strip = (d) => ({ session: { ...d.session, current_step: null }, slate: d.slate })
  return same(strip(a), strip(b))
}

export const useDraftsStore = defineStore('drafts', () => {
  const configStore = useConfigStore()
  const sessionStore = useSessionStore()
  const slateStore = useSlateStore()

  const drafts = ref([])
  // The browser refused to store the plans (full, or storage switched off).
  // Anything that says "saved" checks this first.
  const saveFailed = ref(false)

  const activeId = computed(() => sessionStore.session.id)
  const sorted = computed(() =>
    [...drafts.value].sort((a, b) => String(b.saved_at).localeCompare(String(a.saved_at)))
  )
  const activeName = computed(() => planName({ session: sessionStore.session, slate: slateStore.slate }))
  /** Whether the open plan holds anything worth keeping. */
  const hasContent = computed(() =>
    sessionStore.hasUnsavedChanges || Boolean(sessionStore.session.name) || slateStore.ownItems.length > 0
  )

  // ------------------------------------------------------------ storage

  function read() {
    let raw = null
    try {
      raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return []
      const data = JSON.parse(raw)
      if (!Array.isArray(data?.drafts)) throw new Error('no drafts list')
      return data.drafts.filter(d => d?.session?.id)
    } catch (e) {
      console.warn('Could not read saved plans:', e)
      // Keep what we couldn't read; the next save replaces the original.
      try { if (raw) localStorage.setItem(`${STORAGE_KEY}-unreadable`, raw) } catch { /* nothing more to do */ }
      return []
    }
  }

  function write(next) {
    drafts.value = next
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, drafts: next }))
      saveFailed.value = false
    } catch (e) {
      console.warn('Could not save plans:', e)
      saveFailed.value = true
    }
  }

  // ------------------------------------------------------------ the open plan

  function snapshot() {
    return { session: clone(sessionStore.session), slate: clone(slateStore.planSnapshot()) }
  }

  /** File the open plan under its id.  An untouched plan isn't filed. */
  function saveActive() {
    const current = snapshot()
    const stored = read()
    const i = stored.findIndex(d => d.session.id === current.session.id)
    if (i < 0 && !hasContent.value) { drafts.value = stored; return }
    if (i >= 0 && same(stored[i], current) && !saveFailed.value) { drafts.value = stored; return }
    const entry = { ...current, saved_at: new Date().toISOString() }
    write(i < 0 ? [...stored, entry] : stored.map((d, n) => (n === i ? entry : d)))
  }

  function load(draft) {
    sessionStore.replaceSession(clone(draft.session))
    slateStore.restorePlan(clone(draft.slate))
  }

  /** Put the open plan away and open another. */
  function open(id) {
    if (id === activeId.value) return
    saveActive()
    const draft = drafts.value.find(d => d.session.id === id)
    if (draft) load(draft)
  }

  /** Put the open plan away and start an empty one. */
  function startNew() {
    saveActive()
    sessionStore.reset()
    slateStore.restorePlan(null)
  }

  // ------------------------------------------------------------ the list

  function rename(id, name) {
    const clean = String(name || '').trim().slice(0, 120) || null
    if (id === activeId.value) {
      sessionStore.setName(clean)
      saveActive()
      return
    }
    write(read().map(d => (d.session.id === id
      ? { ...d, session: { ...d.session, name: clean }, saved_at: new Date().toISOString() }
      : d)))
  }

  function add(session, slate) {
    const now = new Date().toISOString()
    const entry = {
      session: { ...sessionStore.createEmptySession(), ...session, created_at: now, updated_at: now },
      slate,
      saved_at: now
    }
    write([...read(), entry])
    return entry
  }

  function duplicate(id) {
    saveActive()
    const source = drafts.value.find(d => d.session.id === id)
    if (!source) return null
    const { id: _id, ...session } = clone(source.session)
    return add({ ...session, name: `${planName(source)} (copy)` }, clone(source.slate))
  }

  function remove(id) {
    write(read().filter(d => d.session.id !== id))
    if (id === activeId.value) {
      sessionStore.reset()
      slateStore.restorePlan(null)
    }
  }

  // ------------------------------------------------------------ files

  function download(id = activeId.value) {
    const plan = id === activeId.value ? snapshot() : drafts.value.find(d => d.session.id === id)
    if (!plan) return
    downloadFile(writePlanFile(plan, {
      templateVersion: configStore.config?.meta?.version,
      institution: configStore.config?.meta?.institution?.name
    }), planFileName(plan))
  }

  /** Add a plan from a file's contents.  It joins the list; it doesn't open. */
  function importFile(contents) {
    const result = readPlanFile(contents, configStore.config)
    if (!result.ok) return result
    const entry = add(result.session, result.slate)
    return { ok: true, id: entry.session.id, name: planName(entry), left_out: result.left_out }
  }

  // ------------------------------------------------------------ startup

  /** Another tab saved.  Refresh the list, and follow it if it has our plan open. */
  function onStorage(e) {
    if (e.key !== STORAGE_KEY) return
    drafts.value = read()
    const theirs = drafts.value.find(d => d.session.id === activeId.value)
    if (theirs && !sameContent(theirs, snapshot())) {
      const step = sessionStore.session.current_step
      load({ ...theirs, session: { ...theirs.session, current_step: step } })
    }
  }

  /** Call once, after config and sessionStore.loadFromLocalStorage(). */
  function initialize() {
    drafts.value = read()
    let tabPlan = null
    try { tabPlan = sessionStorage.getItem(TAB_KEY) } catch { /* storage off */ }

    // odp-session holds whichever plan any tab touched last.  A reloaded tab
    // goes back to its own.
    const own = tabPlan && tabPlan !== activeId.value && drafts.value.find(d => d.session.id === tabPlan)
    if (own) {
      load(own)
    } else if (tabPlan !== activeId.value) {
      // A new tab has no slate yet: bring back the plan's own.  A slate left
      // by a plan that's since been deleted goes.  A slate from before plans
      // were saved (no tab key) stays, and is filed with the plan below.
      const saved = drafts.value.find(d => d.session.id === activeId.value)
      if (tabPlan || !slateStore.ownItems.length) slateStore.restorePlan(saved ? clone(saved.slate) : null)
    }

    watch(activeId, (id) => {
      try { sessionStorage.setItem(TAB_KEY, id) } catch { /* storage off */ }
    }, { immediate: true })
    watch([() => sessionStore.session, () => slateStore.slate], saveActive, { deep: true })
    saveActive()
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  }

  return {
    drafts, sorted, activeId, activeName, hasContent, saveFailed,
    initialize, saveActive, open, startNew, rename, duplicate, remove, download, importFile, onStorage
  }
})
