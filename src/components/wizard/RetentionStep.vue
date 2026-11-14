<script setup>
import { ref, computed, watch } from 'vue'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { archiveYearsFor } from '@/lib/pricing'
import { Check, ExternalLink, Info, AlertCircle } from 'lucide-vue-next'

const configStore = useConfigStore()
const sessionStore = useSessionStore()

// Get retention schedules applicable to the selected tier
const applicableSchedules = computed(() => {
  const tier = sessionStore.selectedTier
  if (!tier) return []

  return (configStore.config?.retention?.schedules || [])
    .filter(s => s.applies_to_tiers.includes(tier))
    .sort((a, b) => b.years - a.years) // Sort by years descending
})

// Selected schedule slugs
const selectedSchedules = ref(
  sessionStore.session.retention.schedules || []
)

// Archive ratio — archived data as a fraction of active storage. 0.7 mirrors the
// sessionStore default (and retention.yaml typical_archive_ratio, which isn't read).
const archiveRatio = ref(sessionStore.session.retention.archive_ratio || 0.7)
const useCustomRatio = ref(sessionStore.session.retention.custom_ratio || false)

// Longest selected schedule wins. Floored at 3 years — the 2 CFR 200.334
// federal-grant minimum (federal-grant-standard in retention.yaml) — so an empty
// or shorter selection never under-counts retention.
const longestYears = computed(() => {
  if (selectedSchedules.value.length === 0) return 3 // Default

  const selected = applicableSchedules.value.filter(s =>
    selectedSchedules.value.includes(s.slug)
  )

  return Math.max(...selected.map(s => s.years), 3)
})

// Archive years after the grant: post-grant schedules ("3 years after the
// grant closes") run in full after it; the rest count from the start. Same
// helper the pricing engine uses, so this matches the Results archive line.
const archiveYears = computed(() => archiveYearsFor(
  selectedSchedules.value,
  configStore.config?.retention?.schedules || [],
  sessionStore.session.grant_period.months
))

// Toggle schedule selection
function toggleSchedule(slug) {
  const idx = selectedSchedules.value.indexOf(slug)
  if (idx === -1) {
    selectedSchedules.value.push(slug)
  } else {
    selectedSchedules.value.splice(idx, 1)
  }
}

// Check if schedule is selected
function isSelected(slug) {
  return selectedSchedules.value.includes(slug)
}

// Sync to store on change
watch([selectedSchedules, archiveRatio, useCustomRatio], () => {
  sessionStore.setRetentionSchedules(selectedSchedules.value, longestYears.value)
  sessionStore.setArchiveRatio(archiveRatio.value, useCustomRatio.value)
}, { deep: true })

// Initialize defaults. Must stay below the watch: the push is what triggers it,
// so the preselected default schedule is also written through to the store.
if (selectedSchedules.value.length === 0) {
  const defaultSchedule = applicableSchedules.value.find(s => s.is_default)
  if (defaultSchedule) {
    selectedSchedules.value.push(defaultSchedule.slug)
  }
}
</script>

<template>
  <div class="p-8">
    <div class="mb-8">
      <h2 class="text-2xl font-bold mb-2 text-text">
        Data Retention Requirements
      </h2>
      <p class="text-text-secondary">
        Select all retention requirements that apply to your research.
        The longest requirement determines your archive duration.
      </p>
    </div>

    <!-- Retention schedule selection -->
    <div class="space-y-3 mb-8">
      <button
        v-for="schedule in applicableSchedules"
        :key="schedule.slug"
        @click="toggleSchedule(schedule.slug)"
        class="w-full text-left p-4 rounded-lg border-2 transition-all focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        :class="[
          isSelected(schedule.slug)
            ? 'border-primary bg-surface-alt'
            : 'border-border bg-surface hover:border-border-strong'
        ]"
      >
        <div class="flex items-start justify-between">
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <h3 class="font-medium text-text">
                {{ schedule.name }}
              </h3>
              <span class="text-sm px-2 py-0.5 rounded bg-surface-alt text-text-secondary">
                {{ schedule.years }} years
              </span>
              <span v-if="schedule.is_default" class="text-xs text-primary">
                (Default)
              </span>
            </div>
            <p class="text-sm mt-1 text-text-secondary">
              {{ schedule.description }}
            </p>
            <a
              v-if="schedule.regulation_url"
              :href="schedule.regulation_url"
              target="_blank"
              rel="noopener noreferrer"
              @click.stop
              class="inline-flex items-center gap-1 text-sm text-primary hover:underline mt-2"
            >
              {{ schedule.regulation }}
              <ExternalLink class="w-3 h-3" />
            </a>
          </div>

          <div
            class="ml-4 w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0"
            :class="[
              isSelected(schedule.slug)
                ? 'bg-primary border-primary'
                : 'border-border-strong'
            ]"
          >
            <Check v-if="isSelected(schedule.slug)" class="w-4 h-4 text-on-primary" />
          </div>
        </div>
      </button>
    </div>

    <!-- Archive summary -->
    <div class="rounded-lg p-4 mb-6 bg-surface-alt">
      <div class="flex items-start gap-3">
        <Info class="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
        <div>
          <p class="font-medium text-primary">
            Retention requirement: {{ longestYears }} years
          </p>
          <p class="text-sm mt-1 text-primary">
            <span v-if="archiveYears > 0">
              After your {{ (sessionStore.session.grant_period.months / 12).toFixed(1) }}-year grant ends,
              {{ archiveYears.toFixed(1) }} years of archive storage will be needed.
            </span>
          </p>
        </div>
      </div>
    </div>

    <!-- Archive ratio setting -->
    <div class="rounded-lg p-4 bg-surface-alt">
      <div class="flex items-center justify-between mb-2">
        <label class="font-medium text-text">
          Archive Storage Ratio
        </label>
        <label class="flex items-center gap-2 text-sm text-text-secondary">
          <input
            v-model="useCustomRatio"
            type="checkbox"
            class="rounded border-border-strong text-primary focus:ring-primary"
          />
          Custom ratio
        </label>
      </div>

      <p class="text-sm mb-3 text-text-secondary">
        {{ configStore.config?.retention?.archive_settings?.custom_ratio_prompt }}
      </p>

      <div class="flex items-center gap-4">
        <input
          v-model.number="archiveRatio"
          type="range"
          min="0.1"
          max="1"
          step="0.1"
          :disabled="!useCustomRatio"
          class="flex-1"
        />
        <span class="text-lg font-medium w-16 text-right text-text">
          {{ Math.round(archiveRatio * 100) }}%
        </span>
      </div>
    </div>

    <!-- Warning if no schedules selected -->
    <div
      v-if="selectedSchedules.length === 0"
      class="mt-4 p-4 rounded-lg flex items-start gap-3 bg-yellow-50 dark:bg-yellow-900/30"
    >
      <AlertCircle class="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
      <p class="text-sm text-yellow-800 dark:text-yellow-200">
        Please select at least one retention requirement to continue.
      </p>
    </div>
  </div>
</template>
