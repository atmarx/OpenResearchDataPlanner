import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { migrateLegacySlugs } from '../lib/legacySlugs.js'
import { normalizeSizing, sizingMonthly } from '../lib/serviceFamilies.js'

// localStorage key. The stored value is the raw session object below — there
// is no schema version; loadFromLocalStorage shallow-merges it over
// createEmptySession() so newly added TOP-LEVEL keys get defaults.
const STORAGE_KEY = 'odp-session'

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

export const useSessionStore = defineStore('session', () => {
  // Session state
  const session = ref(createEmptySession())

  /**
   * Create a fresh empty session
   */
  function createEmptySession() {
    return {
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      template_version: null, // Set when config loads

      // Wizard progress
      current_step: 'welcome',
      completed_steps: [],

      // User selections
      tier: null,
      // Compliance flags derived by the tier questionnaire (classifyTier.js):
      // hipaa, phi, ferpa, cui, ear, itar, human_genomic, ... Captured so the
      // DMP can express the intent behind the tier, not just the tier slug.
      classification_flags: [],

      grant_period: {
        start_date: null,
        end_date: null,
        months: 36 // Default 3-year grant
      },

      retention: {
        schedules: [],
        longest_years: 3,
        // Pre-fills each archive estimate as active estimate × ratio in the
        // EstimateStep UI. Never used by the pricing engine — only the archive
        // estimate the user commits is priced (see lib/pricing.js).
        archive_ratio: 0.7,
        custom_ratio: false
      },

      selected_services: [],
      // Each service entry: { service_slug, estimate, use_subsidy, notes, archive_estimate, acknowledged, sizing }
      // sizing = how a dollar budget was worked out from an hourly rate, or null (lib/serviceFamilies)
      // use_subsidy = slug of an opt-in (non-auto_apply) subsidy, or null

      selected_software: [],
      // Each software entry: { software_slug, note, platforms }
      // platforms = which of their selected services will use this software

      // Reserved: nothing currently writes this (setCostSummary has no callers);
      // totals are computed live from lib/pricing.js. Cleared on a tier change.
      cost_summary: null
    }
  }

  // Computed helpers
  const currentStep = computed(() => session.value.current_step)
  const selectedTier = computed(() => session.value.tier)
  const classificationFlags = computed(() => session.value.classification_flags || [])
  const grantMonths = computed(() => session.value.grant_period.months)

  const selectedServiceSlugs = computed(() =>
    session.value.selected_services.map(s => s.service_slug)
  )

  const selectedSoftwareSlugs = computed(() =>
    session.value.selected_software.map(s => s.software_slug)
  )

  const hasUnsavedChanges = computed(() => {
    // Misnomer: the session autosaves, so this really means "holds selections".
    return session.value.tier !== null ||
           session.value.selected_services.length > 0 ||
           session.value.selected_software.length > 0
  })

  /**
   * Reset session to empty state
   */
  function reset() {
    session.value = createEmptySession()
  }

  /**
   * Update the current step
   */
  function setStep(stepId) {
    session.value.current_step = stepId
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Mark a step as completed
   */
  function completeStep(stepId) {
    if (!session.value.completed_steps.includes(stepId)) {
      session.value.completed_steps.push(stepId)
    }
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * A tier change waiting on the researcher's OK because it would remove
   * selections the new tier doesn't offer. Lives outside `session` so it isn't
   * persisted; WizardView renders the confirm from it, so any entry point (the
   * tier step, the /tier-check questionnaire) gets the same dialog.
   * Shape: { tier, flags, plan } — plan from lib/tierChange.planTierChange.
   */
  const pendingTierChange = ref(null)

  /**
   * Switch tier, dropping only what the new tier doesn't offer (`plan`).
   * Everything else — grant period, software, the other services and their
   * estimates — stays. Progress marks past tier-select reset when the tier
   * actually changes, so the researcher walks forward through steps the new
   * tier may add (retention) instead of jumping past them on the stepper.
   */
  function applyTierChange(tierSlug, flags = [], plan = null) {
    if (session.value.tier !== tierSlug) {
      session.value.completed_steps = session.value.completed_steps.filter(
        s => s === 'welcome' || s === 'tier-select'
      )
    }
    setClassification(tierSlug, flags)
    if (plan) {
      if (plan.services.length) {
        session.value.selected_services = session.value.selected_services.filter(
          s => !plan.services.includes(s.service_slug)
        )
      }
      if (plan.schedules.length) {
        session.value.retention.schedules = session.value.retention.schedules.filter(
          s => !plan.schedules.includes(s)
        )
        session.value.retention.longest_years = plan.longestYears
      }
    }
    session.value.cost_summary = null
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Set the selected tier
   */
  function setTier(tierSlug) {
    session.value.tier = tierSlug
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Set tier + classification flags together. The questionnaire derives both
   * (classifyTier.js); direct tier picks pass [] so flags from an earlier
   * questionnaire run don't linger on a freshly chosen tier.
   */
  function setClassification(tierSlug, flags = []) {
    session.value.tier = tierSlug
    session.value.classification_flags = Array.isArray(flags) ? [...flags] : []
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Set grant period
   */
  function setGrantPeriod(startDate, endDate) {
    session.value.grant_period.start_date = startDate
    session.value.grant_period.end_date = endDate

    if (startDate && endDate) {
      // Counts calendar-month boundaries crossed, ignoring the day of month
      // (Jan 15 -> Feb 14 and Jan 15 -> Feb 16 are both 1). Date-only strings
      // parse as UTC but getMonth() reads local time, so a 1st-of-month date
      // can count as the prior month in US timezones.
      const start = new Date(startDate)
      const end = new Date(endDate)
      const months = (end.getFullYear() - start.getFullYear()) * 12 +
                     (end.getMonth() - start.getMonth())
      session.value.grant_period.months = Math.max(1, months)
    } else {
      session.value.grant_period.months = 36
    }

    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Set grant duration directly in months, no specific dates (period-first).
   * Dates are optional and only echoed in display/DMP — every calculation uses
   * `months`. Setting a duration clears any stale start/end so the DMP doesn't
   * print a range that contradicts the chosen length; the optional date field
   * re-populates them via setGrantPeriod.
   */
  function setGrantMonths(months) {
    session.value.grant_period.months = Math.max(1, Number(months) || 36)
    session.value.grant_period.start_date = null
    session.value.grant_period.end_date = null
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Set retention schedules
   */
  function setRetentionSchedules(scheduleSlugs, longestYears) {
    session.value.retention.schedules = scheduleSlugs
    session.value.retention.longest_years = longestYears
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Set archive ratio
   */
  function setArchiveRatio(ratio, isCustom = false) {
    session.value.retention.archive_ratio = ratio
    session.value.retention.custom_ratio = isCustom
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Add a service to the selection
   */
  function addService(serviceSlug, defaultEstimate = null) {
    if (selectedServiceSlugs.value.includes(serviceSlug)) return

    session.value.selected_services.push({
      service_slug: serviceSlug,
      estimate: defaultEstimate,
      use_subsidy: null,
      notes: '',
      archive_estimate: null,
      acknowledged: false,
      sizing: null
    })
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Remove a service from the selection
   */
  function removeService(serviceSlug) {
    session.value.selected_services = session.value.selected_services.filter(
      s => s.service_slug !== serviceSlug
    )
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Update a service's estimate
   */
  function updateServiceEstimate(serviceSlug, estimate) {
    const service = session.value.selected_services.find(
      s => s.service_slug === serviceSlug
    )
    if (service) {
      service.estimate = estimate
      // A typed figure replaces one worked out from an hourly rate.
      service.sizing = null
      session.value.updated_at = new Date().toISOString()
    }
  }

  /**
   * Budget a pass-through service from an hourly rate (lib/serviceFamilies):
   * { type, hourly_rate, hours_per_month, count }.  Sets the estimate to the
   * monthly dollars it works out to and keeps the working, so every output
   * can say what the figure stands for.
   */
  function updateServiceSizing(serviceSlug, sizing) {
    const service = session.value.selected_services.find(
      s => s.service_slug === serviceSlug
    )
    const clean = normalizeSizing(sizing)
    if (service && clean) {
      service.sizing = clean
      service.estimate = sizingMonthly(clean)
      session.value.updated_at = new Date().toISOString()
    }
  }

  /**
   * Update a service's subsidy selection
   */
  function updateServiceSubsidy(serviceSlug, subsidySlug) {
    const service = session.value.selected_services.find(
      s => s.service_slug === serviceSlug
    )
    if (service) {
      service.use_subsidy = subsidySlug
      session.value.updated_at = new Date().toISOString()
    }
  }

  /**
   * Update a service's archive estimate
   */
  function updateServiceArchiveEstimate(serviceSlug, archiveEstimate) {
    const service = session.value.selected_services.find(
      s => s.service_slug === serviceSlug
    )
    if (service) {
      service.archive_estimate = archiveEstimate
      session.value.updated_at = new Date().toISOString()
    }
  }

  /**
   * Update a service's acknowledgment status
   */
  function updateServiceAcknowledgment(serviceSlug, acknowledged) {
    const service = session.value.selected_services.find(
      s => s.service_slug === serviceSlug
    )
    if (service) {
      service.acknowledged = acknowledged
      session.value.updated_at = new Date().toISOString()
    }
  }

  // =====================================================
  // SOFTWARE SELECTION METHODS
  // =====================================================

  /**
   * Add software to the selection
   */
  function addSoftware(softwareSlug, platforms = []) {
    if (selectedSoftwareSlugs.value.includes(softwareSlug)) return

    session.value.selected_software.push({
      software_slug: softwareSlug,
      note: '',
      platforms: platforms // Which platforms/services they'll use it on
    })
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Remove software from the selection
   */
  function removeSoftware(softwareSlug) {
    session.value.selected_software = session.value.selected_software.filter(
      s => s.software_slug !== softwareSlug
    )
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Toggle software selection
   */
  function toggleSoftware(softwareSlug, platforms = []) {
    if (selectedSoftwareSlugs.value.includes(softwareSlug)) {
      removeSoftware(softwareSlug)
    } else {
      addSoftware(softwareSlug, platforms)
    }
  }

  /**
   * Update software note
   */
  function updateSoftwareNote(softwareSlug, note) {
    const software = session.value.selected_software.find(
      s => s.software_slug === softwareSlug
    )
    if (software) {
      software.note = note
      session.value.updated_at = new Date().toISOString()
    }
  }

  /**
   * Set the calculated cost summary
   */
  function setCostSummary(summary) {
    session.value.cost_summary = summary
    session.value.updated_at = new Date().toISOString()
  }

  /**
   * Save session to localStorage
   */
  function saveToLocalStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session.value))
    } catch (e) {
      console.warn('Failed to save session to localStorage:', e)
    }
  }

  /**
   * Load session from localStorage
   */
  function loadFromLocalStorage() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        // Merge with defaults to handle schema changes. Shallow: a saved
        // grant_period/retention object replaces the default wholesale, so a
        // key added inside one of those stays undefined for old sessions.
        session.value = migrateLegacySlugs({ ...createEmptySession(), ...parsed })
        return true
      }
    } catch (e) {
      console.warn('Failed to load session from localStorage:', e)
    }
    return false
  }

  /**
   * Export session as JSON string. Note export_version here is a separate
   * format from the slate's schema_version '1.2' file (useExport.exportJSON).
   */
  function exportSession(templateVersion, institutionName) {
    return JSON.stringify({
      export_version: '1.0',
      exported_at: new Date().toISOString(),
      template_version: templateVersion,
      institution: institutionName,
      session: session.value
    }, null, 2)
  }

  /**
   * Import session from JSON string
   */
  function importSession(jsonString) {
    try {
      const data = JSON.parse(jsonString)
      if (data.session) {
        session.value = migrateLegacySlugs({ ...createEmptySession(), ...data.session })
        saveToLocalStorage()
        return true
      }
    } catch (e) {
      console.error('Failed to import session:', e)
    }
    return false
  }

  // Auto-save on changes
  watch(session, saveToLocalStorage, { deep: true })

  return {
    // State
    session,
    pendingTierChange,

    // Computed
    currentStep,
    selectedTier,
    classificationFlags,
    grantMonths,
    selectedServiceSlugs,
    selectedSoftwareSlugs,
    hasUnsavedChanges,

    // Methods
    reset,
    setStep,
    completeStep,
    applyTierChange,
    setTier,
    setClassification,
    setGrantPeriod,
    setGrantMonths,
    setRetentionSchedules,
    setArchiveRatio,
    addService,
    removeService,
    updateServiceEstimate,
    updateServiceSizing,
    updateServiceSubsidy,
    updateServiceArchiveEstimate,
    updateServiceAcknowledgment,
    addSoftware,
    removeSoftware,
    toggleSoftware,
    updateSoftwareNote,
    setCostSummary,
    saveToLocalStorage,
    loadFromLocalStorage,
    exportSession,
    importSession
  }
})
