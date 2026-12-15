<script setup>
// Desktop menus: one trigger per group in config/navigation.yaml, each opening
// a panel with the group's lead card, entries and (for AI) catalog columns.
//
// Pattern: disclosure buttons, not role="menu".  The panels hold ordinary
// links and a button, so Tab walks them the way it walks any page; Esc closes
// and returns focus to the trigger; ArrowDown on a trigger opens and moves in.
// Mouse users get hover intent (a short delay to open, a longer grace to
// close, instant switching once one is open), so sweeping the cursor across
// the bar doesn't flash panels.  A click right after a hover-open keeps the
// panel open instead of toggling it shut under the cursor.
//
// Panels position against the nearest `relative` ancestor (AppHeader's bar
// row): a catalog group spans the row; the rest sit under their trigger,
// clamped so they never run off the edge.
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronDown } from 'lucide-vue-next'
import { useMotion } from '@/composables/useMotion'
import { useHeaderNav } from '@/composables/useHeaderNav'
import { navIcon } from './icons'
import NavGroupContent from './NavGroupContent.vue'

const route = useRoute()
const { motionEnabled } = useMotion()
const { groups, activeGroupId, plan, guides, isGuideDone, resetPlan } = useHeaderNav()

const openId = ref(null)
const panelLeft = ref(0)
const rootRef = ref(null)
const panelRef = ref(null)
const triggerRefs = {}

const OPEN_DELAY = 140
const CLOSE_GRACE = 220
let openTimer = null
let closeTimer = null
let hoverOpenedAt = 0

const openGroup = computed(() => groups.value.find(g => g.id === openId.value) || null)
const isWide = (g) => g?.sections?.length > 0

function clearTimers() {
  clearTimeout(openTimer); clearTimeout(closeTimer)
  openTimer = closeTimer = null
}

async function open(id) {
  openId.value = id
  await nextTick()
  place()
}

function close({ focusTrigger = false } = {}) {
  const id = openId.value
  clearTimers()
  openId.value = null
  if (focusTrigger && id) triggerRefs[id]?.focus()
}

function place() {
  const g = openGroup.value
  const panel = panelRef.value
  const trigger = triggerRefs[openId.value]
  const anchor = panel?.offsetParent
  if (!g || !panel || !trigger || !anchor) return
  if (isWide(g)) { panelLeft.value = 0; return }
  const a = anchor.getBoundingClientRect()
  const t = trigger.getBoundingClientRect()
  const want = t.left - a.left - 12
  panelLeft.value = Math.max(0, Math.min(want, a.width - panel.offsetWidth))
}

// ---- pointer (hover intent) ----
function onTriggerEnter(id, e) {
  if (e.pointerType !== 'mouse') return
  clearTimeout(closeTimer)
  if (openId.value && openId.value !== id) { open(id); hoverOpenedAt = Date.now(); return }
  if (openId.value === id) return
  clearTimeout(openTimer)
  openTimer = setTimeout(() => { open(id); hoverOpenedAt = Date.now() }, OPEN_DELAY)
}
function onAreaLeave(e) {
  if (e.pointerType !== 'mouse') return
  clearTimeout(openTimer)
  if (!openId.value) return
  clearTimeout(closeTimer)
  closeTimer = setTimeout(() => { openId.value = null }, CLOSE_GRACE)
}
function onAreaEnter(e) {
  if (e.pointerType === 'mouse') clearTimeout(closeTimer)
}

// ---- click / keyboard ----
function onTriggerClick(id) {
  clearTimers()
  if (openId.value === id) {
    // The hover opened it a moment ago; this click is the same intent.
    if (Date.now() - hoverOpenedAt < 600) return
    close()
  } else {
    open(id)
  }
}

async function onTriggerKeydown(id, e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (openId.value !== id) await open(id)
    panelRef.value?.querySelector('a, button')?.focus()
  } else if (e.key === 'Escape' && openId.value) {
    e.preventDefault()
    close({ focusTrigger: true })
  }
}

function onPanelKeydown(e) {
  if (e.key === 'Escape') { e.preventDefault(); close({ focusTrigger: true }) }
}

// Focus leaving the whole nav (Tab past the last link) closes it.
function onFocusOut(e) {
  if (openId.value && rootRef.value && !rootRef.value.contains(e.relatedTarget)) close()
}

