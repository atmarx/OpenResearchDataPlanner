<script setup>
// Display settings: institution skin, background photo, dark mode, text
// spacing, UX enhancements.  Lives in the header's gear popover on desktop and
// at the foot of the phone menu; same controls, same stores.
import { computed } from 'vue'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useEditsStore } from '@/stores/editsStore'
import { useHeroBackgrounds } from '@/composables/useHeroBackgrounds'
import SkinPicker from '@/components/layout/SkinPicker.vue'
import { Sun, Moon, Image, ImageOff, Images, Sparkles, PencilLine } from 'lucide-vue-next'

defineEmits(['open-backgrounds'])

const preferencesStore = usePreferencesStore()
const edits = useEditsStore()
const { backgrounds } = useHeroBackgrounds()

// Any background configured at all → show the control. More than one → the
// control opens the picker modal instead of being a plain on/off toggle.
const hasHeroBackground = computed(() => backgrounds.value.length >= 1)
const hasMultipleBackgrounds = computed(() => backgrounds.value.length > 1)

// Right-side status label for the "Background" row when it opens the picker.
const backgroundStatusLabel = computed(() => {
  if (!preferencesStore.showWallpaper) return 'Off'
  if (preferencesStore.wallpaperRandom) return 'Surprise me'
  const chosen = backgrounds.value.find((b) => b.image === preferencesStore.wallpaperChoice)
  return chosen?.caption || (backgrounds.value[0]?.caption ?? 'On')
})

// Text-spacing levels for the segmented control. Default ships looser than
// the old 'tight' base (see preferencesStore).
const spacingLevels = [
  { value: 'tight', label: 'Tight' },
  { value: 'default', label: 'Default' },
  { value: 'loose', label: 'Loose' }
]
</script>

<template>
  <div class="space-y-3">
    <!-- Institution theme -->
    <div>
      <label class="block text-xs font-medium mb-1 text-text-muted">Institution theme</label>
      <SkinPicker />
    </div>

    <!-- Background: with several to choose from, this opens the
         picker modal; with one, it's a plain on/off toggle (no modal
         for a single photo). Hidden entirely when none configured. -->
    <button
      v-if="hasMultipleBackgrounds"
      @click="$emit('open-backgrounds')"
      class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-sm text-text-secondary hover:bg-surface-alt transition-colors"
    >
      <span class="flex items-center gap-2">
        <Images class="w-4 h-4" />
        Background
      </span>
      <span class="text-xs font-medium max-w-[7rem] truncate" :class="preferencesStore.showWallpaper ? 'text-primary' : 'text-text-muted'">
        {{ backgroundStatusLabel }}
      </span>
    </button>
    <button
      v-else-if="hasHeroBackground"
      @click="preferencesStore.toggleWallpaper"
      class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-sm text-text-secondary hover:bg-surface-alt transition-colors"
      role="switch"
      :aria-checked="preferencesStore.showWallpaper"
    >
      <span class="flex items-center gap-2">
        <component :is="preferencesStore.showWallpaper ? Image : ImageOff" class="w-4 h-4" />
        Background photo
      </span>
      <span
        class="text-xs font-medium"
        :class="preferencesStore.showWallpaper ? 'text-primary' : 'text-text-muted'"
      >
        {{ preferencesStore.showWallpaper ? 'On' : 'Off' }}
      </span>
    </button>

    <!-- Dark mode -->
    <button
      @click="preferencesStore.toggleDarkMode"
      class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-sm text-text-secondary hover:bg-surface-alt transition-colors"
      role="switch"
      :aria-checked="preferencesStore.darkMode"
    >
      <span class="flex items-center gap-2">
        <component :is="preferencesStore.darkMode ? Sun : Moon" class="w-4 h-4" />
        Dark mode
      </span>
      <span
        class="text-xs font-medium"
        :class="preferencesStore.darkMode ? 'text-primary' : 'text-text-muted'"
      >
        {{ preferencesStore.darkMode ? 'On' : 'Off' }}
      </span>
    </button>

    <!-- Text spacing — vertical rhythm below paragraphs & list items.
         Three levels; 'Default' (shipped) is looser than 'Tight'. -->
    <div>
      <label class="block text-xs font-medium mb-1 text-text-muted">Text spacing</label>
      <div
        class="flex rounded-md border border-border divide-x divide-border overflow-hidden"
        role="group"
        aria-label="Text spacing"
      >
        <button
          v-for="level in spacingLevels"
          :key="level.value"
          @click="preferencesStore.setSpacing(level.value)"
          class="flex-1 px-2 py-1.5 text-xs font-medium transition-colors"
          :class="preferencesStore.spacing === level.value
            ? 'bg-primary text-on-primary'
            : 'bg-surface text-text-secondary hover:bg-surface-alt'"
          :aria-pressed="preferencesStore.spacing === level.value"
        >
          {{ level.label }}
        </button>
      </div>
    </div>

    <!-- UX Enhancements — the motion + flourish layer. On by default;
         off gives a plainer, calmer interface. OS reduced-motion is
         honored separately, so this is the user's explicit choice. -->
    <button
      @click="preferencesStore.toggleUxEnhancements"
      class="w-full flex items-start justify-between gap-2 px-2 py-1.5 rounded-md text-sm text-text-secondary hover:bg-surface-alt transition-colors"
      role="switch"
      :aria-checked="preferencesStore.uxEnhancements"
    >
      <span class="flex items-start gap-2 text-left">
        <Sparkles class="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>
          UX enhancements
          <span class="block text-xs text-text-muted">Subtle motion &amp; visual polish</span>
        </span>
      </span>
      <span
        class="text-xs font-medium mt-0.5 flex-shrink-0"
        :class="preferencesStore.uxEnhancements ? 'text-primary' : 'text-text-muted'"
      >
        {{ preferencesStore.uxEnhancements ? 'On' : 'Off' }}
      </span>
    </button>

    <!-- Suggest edits: a debug mode.  Click text to propose a change; the
         suggestions download as a file.  A yellow bar marks the page while
         it is on (components/edits/EditLayer.vue). -->
    <button
      @click="edits.setEnabled(!edits.enabled)"
      class="w-full flex items-start justify-between gap-2 px-2 py-1.5 rounded-md text-sm text-text-secondary hover:bg-surface-alt transition-colors border-t border-border pt-3"
      role="switch"
      :aria-checked="edits.enabled"
    >
      <span class="flex items-start gap-2 text-left">
        <PencilLine class="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>
          Suggest edits
          <span class="block text-xs text-text-muted">Debug mode: click text to propose a change</span>
        </span>
      </span>
      <span
        class="text-xs font-medium mt-0.5 flex-shrink-0"
        :class="edits.enabled ? 'text-primary' : 'text-text-muted'"
      >
        {{ edits.enabled ? 'On' : 'Off' }}
      </span>
    </button>
  </div>
</template>
