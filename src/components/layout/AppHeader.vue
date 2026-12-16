<script setup>
// The header: one row.  Logo and site title read as one lockup on the left; the
// menus from config/navigation.yaml sit in the middle (lg+); display settings
// behind the gear on the right.  Below lg the menus and the settings move into
// one "Menu" sheet, so a phone gets a 56px bar instead of three stacked rows.
//
// "Start over" used to live here, beside the gear, whenever a plan was in
// progress.  It's the plan's action, so it now sits on the Plan menu's lead
// card (and the same card in the phone menu).
import { useConfigStore } from '@/stores/configStore'
import { ref, computed, onMounted, onUnmounted } from 'vue'
import BackgroundPickerModal from '@/components/layout/BackgroundPickerModal.vue'
import DisplaySettings from '@/components/layout/DisplaySettings.vue'
import HeaderNav from '@/components/layout/nav/HeaderNav.vue'
import MobileNavSheet from '@/components/layout/nav/MobileNavSheet.vue'
import { Settings, Menu, X } from 'lucide-vue-next'

const configStore = useConfigStore()

// Shrink-on-scroll with HYSTERESIS. A single threshold is a feedback trap: the
// header collapses when scrollY crosses it, which shortens the document and
// drags scrollY back across the SAME line — an endless sub-pixel wobble
// whenever the resting scroll sits near it. The wizard's tier step lands right
// there, which was the "jiggle" (and a Playwright "element is not stable"
// timeout). Two thresholds with a dead-band far wider than the header's own
// height change mean the collapse can never re-trigger its own inverse: engage
// past 64px, release under 8px, hold state in the 56px band between.
const isScrolled = ref(false)
const ENGAGE_AT = 64
const RELEASE_AT = 8

function handleScroll() {
  const y = window.scrollY
  if (!isScrolled.value && y > ENGAGE_AT) isScrolled.value = true
  else if (isScrolled.value && y < RELEASE_AT) isScrolled.value = false
}

// Settings popover (gear, lg+). Closes on outside-click / Esc.
const settingsOpen = ref(false)
const settingsRef = ref(null)
function closeSettingsOnOutside(e) {
  if (settingsOpen.value && settingsRef.value && !settingsRef.value.contains(e.target)) {
    settingsOpen.value = false
  }
}
function closeSettingsOnEsc(e) {
  if (e.key === 'Escape') settingsOpen.value = false
}

// Phone menu. Its top edge is the header's bottom edge, measured on open (the
// demo site bar above, if any, shifts it).
const headerRef = ref(null)
const menuOpen = ref(false)
const menuTop = ref(0)
const menuButtonRef = ref(null)
function toggleMenu() {
  if (!menuOpen.value) menuTop.value = headerRef.value?.getBoundingClientRect().bottom ?? 0
  menuOpen.value = !menuOpen.value
}
function closeMenu() {
  if (!menuOpen.value) return
  menuOpen.value = false
  menuButtonRef.value?.focus()
}

// The sheet belongs to narrow screens; widening past lg closes it.
let lgQuery = null
function onLgChange(e) { if (e.matches) menuOpen.value = false }

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  handleScroll() // seed state when the page loads already scrolled (reload, back-nav)
  document.addEventListener('click', closeSettingsOnOutside)
  document.addEventListener('keydown', closeSettingsOnEsc)
  lgQuery = window.matchMedia('(min-width: 1024px)')
  lgQuery.addEventListener('change', onLgChange)
})

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll)
  document.removeEventListener('click', closeSettingsOnOutside)
  document.removeEventListener('keydown', closeSettingsOnEsc)
  lgQuery?.removeEventListener('change', onLgChange)
})

const institutionName = computed(() =>
  configStore.config?.meta?.institution?.name || 'Research Institution'
)
const institutionLogo = computed(() =>
  configStore.config?.meta?.institution?.logo
)
const institutionLogoDark = computed(() =>
  configStore.config?.meta?.institution?.logo_dark
)
const siteTitle = computed(() =>
  configStore.config?.meta?.site?.title || 'Research Data Planner'
)

const backgroundModalOpen = ref(false)
function openBackgroundPicker() {
  settingsOpen.value = false
  menuOpen.value = false
  backgroundModalOpen.value = true
}
</script>