function onDocPointerDown(e) {
  if (openId.value && rootRef.value && !rootRef.value.contains(e.target)) close()
}

function onResetPlan() {
  if (resetPlan()) close()
}

watch(() => route.fullPath, () => close())

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointerDown)
  window.addEventListener('resize', place)
})
onUnmounted(() => {
  clearTimers()
  document.removeEventListener('pointerdown', onDocPointerDown)
  window.removeEventListener('resize', place)
})
</script>

<template>
  <nav
    ref="rootRef"
    aria-label="Main"
    class="header-nav flex items-stretch self-stretch"
    @focusout="onFocusOut"
    @pointerleave="onAreaLeave"
    @pointerenter="onAreaEnter"
  >
    <ul class="flex items-stretch gap-1" role="list">
      <li v-for="g in groups" :key="g.id" class="flex">
        <button
          :ref="(el) => { if (el) triggerRefs[g.id] = el }"
          type="button"
          class="nav-trigger group/trig relative flex items-center px-1 text-sm font-medium transition-colors focus-visible:outline-none"
          :class="[
            openId === g.id || activeGroupId === g.id ? 'text-primary' : 'text-text-secondary hover:text-text',
            isWide(g) ? 'nav-trigger--feature' : ''
          ]"
          :aria-expanded="openId === g.id"
          :aria-controls="`nav-panel-${g.id}`"
          @pointerenter="onTriggerEnter(g.id, $event)"
          @click="onTriggerClick(g.id)"
          @keydown="onTriggerKeydown(g.id, $event)"
        >
          <span class="nav-pill flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors group-focus-visible/trig:outline-2 group-focus-visible/trig:outline-primary group-focus-visible/trig:outline-offset-1">
            <component :is="navIcon(g.icon)" v-if="navIcon(g.icon)" class="w-4 h-4" aria-hidden="true" />
            <span>{{ g.label }}</span>
            <ChevronDown
              class="w-3.5 h-3.5 opacity-60 transition-transform"
              :class="openId === g.id ? 'rotate-180' : ''"
              aria-hidden="true"
            />
          </span>
          <!-- "You are here" bar, sitting on the header's bottom rule. -->
          <span
            class="absolute inset-x-3 -bottom-px h-0.5 rounded-full transition-colors"
            :class="activeGroupId === g.id ? 'bg-primary' : 'bg-transparent'"
            aria-hidden="true"
          />
        </button>
      </li>
    </ul>

    <Transition
      :css="motionEnabled"
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0 -translate-y-1"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="opacity-0 -translate-y-1"
    >
      <div
        v-if="openGroup"
        :id="`nav-panel-${openGroup.id}`"
        ref="panelRef"
        :key="openGroup.id"
        class="nav-panel absolute top-full z-50 mt-px max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain rounded-b-xl border border-t-0 border-border bg-surface shadow-xl"
        :class="isWide(openGroup) ? 'inset-x-0' : 'w-max max-w-full'"
        :style="isWide(openGroup) ? null : { left: panelLeft + 'px' }"
        :aria-label="openGroup.label"
        role="region"
        @keydown="onPanelKeydown"
      >
        <!-- Accent rule: the panel's one flourish, in the skin's primary. -->
        <div class="h-0.5 bg-primary" aria-hidden="true" />
        <NavGroupContent
          :group="openGroup"
          :plan="plan"
          :guides="guides"
          :is-guide-done="isGuideDone"
          layout="panel"
          @navigate="close()"
          @reset-plan="onResetPlan"
        />
      </div>
    </Transition>
  </nav>
</template>

<style scoped>
/* The catalog menu (AI) is the feature: a quiet tinted pill, so it reads as
   the second front door rather than one more link. */
.nav-trigger:hover .nav-pill,
.nav-trigger[aria-expanded="true"] .nav-pill {
  background: var(--color-surface-alt);
}
.nav-trigger--feature .nav-pill {
  background: color-mix(in srgb, var(--color-primary) 9%, transparent);
}
.nav-trigger--feature:hover .nav-pill,
.nav-trigger--feature[aria-expanded="true"] .nav-pill {
  background: color-mix(in srgb, var(--color-primary) 16%, transparent);
}
</style>
