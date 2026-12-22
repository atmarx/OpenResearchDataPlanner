<script setup>
import { onMounted, watch, computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { useDraftsStore } from '@/stores/draftsStore'
import { useSlateStore } from '@/stores/slateStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useHeroBackgrounds } from '@/composables/useHeroBackgrounds'
import { initSkin } from '@/composables/useSkin'

import GetHelpModal from '@/components/layout/GetHelpModal.vue'
import EditLayer from '@/components/edits/EditLayer.vue'
import DraftBar from '@/components/layout/DraftBar.vue'
import { MessageCircle } from 'lucide-vue-next'

const configStore = useConfigStore()
const sessionStore = useSessionStore()
const slateStore = useSlateStore()
const preferencesStore = usePreferencesStore()

const showHelpModal = ref(false)
const route = useRoute()
const helpEnabled = computed(() => {
  // The floating button is help for researchers; staff pages don't carry it.
  if (route.meta?.staff) return false
  const g = configStore.config?.help?.global
  return g?.show_help_cta && g?.floating_button?.enabled
})

// Hero backgrounds: normalized list from config + overlay darkness.
const { backgrounds, overlay: heroOverlay } = useHeroBackgrounds()

// "Surprise me" pick — chosen ONCE per session so it stays put across
// navigation (a re-pick on every route change would be jarring) and comes up
// fresh on the next visit. Seeded the first time the config yields a list.
const sessionRandom = ref(null)
watch(
  backgrounds,
  (list) => {
    if (!sessionRandom.value && list.length) {
      sessionRandom.value = list[Math.floor(Math.random() * list.length)]
    }
  },
  { immediate: true }
)

// Resolve which background is actually showing: off > random > explicit
// choice > first configured. Falls back gracefully if a saved choice no
// longer exists in the config (image removed / renamed).
const activeBackground = computed(() => {
  if (!preferencesStore.showWallpaper || !backgrounds.value.length) return null
  if (preferencesStore.wallpaperRandom) return sessionRandom.value || backgrounds.value[0]
  return (
    backgrounds.value.find((b) => b.image === preferencesStore.wallpaperChoice) ||
    backgrounds.value[0]
  )
})
const heroBackgroundUrl = computed(() => activeBackground.value?.image)
const showBackground = computed(() => !!activeBackground.value)

// Inject custom CSS from config
function injectCustomStyles() {
  const branding = configStore.config?.meta?.branding
  if (!branding) return

  // Remove any previously injected styles
  document.getElementById('custom-css-inline')?.remove()
  document.getElementById('custom-css-external')?.remove()

  // Inject inline custom CSS
  if (branding.custom_css) {
    const style = document.createElement('style')
    style.id = 'custom-css-inline'
    style.textContent = branding.custom_css
    document.head.appendChild(style)
  }

  // Inject external stylesheet
  if (branding.custom_css_url) {
    const link = document.createElement('link')
    link.id = 'custom-css-external'
    link.rel = 'stylesheet'
    link.href = branding.custom_css_url
    document.head.appendChild(link)
  }
}

onMounted(async () => {
  await configStore.loadConfig()
  // Boot the skin engine with the fork's institutional default (a design.md
  // token block named in meta.branding.default_skin — e.g. 'northwinds').
  initSkin(configStore.config?.meta?.branding?.default_skin)
  // Try to restore session from localStorage
  sessionStore.loadFromLocalStorage()
  // ...and file it with this browser's other saved plans
  useDraftsStore().initialize()
  // Inject any custom styles from config
  injectCustomStyles()
})

// Re-inject if config reloads (hot reload during dev)
watch(() => configStore.config?.meta?.branding, injectCustomStyles)
</script>

<template>
  <a href="#main-content" class="skip-link">Skip to main content</a>

  <!-- Loading state -->
  <div v-if="configStore.loading" class="flex items-center justify-center min-h-screen bg-canvas">
    <div class="text-center">
      <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
      <p class="text-text-muted">Loading configuration...</p>
    </div>
  </div>

  <!-- Error state -->
  <div v-else-if="configStore.error" class="flex items-center justify-center min-h-screen bg-canvas">
    <div class="text-center max-w-md px-4">
      <div class="text-red-500 text-5xl mb-4">!</div>
      <p class="text-red-600 font-semibold text-lg">Failed to load configuration</p>
      <p class="text-text-muted mt-2">{{ configStore.error }}</p>
      <button
        @click="configStore.loadConfig()"
        class="mt-4 px-4 py-2 bg-primary text-on-primary rounded-md hover:opacity-90"
      >
        Retry
      </button>
    </div>
  </div>

  <!-- Main app -->
  <div
    v-else
    class="min-h-screen flex flex-col transition-colors duration-200 relative bg-canvas"
  >
    <!-- The draft notice, while a school has it on (meta.draft_notice) -->
    <DraftBar />
    <!-- Suggest-edits mode (the gear's debug switch): its bar, picker and windows -->
    <EditLayer />
    <!-- Hero background: fixed, viewport-sized layers BEHIND the content. The
         photo used to sit on this flex-col root with `bg-cover`, so as the page
         grew taller (more wizard steps, the slate, expanded panels) bg-cover
         scaled the image up to cover that height — the "background zooms in as
         you progress" bug. Pinning it to a position:fixed layer (NOT the janky
         background-attachment:fixed) means it only ever fits the viewport and
         never sees the page height. -->
    <template v-if="showBackground">
      <div
        class="fixed inset-0 z-0 bg-cover bg-center pointer-events-none"
        :style="{ backgroundImage: `url(${heroBackgroundUrl})` }"
      ></div>
      <div
        class="fixed inset-0 z-0 pointer-events-none bg-canvas"
        :style="{ opacity: heroOverlay }"
      ></div>
    </template>

    <!-- Each layout (Planner / Guidance / Bare) renders the page chrome and its
         own <main id="main-content"> + page-transition boundary. They're
         multi-root fragments, so their header/main/footer become direct flex
         children of this flex-col root, keeping flex-1 main and the z-10 stack
         above the overlay exactly as before. -->
    <router-view />

    <!-- Floating Get Help button. bottom-20 clears the sticky slate bar
         (SlateFooter, also bottom-0 z-40) — on narrow screens its empty-state
         text wraps to ~65px tall and the FAB used to land right on the bar's
         buttons. Floats above it at every width instead. -->
    <button
      v-if="helpEnabled"
      @click="showHelpModal = true"
      class="fixed bottom-20 right-6 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg font-medium text-sm transition-all hover:scale-105 active:scale-95 bg-primary text-on-primary hover:opacity-90"
      aria-label="Get help"
    >
      <MessageCircle class="w-4 h-4" />
      <span>Get Help</span>
    </button>

    <GetHelpModal v-if="showHelpModal" @close="showHelpModal = false" />
  </div>
</template>
