import { computed } from 'vue'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useSlateStore } from '@/stores/slateStore'
import { effectiveArchiveEstimate, sessionPricingContext, sessionSoftwareLines } from '@/lib/pricing'
import { planTierChange, planRemovesSomething, resolveStep } from '@/lib/tierChange'

/**
 * Wizard step definitions, in flow order. `id` is the key into WizardView's
 * stepComponents map and the value persisted as session.current_step.
 * resolveStep (lib/tierChange) uses this order to map a stale step onto the
 * nearest one the current tier's flow has.
 */
const ALL_STEPS = [
  {
    id: 'welcome',
    label: 'Welcome',
    component: 'WelcomeStep'
  },
  {
    id: 'tier-select',
    label: 'Data Tier',
    component: 'TierSelectStep'
  },
  {
    id: 'grant-period',
    label: 'Grant Period',
    component: 'GrantPeriodStep'
  },
  {
    id: 'retention',
    label: 'Retention',
    component: 'RetentionStep'
  },
  {
    id: 'service-select',
    label: 'Services',
    component: 'ServiceSelectStep'
  },
  {
    id: 'software',
    label: 'Software',
    component: 'SoftwareStep'
  },
  {
    id: 'estimate',
    label: 'Estimates',
    component: 'EstimateStep'
  },
  {
    id: 'results',
    label: 'Results',
    component: 'ResultsStep'
  }
]

// Consultation step for restricted tier (replaces normal flow)
const CONSULTATION_STEP = {
  id: 'consultation',
  label: 'Consultation',
  component: 'ConsultationStep'
}

