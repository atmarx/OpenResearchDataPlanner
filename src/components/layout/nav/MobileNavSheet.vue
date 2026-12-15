<script setup>
// Phone / narrow-tablet menu: the same groups as the desktop bar, stacked, with
// their blurbs and lead cards, the AI catalog folded into sections, and display
// settings at the foot (the gear doesn't fit the bar below lg).  Opens under
// the header, which stays put; the page behind doesn't scroll while it's open.
import { ref, watch, nextTick, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useMotion } from '@/composables/useMotion'
import { useHeaderNav } from '@/composables/useHeaderNav'
import NavGroupContent from './NavGroupContent.vue'
import DisplaySettings from '@/components/layout/DisplaySettings.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  // px from the viewport top to the header's bottom edge
  top: { type: Number, default: 0 }
})
const emit = defineEmits(['close', 'open-backgrounds'])

const route = useRoute()
const { motionEnabled } = useMotion()
const { groups, plan, guides, isGuideDone, resetPlan } = useHeaderNav()
const sheetRef = ref(null)

function onResetPlan() {
  if (resetPlan()) emit('close')
}

function onKeydown(e) {
  if (e.key === 'Escape') { e.preventDefault(); emit('close') }
}

watch(() => route.fullPath, () => emit('close'))

watch(() => props.open, async (isOpen) => {
  document.documentElement.style.overflow = isOpen ? 'hidden' : ''
  if (isOpen) {
    await nextTick()
    sheetRef.value?.querySelector('a, button, summary')?.focus()
  }
})

onUnmounted(() => { document.documentElement.style.overflow = '' })
</script>

<template>
  <Transition
    :css="motionEnabled"
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0 -translate-y-2"
    leave-active-class="transition duration-150 ease-in"
    leave-to-class="opacity-0 -translate-y-2"
  >
    <div
      v-if="open"
      id="mobile-nav"
      ref="sheetRef"
      class="fixed inset-x-0 bottom-0 z-40 overflow-y-auto overscroll-contain border-t border-border bg-surface"
      :style="{ top: top + 'px' }"
      role="region"
      aria-label="Menu"
      @keydown="onKeydown"
    >
      <div class="h-0.5 bg-primary" aria-hidden="true" />
      <div class="mx-auto max-w-2xl px-4 py-5 space-y-8">
        <section v-for="g in groups" :key="g.id" :aria-labelledby="`m-nav-${g.id}`">
          <h2 :id="`m-nav-${g.id}`" class="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">
            {{ g.label }}
          </h2>
          <NavGroupContent
            :group="g"
            :plan="plan"
            :guides="guides"
            :is-guide-done="isGuideDone"
            layout="sheet"
            @navigate="emit('close')"
            @reset-plan="onResetPlan"
          />
        </section>

        <section aria-labelledby="m-nav-display" class="border-t border-border pt-6">
          <h2 id="m-nav-display" class="mb-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
            Display
          </h2>
          <DisplaySettings @open-backgrounds="emit('open-backgrounds')" />
        </section>
      </div>
    </div>
  </Transition>
</template>
