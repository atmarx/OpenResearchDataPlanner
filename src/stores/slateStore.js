import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { useConfigStore } from './configStore'
import { useSessionStore } from './sessionStore'
import { computeServiceCost, computeFanda, softwareAnnualCost } from '../lib/pricing.js'
import { isWizardItem } from '../lib/planFile.js'

const STORAGE_KEY = 'odp-slate'

/**
 * Generate a UUID, with fallback for non-secure contexts (HTTP)
 */
function generateUUID() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  // Fallback for non-secure contexts
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
}

/**
 * SlateStore - Manages the service slate (proposed services awaiting approval)
 *
 * The slate is the unifying data model for both the wizard and explore paths.
 * Users add services via calculators or direct selection, then submit to IT.
 *
 * Persists to sessionStorage (cleared on tab close, unlike localStorage).
 * The wizard's share is rebuilt from the localStorage session on load
 * (WizardView's immediate watcher -> useWizard.syncToSlate), but items added
 * from explore pages/calculators are saved with the plan (draftsStore), which
 * puts them back.
 *
 * Item shape: { id, service, quantity, unit, monthlyEstimate, annualEstimate,
 * oneTimeEstimate, subsidy, archiveYears, fromCalculator, calculatorInputs, sizing, notes, addedAt }.
 * fromCalculator is the source tag: a calculator id, 'wizard' /
 * 'wizard-archive', or null (added directly from the service matrix).
 * subsidy = an opt-in subsidy slug priced into the item (the wizard's
 * use_subsidy), or null. archiveYears marks an archive item: it runs AFTER the
 * grant for that many years, so it stays out of the per-year totals and is
 * summed separately as archiveTotalCost. oneTimeEstimate is the whole charge
 * for a service billed once (null otherwise); its monthly and annual figures
 * are that charge spread over the grant, so they follow the grant's length.
 */