export function useWizard() {
  const configStore = useConfigStore()
  const sessionStore = useSessionStore()
  const slateStore = useSlateStore()

  /**
   * Get the currently selected tier config
   */
  const selectedTierConfig = computed(() => {
    if (!sessionStore.selectedTier) return null
    return configStore.tiersBySlug[sessionStore.selectedTier]
  })

  /**
   * Check if current tier requires consultation (restricted)
   */
  const requiresConsultation = computed(() => {
    return selectedTierConfig.value?.consultation_required === true
  })

  /**
   * Get the active steps based on selected tier
   */
  const activeSteps = computed(() => {
    const tier = selectedTierConfig.value

    // If restricted tier selected, short-circuit to consultation
    if (requiresConsultation.value) {
      return [
        ALL_STEPS[0], // welcome
        ALL_STEPS[1], // tier-select
        CONSULTATION_STEP
      ]
    }

    // Filter steps based on tier requirements
    return ALL_STEPS.filter(step => {
      // Always show welcome, tier-select, service-select, software, estimate, results
      if (['welcome', 'tier-select', 'service-select', 'software', 'estimate', 'results'].includes(step.id)) {
        return true
      }

      // Grant period - skip if consultation required (already handled above)
      if (step.id === 'grant-period') {
        return true
      }

      // Retention - only show if tier requires retention questions
      if (step.id === 'retention') {
        return tier?.retention_questions_required === true
      }

      return true
    })
  })

  /**
   * Get current step index
   */
  const currentStepIndex = computed(() => {
    return activeSteps.value.findIndex(s => s.id === sessionStore.currentStep)
  })

  /**
   * Get current step config
   */
  const currentStepConfig = computed(() => {
    return activeSteps.value.find(s => s.id === sessionStore.currentStep) || activeSteps.value[0]
  })

  /**
   * Check if can proceed to next step
   */
  const canProceed = computed(() => {
    const step = sessionStore.currentStep

    switch (step) {
      case 'welcome':
        return true

      case 'tier-select':
        return !!sessionStore.selectedTier

      case 'grant-period':
        return true

      case 'retention':
        return sessionStore.session.retention.schedules.length > 0

      case 'service-select':
        return sessionStore.session.selected_services.length > 0

      case 'software':
        // Software step is optional - always allow proceeding
        return true

      case 'estimate':
        // Check all services have estimates
        const hasAllEstimates = sessionStore.session.selected_services.every(s => s.estimate > 0)

        // Check all services requiring acknowledgment have been acknowledged
        const allAcknowledged = sessionStore.session.selected_services.every(s => {
          const serviceConfig = configStore.servicesBySlug[s.service_slug]
          if (serviceConfig?.acknowledgment?.required) {
            return s.acknowledged === true
          }
          return true
        })

        return hasAllEstimates && allAcknowledged

      case 'results':
      case 'consultation':
        return true

      default:
        return false
    }
  })

  /**
   * Check if there's a next step
   */
  const hasNextStep = computed(() => {
    return currentStepIndex.value < activeSteps.value.length - 1
  })

  /**
   * Check if there's a previous step
   */
  const hasPreviousStep = computed(() => {
    return currentStepIndex.value > 0
  })

  /**
   * Whether the Back/Continue nav should show for the current step. Welcome has
   * its own CTA; results and consultation are terminal. Single source of truth
   * so the wizard and the slate footer (which now hosts the teleported nav) agree
   * on when to show it — they can't drift apart.
   */
  const showStepNav = computed(() => {
    const step = sessionStore.currentStep
    return step !== 'welcome' && step !== 'results' && step !== 'consultation'
  })

  /**
   * Navigate to a step. Moving around never deletes anything — Back and the
   * stepper just change the view. The only thing that prunes selections is a
   * tier change (chooseTier), and only what the new tier doesn't offer.
   */
  function navigateTo(stepId) {
    if (!activeSteps.value.some(s => s.id === stepId)) {
      console.warn(`Step "${stepId}" is not in active steps`)
      return
    }
    sessionStore.setStep(stepId)
  }

  /**
   * Snap current_step onto a step the active flow has. WizardView calls this
   * whenever the flow changes (tier switch, restored session).
   */
  function normalizeCurrentStep() {
    const ids = activeSteps.value.map(s => s.id)
    const resolved = resolveStep(sessionStore.currentStep, ids, ALL_STEPS.map(s => s.id))
    if (resolved !== sessionStore.currentStep) sessionStore.setStep(resolved)
  }

  /**
   * Choose a tier — the one path for the tier step AND the /tier-check
   * questionnaire. If the switch would drop selections the new tier doesn't
   * offer, it parks as sessionStore.pendingTierChange for WizardView's confirm
   * dialog and returns false; otherwise it applies and returns true.
   */
  function chooseTier(tierSlug, flags = []) {
    const plan = planTierChange(
      sessionStore.session,
      tierSlug,
      configStore.config?.mappings || [],
      configStore.config?.retention?.schedules || []
    )
    if (sessionStore.selectedTier !== tierSlug && planRemovesSomething(plan)) {
      sessionStore.pendingTierChange = { tier: tierSlug, flags, plan }
      return false
    }
    sessionStore.pendingTierChange = null
    sessionStore.applyTierChange(tierSlug, flags, plan)
    return true
  }

  /** Researcher OK'd the pending tier change — apply it, pruning included. */
  function confirmTierChange() {
    const pending = sessionStore.pendingTierChange
    if (!pending) return
    sessionStore.pendingTierChange = null
    sessionStore.applyTierChange(pending.tier, pending.flags, pending.plan)
  }

  /** Researcher backed out — keep the old tier and everything with it. */
  function cancelTierChange() {
    sessionStore.pendingTierChange = null
  }

  /**
   * The step right after tier-select in the current flow: grant-period for a
   * normal tier, consultation for a restricted one. Where an outside tier pick
   * (the questionnaire) should land.
   */
  function stepAfterTier() {
    const ids = activeSteps.value.map(s => s.id)
    return ids[ids.indexOf('tier-select') + 1] || 'tier-select'
  }

  /**
   * Sync wizard selections to the slate store. Called by WizardView's deep
   * watcher on every selection change, and again on the estimate -> results hop.
   */
  function syncToSlate() {
    // Idempotent mirror of the wizard's selections into the slate, so the slate
    // bar reflects what you've picked AS YOU GO — driven by a watcher on every
    // selection change. Drop the wizard's prior contribution, then re-add it as
    // SEPARATE items: merging into an explore item for the same service would
    // hand the wizard's quantity to an item tagged with the calculator's
    // source, which the next sync can't remove — so it would balloon.
    // Explore/calculator items are left untouched; slate software is
    // wizard-only so it's rebuilt wholesale.
    //
    // The wizard session is the source of truth for wizard items. Editing one
    // on the slate writes back to the session (SlateFooter), then lands here.
    slateStore.removeItemsBySource(['wizard', 'wizard-archive'])
    slateStore.clearSoftware()

    const { archiveYears, archiveRatio } = sessionPricingContext(
      sessionStore.session,
      configStore.config?.retention?.schedules || []
    )

    for (const selection of sessionStore.session.selected_services) {
      const serviceConfig = configStore.servicesBySlug[selection.service_slug]
      if (!serviceConfig) continue

      // Main service, priced with the opt-in subsidy Results uses.
      slateStore.addItemSeparate({
        service: selection.service_slug,
        quantity: selection.estimate || 0,
        unit: serviceConfig.cost_model?.unit_label || 'units',
        subsidy: selection.use_subsidy || null,
        // How a dollar budget was worked out from an hourly rate, if it was.
        sizing: selection.sizing || null,
        fromCalculator: 'wizard',
        calculatorInputs: {
          subsidy: selection.use_subsidy,
          acknowledged: selection.acknowledged,
          notes: selection.notes
        }
      })

      // Archive tail — the typed size, or the suggestion a blank field shows
      // (same rule Results prices by). Tagged with archiveYears so the slate
      // keeps it out of the per-year total and sums it after the grant.
      const archiveEstimate = effectiveArchiveEstimate(selection, archiveRatio)
      const archiveSlug = serviceConfig.archive_option?.service_slug
      const archiveConfig = archiveSlug ? configStore.servicesBySlug[archiveSlug] : null
      if (archiveYears > 0 && archiveEstimate > 0 && archiveConfig) {
        slateStore.addItemSeparate({
          service: archiveSlug,
          quantity: archiveEstimate,
          unit: archiveConfig.cost_model?.unit_label || 'units',
          archiveYears,
          fromCalculator: 'wizard-archive',
          calculatorInputs: {
            parentService: selection.service_slug
          }
        })
      }
    }

    // Software: same mapping the Results budget uses (lib/pricing).
    for (const line of sessionSoftwareLines(
      sessionStore.session.selected_software,
      configStore.config?.software?.software || []
    )) {
      slateStore.addSoftware(line)
    }
  }

  /**
   * Edit a slate item's quantity. Wizard items mirror the wizard session, which
   * is the source of truth, so the edit goes there first (the estimate, or the
   * parent service's archive_estimate) and Results, the DMP and the next sync
   * all see it. Before, the slate changed alone and the next sync put the old
   * number back. Explore/calculator items just change on the slate.
   */
  function updateSlateQuantity(itemId, quantity) {
    const item = slateStore.slate.items.find(i => i.id === itemId)
    if (!item) return
    if (item.fromCalculator === 'wizard') {
      sessionStore.updateServiceEstimate(item.service, quantity)
    } else if (item.fromCalculator === 'wizard-archive' && item.calculatorInputs?.parentService) {
      sessionStore.updateServiceArchiveEstimate(item.calculatorInputs.parentService, quantity)
    }
    slateStore.updateQuantity(itemId, quantity)
  }

  /**
   * Go to next step
   */
  function nextStep() {
    if (!canProceed.value || !hasNextStep.value || currentStepIndex.value < 0) return

    // Mark current step as completed
    sessionStore.completeStep(sessionStore.currentStep)

    // Sync to slate when moving from estimate to results
    if (sessionStore.currentStep === 'estimate') {
      syncToSlate()
    }

    // Move to next step
    const nextIndex = currentStepIndex.value + 1
    const nextStepConfig = activeSteps.value[nextIndex]
    sessionStore.setStep(nextStepConfig.id)
  }

  /**
   * Go to previous step
   */
  function previousStep() {
    if (!hasPreviousStep.value) return

    const prevIndex = currentStepIndex.value - 1
    const prevStepConfig = activeSteps.value[prevIndex]
    navigateTo(prevStepConfig.id)
  }

  return {
    // State
    activeSteps,
    currentStepIndex,
    currentStepConfig,
    selectedTierConfig,
    requiresConsultation,
    canProceed,
    hasNextStep,
    hasPreviousStep,
    showStepNav,

    // Methods
    navigateTo,
    nextStep,
    previousStep,
    normalizeCurrentStep,
    chooseTier,
    confirmTierChange,
    cancelTierChange,
    stepAfterTier,
    syncToSlate,
    updateSlateQuantity
  }
}