<template>
  <!-- Header is a raised surface; bg-surface + border-border flip themselves
       under .dark and under any institution skin. The bar is full-bleed like
       the footer; the content is capped at max-w-7xl so it lines up with the
       footer column. -->
  <header
    ref="headerRef"
    class="sticky top-[var(--site-bar-height,0px)] z-50 bg-surface"
  >
    <div class="border-b border-border px-4 sm:px-6">
      <div
        class="relative max-w-7xl mx-auto flex items-stretch gap-2 lg:gap-4 transition-[height] duration-200"
        :class="isScrolled ? 'h-14' : 'h-16 lg:h-[4.5rem]'"
      >
        <!-- Lockup: who runs it │ what it is. One link home. The title is not
             the page's h1 — every page carries its own. -->
        <router-link
          to="/"
          class="flex min-w-0 items-center gap-2 sm:gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :aria-label="`${siteTitle}, ${institutionName} — home`"
        >
          <!-- A logo with a dark wordmark vanishes on the dark theme; a school
               can supply institution.logo_dark and the header swaps to it. -->
          <img
            v-if="institutionLogo"
            :src="institutionLogo"
            :alt="institutionName"
            class="w-auto flex-none transition-[height] duration-200"
            :class="[isScrolled ? 'h-9 lg:h-10' : 'h-9 sm:h-11 lg:h-14', institutionLogoDark ? 'dark:hidden' : '']"
          />
          <img
            v-if="institutionLogo && institutionLogoDark"
            :src="institutionLogoDark"
            :alt="institutionName"
            class="hidden w-auto flex-none transition-[height] duration-200 dark:block"
            :class="isScrolled ? 'h-9 lg:h-10' : 'h-9 sm:h-11 lg:h-14'"
          />
          <span v-else class="text-sm text-text-muted flex-none">{{ institutionName }}</span>
          <span class="h-7 w-px flex-none bg-border-strong" aria-hidden="true" />
          <span
            class="truncate font-semibold tracking-tight text-text transition-all duration-200"
            :class="isScrolled ? 'text-sm sm:text-base' : 'text-sm sm:text-lg'"
          >{{ siteTitle }}</span>
        </router-link>

        <!-- Menus (lg+), centered in the space between lockup and controls. -->
        <div class="hidden lg:flex flex-1 justify-center">
          <HeaderNav />
        </div>
        <div class="flex-1 lg:hidden" />

        <!-- Controls -->
        <div class="flex flex-none items-center gap-1">
          <!-- Display settings (lg+; below lg they live in the menu sheet) -->
          <div class="relative hidden lg:block" ref="settingsRef">
            <button
              type="button"
              @click="settingsOpen = !settingsOpen"
              class="p-2 rounded-lg transition-colors hover:bg-surface-alt"
              :class="settingsOpen ? 'bg-primary/10 hover:bg-primary/20 text-text' : 'text-text-muted hover:text-text'"
              :aria-expanded="settingsOpen"
              aria-controls="display-settings"
              aria-label="Display settings"
              title="Display settings"
            >
              <Settings class="w-5 h-5" />
            </button>
            <div
              v-if="settingsOpen"
              id="display-settings"
              class="absolute right-0 mt-2 w-64 rounded-lg border border-border bg-surface shadow-lg z-50 p-3"
              role="region"
              aria-label="Display settings"
            >
              <DisplaySettings @open-backgrounds="openBackgroundPicker" />
            </div>
          </div>

          <!-- Menu (below lg) -->
          <button
            ref="menuButtonRef"
            type="button"
            class="lg:hidden inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors"
            :class="menuOpen ? 'bg-primary/10 text-primary' : 'text-text hover:bg-surface-alt'"
            :aria-expanded="menuOpen"
            aria-controls="mobile-nav"
            @click="toggleMenu"
          >
            <component :is="menuOpen ? X : Menu" class="w-5 h-5" aria-hidden="true" />
            {{ menuOpen ? 'Close' : 'Menu' }}
          </button>
        </div>
      </div>
    </div>

    <MobileNavSheet
      class="lg:hidden"
      :open="menuOpen"
      :top="menuTop"
      @close="closeMenu"
      @open-backgrounds="openBackgroundPicker"
    />

    <BackgroundPickerModal
      v-if="backgroundModalOpen"
      @close="backgroundModalOpen = false"
    />
  </header>
</template>