export const useSlateStore = defineStore('slate', () => {
  const configStore = useConfigStore()
  const sessionStore = useSessionStore()

  // Core slate state
  const slate = ref(createEmptySlate())

  /**
   * Create a fresh empty slate
   */
  function createEmptySlate() {
    return {
      status: 'draft', // 'draft' | 'submitted'
      items: [],       // SlateItem[]
      software: [],    // SoftwareSelection[]

      // Export metadata
      projectName: null,
      finalNotes: null,

      // Submission details (populated when submitting)
      fundingSource: null,
      contact: null,
      timeline: null,
      submittedAt: null,
      requestId: null
    }
  }

  // ============================================================
  // COMPUTED PROPERTIES
  // ============================================================

  /**
   * Total number of items in slate
   */
  const itemCount = computed(() => slate.value.items.length)

  /**
   * Total number of software selections
   */
  const softwareCount = computed(() => slate.value.software.length)

  /**
   * Whether slate has any items
   */
  const hasItems = computed(() => slate.value.items.length > 0 || slate.value.software.length > 0)

  /**
   * Whether slate is empty
   */
  const isEmpty = computed(() => !hasItems.value)

  /**
   * Whether slate has been submitted
   */
  const isSubmitted = computed(() => slate.value.status === 'submitted')

  /** True for an archive item — priced after the grant, not per grant year. */
  const isArchiveItem = (item) => (item.archiveYears || 0) > 0

  /** Items billed during the grant (everything but the archive tail). */
  const grantItems = computed(() => slate.value.items.filter(i => !isArchiveItem(i)))

  /** Archive items — the after-grant tail. */
  const archiveItems = computed(() => slate.value.items.filter(isArchiveItem))

  /** Software licence cost per year (numeric seat prices only). */
  const softwareAnnualTotal = computed(() =>
    slate.value.software.reduce((sum, sw) => sum + softwareAnnualCost(sw), 0)
  )

  /**
   * Per-year cost during the grant: grant-period services + software
   * licences. Archive is NOT in here — it starts when the grant ends
   * (archiveTotalCost). Adding it in used to make the slate disagree with
   * Results ($440/yr vs $356/yr + $252 archive on the same plan).
   */
  const totalAnnualCost = computed(() =>
    grantItems.value.reduce((sum, item) => sum + (item.annualEstimate || 0), 0) +
    softwareAnnualTotal.value
  )

  /** Monthly view of totalAnnualCost. */
  const totalMonthlyCost = computed(() =>
    grantItems.value.reduce((sum, item) => sum + (item.monthlyEstimate || 0), 0) +
    softwareAnnualTotal.value / 12
  )

  /** Whole archive tail: each archive item's annual cost x its years. */
  const archiveTotalCost = computed(() =>
    archiveItems.value.reduce((sum, i) => sum + (i.annualEstimate || 0) * i.archiveYears, 0)
  )

  /** Archive length to label the tail with (the longest, if they differ). */
  const archiveYears = computed(() =>
    archiveItems.value.reduce((max, i) => Math.max(max, i.archiveYears), 0)
  )

  /**
   * F&A over the slate at `rate`, on the same base Results uses
   * (lib/pricing computeBudget): per year on grant items + software (never
   * exempt), plus once on the archive tail. fa_exempt services carry none.
   */
  function computeSlateFanda(rate = 0) {
    const perYear = computeFanda(
      [
        ...grantItems.value,
        ...slate.value.software.map(sw => {
          const annual = softwareAnnualCost(sw)
          return { service: null, monthlyEstimate: annual / 12, annualEstimate: annual }
        })
      ],
      configStore.servicesBySlug,
      rate
    )
    const archive = computeFanda(
      archiveItems.value.map(i => ({
        service: i.service,
        monthlyEstimate: 0,
        annualEstimate: (i.annualEstimate || 0) * i.archiveYears
      })),
      configStore.servicesBySlug,
      rate
    )
    return { perYear, archive }
  }

  /**
   * Get all unique service slugs in slate
   */
  const serviceSlugs = computed(() => {
    return [...new Set(slate.value.items.map(item => item.service))]
  })

  /**
   * Get items grouped by category
   */
  const itemsByCategory = computed(() => {
    const grouped = {}
    for (const item of slate.value.items) {
      const service = configStore.servicesBySlug[item.service]
      const category = service?.category || 'other'
      if (!grouped[category]) grouped[category] = []
      grouped[category].push(item)
    }
    return grouped
  })

  // ============================================================
  // COST CALCULATION
  // ============================================================

  /**
   * Calculate costs for a service at a given quantity.
   * Delegates to the shared pricing engine (src/lib/pricing.js) so the slate
   * reads the real services.yaml schema (`price`, tiered bands, subsidies[]).
   * Auto-apply subsidies always; an opt-in subsidy (the wizard's use_subsidy)
   * when its slug is passed — same figure Results and the DMP show.
   * Returns { monthly, annual, oneTime, breakdown, freeUnits, billable, unitLabel }
   */
  function calculateItemCosts(serviceSlug, quantity, subsidySlug = null, archiveYears = null) {
    const service = configStore.servicesBySlug[serviceSlug]
    if (!service || !service.cost_model) {
      return { monthly: 0, annual: 0, oneTime: null, breakdown: null }
    }
    return computeServiceCost(service.cost_model, service.subsidies, quantity, {
      selectedSubsidySlug: subsidySlug || null,
      // A one-time charge is spread over the grant, or an archive's own years.
      termMonths: archiveYears ? archiveYears * 12 : sessionStore.grantMonths
    })
  }

  /** Work out an item's cost again and store it on the item. */
  function reprice(item) {
    const costs = calculateItemCosts(item.service, item.quantity, item.subsidy, item.archiveYears)
    item.monthlyEstimate = costs.monthly
    item.annualEstimate = costs.annual
    item.oneTimeEstimate = costs.oneTime ?? null
  }

  /** Build a new slate item, priced (subsidy included). */
  function newItem(item) {
    const priced = {
      id: generateUUID(),
      service: item.service,
      quantity: item.quantity,
      unit: item.unit || getServiceUnit(item.service),
      monthlyEstimate: 0,
      annualEstimate: 0,
      oneTimeEstimate: null,
      subsidy: item.subsidy || null,
      archiveYears: item.archiveYears || null,
      fromCalculator: item.fromCalculator || null,
      calculatorInputs: item.calculatorInputs || null,
      sizing: item.sizing || null,
      notes: null,
      addedAt: new Date().toISOString()
    }
    reprice(priced)
    return priced
  }

  // ============================================================
  // ITEM MANAGEMENT
  // ============================================================

  /**
   * Add an item to the slate. If an item for the same service already exists,
   * the quantity is merged into it (no prompt) and the existing item keeps
   * its original fromCalculator tag — addItemSeparate is the non-merging path.
   */
  function addItem(item) {
    // Find existing item for same service
    const existing = slate.value.items.find(i => i.service === item.service)

    if (existing) {
      // Merge: add quantities together
      existing.quantity += item.quantity
      reprice(existing)
      existing.calculatorInputs = item.calculatorInputs // Update to latest inputs
    } else {
      slate.value.items.push(newItem(item))
    }
  }

  /**
   * Add item without merging (always creates new entry)
   */
  function addItemSeparate(item) {
    slate.value.items.push(newItem(item))
  }

  /**
   * Remove an item by ID
   */
  function removeItem(itemId) {
    slate.value.items = slate.value.items.filter(item => item.id !== itemId)
  }

  /**
   * Update an item's quantity and recalculate costs
   */
  function updateQuantity(itemId, quantity) {
    const item = slate.value.items.find(i => i.id === itemId)
    if (item) {
      item.quantity = quantity
      item.sizing = null   // a typed figure replaces one worked out from a rate
      reprice(item)
    }
  }

  /**
   * Update an item's notes
   */
  function updateItemNotes(itemId, notes) {
    const item = slate.value.items.find(i => i.id === itemId)
    if (item) {
      item.notes = notes || null
    }
  }

  /**
   * Get the unit label for a service
   */
  function getServiceUnit(serviceSlug) {
    const service = configStore.servicesBySlug[serviceSlug]
    return service?.cost_model?.unit_label || 'units'
  }

  // ============================================================
  // SOFTWARE MANAGEMENT
  // ============================================================

  /**
   * Add software to slate
   */
  function addSoftware(softwareItem) {
    const existing = slate.value.software.find(s => s.id === softwareItem.id)
    if (!existing) {
      slate.value.software.push({
        id: softwareItem.id,
        licenseModel: softwareItem.licenseModel || 'campus',
        costToUser: softwareItem.costToUser ?? null,
        costEstimate: softwareItem.costEstimate ?? null,
        costPeriod: softwareItem.costPeriod || null,
        note: softwareItem.note || null
      })
    }
  }

  /**
   * Remove software from slate
   */
  function removeSoftware(softwareId) {
    slate.value.software = slate.value.software.filter(s => s.id !== softwareId)
  }

  /**
   * Remove all items that came from a given source (fromCalculator tag). The
   * wizard uses this to idempotently re-sync its contribution without disturbing
   * items the user added via the explore / calculator path.
   */
  function removeItemsBySource(sources) {
    slate.value.items = slate.value.items.filter(i => !sources.includes(i.fromCalculator))
  }

  /**
   * Clear all slate software. Slate software is populated only by the wizard
   * sync, so this is the wizard's idempotent reset for the software list.
   */
  function clearSoftware() {
    slate.value.software = []
  }

  // ============================================================
  // SLATE LIFECYCLE
  // ============================================================

  /**
   * Clear all items and reset slate to draft
   */
  function wipeSlate() {
    slate.value = createEmptySlate()
  }

  /**
   * Set submission details
   */
  function setSubmissionDetails({ fundingSource, contact, timeline }) {
    slate.value.fundingSource = fundingSource
    slate.value.contact = contact
    slate.value.timeline = timeline
  }

  /**
   * Set project name for export
   */
  function setProjectName(name) {
    slate.value.projectName = name || null
  }

  /**
   * Set final notes for export
   */
  function setFinalNotes(notes) {
    slate.value.finalNotes = notes || null
  }

  /**
   * Mark slate as submitted
   */
  function markSubmitted(requestId) {
    slate.value.status = 'submitted'
    slate.value.submittedAt = new Date().toISOString()
    slate.value.requestId = requestId
  }

  /**
   * Reset to draft (for editing after viewing submitted state)
   */
  function resetToDraft() {
    slate.value.status = 'draft'
    slate.value.submittedAt = null
    slate.value.requestId = null
  }

  // ============================================================
  // SAVED PLANS (draftsStore)
  // ============================================================

  /** Items added outside the wizard: the part of the slate a plan has to carry. */
  const ownItems = computed(() => slate.value.items.filter(i => !isWizardItem(i)))

  /**
   * The slate's share of a saved plan. Wizard items and software are left out
   * (the session rebuilds them), and so are prices, which are worked out again
   * when the plan is opened.
   */
  function planSnapshot() {
    const { items: _items, software: _software, ...rest } = slate.value
    return {
      ...rest,
      items: ownItems.value.map(({ monthlyEstimate: _m, annualEstimate: _a, oneTimeEstimate: _o, ...item }) => item)
    }
  }

  /** Replace the slate with a saved plan's share, or empty it (null). */
  function restorePlan(saved) {
    const items = (saved?.items || [])
      .filter(i => !isWizardItem(i) && configStore.servicesBySlug[i.service])
      .map(i => {
        const fresh = newItem(i)
        return { ...fresh, id: i.id || fresh.id, notes: i.notes || null, addedAt: i.addedAt || fresh.addedAt }
      })
    slate.value = { ...createEmptySlate(), ...saved, items, software: [] }
  }

  // ============================================================
  // PERSISTENCE
  // ============================================================

  /**
   * Save slate to sessionStorage
   */
  function saveToSessionStorage() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(slate.value))
    } catch (e) {
      console.warn('Failed to save slate to sessionStorage:', e)
    }
  }

  /**
   * Load slate from sessionStorage
   */
  function loadFromSessionStorage() {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        slate.value = { ...createEmptySlate(), ...parsed }
        return true
      }
    } catch (e) {
      console.warn('Failed to load slate from sessionStorage:', e)
    }
    return false
  }

  /**
   * Export slate as JSON for submission
   */
  function exportSlate(includeMetadata = true) {
    if (!includeMetadata) {
      return JSON.stringify(slate.value, null, 2)
    }

    return JSON.stringify({
      export_version: '1.0',
      exported_at: new Date().toISOString(),
      institution: configStore.config?.meta?.institution?.name || 'Unknown',
      slate: slate.value
    }, null, 2)
  }

  // One-time charges are spread over the grant, so a new grant length changes
  // their yearly figure. The config is watched too: it loads after a slate kept
  // from before one-time billing was honoured.
  watch(
    [() => sessionStore.grantMonths, () => configStore.config],
    () => {
      for (const item of slate.value.items) {
        const service = configStore.servicesBySlug[item.service]
        if (service?.cost_model?.billing_period === 'one-time') reprice(item)
      }
    },
    { flush: 'sync' }
  )

  // Auto-save on changes
  watch(slate, saveToSessionStorage, { deep: true })

  // Load from storage on init
  loadFromSessionStorage()

  return {
    // State
    slate,

    // Computed
    itemCount,
    softwareCount,
    hasItems,
    isEmpty,
    isSubmitted,
    totalAnnualCost,
    totalMonthlyCost,
    grantItems,
    archiveItems,
    softwareAnnualTotal,
    archiveTotalCost,
    archiveYears,
    serviceSlugs,
    itemsByCategory,

    // Cost calculation
    calculateItemCosts,
    computeSlateFanda,

    // Item management
    addItem,
    addItemSeparate,
    removeItem,
    updateQuantity,
    updateItemNotes,
    getServiceUnit,

    // Software management
    addSoftware,
    removeSoftware,
    removeItemsBySource,
    clearSoftware,

    // Lifecycle
    wipeSlate,
    setSubmissionDetails,
    setProjectName,
    setFinalNotes,
    markSubmitted,
    resetToDraft,

    // Saved plans
    ownItems,
    planSnapshot,
    restorePlan,

    // Persistence
    saveToSessionStorage,
    loadFromSessionStorage,
    exportSlate
  }
})
