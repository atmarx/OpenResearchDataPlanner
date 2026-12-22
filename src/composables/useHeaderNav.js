import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useDraftsStore } from '@/stores/draftsStore'
import { useAiGuidanceStore } from '@/ai-guidance/stores/aiGuidanceStore'
import { useWizard } from '@/composables/useWizard'
import { resolveNavigation, groupForPath, nextCoreGuide } from '@/lib/navigation'

/**
 * Everything the header's menus draw, live: the groups from
 * config/navigation.yaml (+ the AI catalog), which group the current page is
 * in, and each lead card's state — where the plan is, and which AI guide is
 * next.  Shared by the desktop bar and the phone sheet so the two never
 * disagree.
 */
export function useHeaderNav() {
  const route = useRoute()
  const configStore = useConfigStore()
  const sessionStore = useSessionStore()
  const draftsStore = useDraftsStore()
  const aiStore = useAiGuidanceStore()
  const { activeSteps, currentStepIndex, currentStepConfig } = useWizard()

  const groups = computed(() => resolveNavigation(configStore.config))
  const activeGroupId = computed(() => groupForPath(groups.value, route.path))

  // The plan: not started until something's been chosen or the wizard has moved
  // past Welcome.  Step numbers count the way the wizard's own stepper does
  // (Welcome is step 1), so the menu and the page never disagree.
  const plan = computed(() => {
    const steps = activeSteps.value
    const idx = currentStepIndex.value
    const started = sessionStore.hasUnsavedChanges || currentStepIndex.value > 0
    const tier = sessionStore.selectedTier ? configStore.tiersBySlug?.[sessionStore.selectedTier] : null
    return {
      started,
      step: idx >= 0 ? idx + 1 : 0,
      total: steps.length,
      stepLabel: idx >= 0 ? currentStepConfig.value?.label : null,
      tierLabel: tier ? [tier.short_name, tier.name].filter(Boolean).join(' · ') : null,
      canStartNew: draftsStore.hasContent
    }
  })

  const guides = computed(() => {
    const ai = groups.value.find(g => g.sections.length)
    if (!ai) return null
    return nextCoreGuide(ai.sections, (key) => aiStore.isAppletComplete(key))
  })

  function isGuideDone(storeKey) {
    return aiStore.isAppletComplete(storeKey)
  }

  // The plan you had stays in "Your plans", so there's nothing to confirm.
  function startNewPlan() {
    draftsStore.startNew()
  }

  return { groups, activeGroupId, plan, guides, isGuideDone, startNewPlan }
}
