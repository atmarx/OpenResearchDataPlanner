<script setup>
import { computed, ref } from 'vue'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { Check, Plus, Minus, Info, AlertTriangle, Cpu, HardDrive, Cloud, Box, LifeBuoy, Scale, Layers, PanelTopOpen } from 'lucide-vue-next'
import CompareModal from './CompareModal.vue'
import AnnotatedText from '@/components/acronyms/AnnotatedText.vue'
import AnnotatedHtml from '@/components/acronyms/AnnotatedHtml.vue'
import { renderMarkdown } from '@/lib/markdown'
import ServiceDetailModal from '@/components/services/ServiceDetailModal.vue'
import { indexMappings, priceSummary } from '@/lib/serviceInfo'
import { familyView, familyOf } from '@/lib/serviceFamilies'

const configStore = useConfigStore()
const sessionStore = useSessionStore()

// View mode: 'services' or 'bundles' - default to services. The full catalog
// reads more clearly as a landing view; bundles-first confused people who
// didn't realize the individual services were one tab away.
const viewMode = ref('services')

// Notes modal state
const showNotesModal = ref(false)
const activeNotes = ref({ title: '', content: '' })

// Compare modal state
const compareCategory = ref(null)

// Details window: one service in full, same window the services page opens.
const detailSlug = ref(null)
const detailService = computed(() => detailSlug.value ? configStore.servicesBySlug[detailSlug.value] || null : null)
const detailFamily = computed(() => detailService.value
  ? familyView(detailService.value, configStore.config, {
    tierSlug: sessionStore.selectedTier,
    isAvailable: (slug, tier) => configStore.isServiceAvailableForTier(slug, tier)
  })
  : null)
// Why the open service can't be added from its Details window, or null.
const detailBlocked = computed(() => {
  const s = detailService.value
  if (!s || isServiceSelected(s.slug)) return null
  // An archive tier joins the plan with the storage it archives (archive_option)
  if (s.is_archive_tier) return 'Added on the Estimate step, with the storage it archives.'
  if (!configStore.isServiceAvailableForTier(s.slug, sessionStore.selectedTier)) return 'Not offered for your data tier.'
  return null
})
const mappingsIndex = computed(() => indexMappings(configStore.config?.mappings || []))
const tiers = computed(() => configStore.config?.tiers || [])
const TIER_COLORS = {
  green: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  orange: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300'
}
function tierClass(tierSlug) {
  return TIER_COLORS[configStore.tiersBySlug[tierSlug]?.color] || 'bg-surface-alt text-text'
}
// A family member the tier can't use isn't on this step, so its row in the
// Details window shows the note instead of opening.
function openDetails(slug) {
  if (configStore.servicesBySlug[slug]) detailSlug.value = slug
}
// "Pairs well with" can open a service this tier doesn't offer: reading about
// it is fine, adding it is not.
function toggleFromDetails(service) {
  if (detailBlocked.value) return
  toggleService(service)
}

/** "One of 4 sizes": the chip that says a card is one choice among several. */
function familyChip(service) {
  const family = familyOf(service, configStore.config)
  if (!family) return null
  const n = (configStore.config?.services || []).filter(s => s.family === family.slug).length
  if (n < 2) return null
  const noun = (family.options_label || 'Options').toLowerCase()
  return `One of ${n} ${noun}`
}

/** The price line on a card, in words (never "$1/USD/mo"). */
function priceLine(service) {
  const p = priceSummary(service.cost_model)
  return p.headline
}

// Category icons mapping
const categoryIcons = {
  'cpu': Cpu,
  'hard-drive': HardDrive,
  'cloud': Cloud,
  'box': Box,
  'life-buoy': LifeBuoy
}

// Get services available for the selected tier
const availableServices = computed(() => {
  const tier = sessionStore.selectedTier
  if (!tier) return []

  return configStore.getServicesForTier(tier)
    // Archive tiers aren't picked directly — they're priced through the parent
    // service's archive_option on the Estimate step.
    .filter(s => !s.is_archive_tier)
})

// Group services by category
const servicesByCategory = computed(() => {
  const categories = configStore.config?.categories || []
  const result = []

  for (const category of categories) {
    const services = availableServices.value.filter(s => s.category === category.slug)
    if (services.length > 0) {
      result.push({
        ...category,
        services
      })
    }
  }

  return result.sort((a, b) => a.sort_order - b.sort_order)
})

// Get bundles
const bundles = computed(() => {
  return configStore.config?.bundles || []
})

// Check bundle tier suitability
function getBundleSuitability(bundle) {
  const tier = sessionStore.selectedTier
  if (!tier) return 'unknown'

  if (bundle.recommended_tiers?.includes(tier)) {
    return 'recommended'
  }
  // Check if all services are available for this tier
  const allAvailable = bundle.services.every(s =>
    configStore.isServiceAvailableForTier(s.service, tier)
  )
  return allAvailable ? 'available' : 'unavailable'
}

// Check if service is selected
function isServiceSelected(slug) {
  return sessionStore.selectedServiceSlugs.includes(slug)
}

// Toggle service selection
function toggleService(service) {
  if (isServiceSelected(service.slug)) {
    sessionStore.removeService(service.slug)
  } else {
    sessionStore.addService(service.slug, service.estimation?.default_value)
  }
}

// Apply bundle
function applyBundle(bundle) {
  for (const item of bundle.services) {
    if (!isServiceSelected(item.service)) {
      sessionStore.addService(item.service, item.default_estimate)
    }
  }
}

// Get mapping notes for a service
function getServiceNotes(serviceSlug) {
  const mapping = configStore.getMapping(serviceSlug, sessionStore.selectedTier)
  return mapping?.notes
}

// Get approval type for a service
function getApprovalType(serviceSlug) {
  const mapping = configStore.getMapping(serviceSlug, sessionStore.selectedTier)
  return mapping?.approval || 'automatic'
}

// Get category icon component
function getCategoryIcon(iconName) {
  return categoryIcons[iconName] || Box
}

// Show notes modal
function showRequirements(service) {
  const notes = getServiceNotes(service.slug)
  if (notes) {
    activeNotes.value = {
      title: `${service.name} Requirements`,
      content: notes
    }
    showNotesModal.value = true
  }
}

// Check if category has comparison features
function hasComparisonFeatures(categorySlug) {
  const category = configStore.categoriesBySlug[categorySlug]
  if (!category?.comparison_features?.length) return false

  // Also check if any services in this category have comparison data
  const tier = sessionStore.selectedTier
  const servicesWithComparison = configStore.getServicesForTier(tier)
    .filter(s => s.category === categorySlug)
    .filter(s => !s.is_archive_tier)
    .filter(s => s.comparison_features)

  return servicesWithComparison.length >= 2 // Need at least 2 to compare
}

// Open compare modal for a category
function openCompare(categorySlug) {
  compareCategory.value = categorySlug
}

// Handle service selection from compare modal
function handleCompareSelect(service) {
  if (!isServiceSelected(service.slug)) {
    sessionStore.addService(service.slug, service.estimation?.default_value)
  }
}
</script>

<template>
  <div class="p-8">
    <div class="mb-6">
      <h2 class="text-2xl font-bold mb-2 text-text">
        Select Services
      </h2>
      <p class="text-text-secondary">
        Choose the services you need for your research project.
        Only services available for your data tier are shown.
      </p>
    </div>

    <!-- View mode toggle -->
    <div class="flex gap-2 mb-6">
      <button
        @click="viewMode = 'services'"
        class="px-4 py-2 rounded-md text-sm font-medium transition-colors"
        :class="
          viewMode === 'services'
            ? 'bg-primary text-on-primary'
            : 'bg-primary/10 text-primary hover:bg-primary/20'
        "
      >
        Browse Services
      </button>
      <button
        @click="viewMode = 'bundles'"
        class="px-4 py-2 rounded-md text-sm font-medium transition-colors"
        :class="
          viewMode === 'bundles'
            ? 'bg-primary text-on-primary'
            : 'bg-primary/10 text-primary hover:bg-primary/20'
        "
      >
        Use Bundles
      </button>
    </div>

    <!-- Services view -->
    <div v-if="viewMode === 'services'" class="space-y-8">
      <div v-for="category in servicesByCategory" :key="category.slug">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-lg font-semibold flex items-center gap-2 text-text">
            <component
              :is="getCategoryIcon(category.icon)"
              class="w-5 h-5 text-text-muted"
            />
            {{ category.name }}
          </h3>
          <button
            v-if="hasComparisonFeatures(category.slug)"
            @click="openCompare(category.slug)"
            class="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors text-primary hover:bg-surface-alt"
          >
            <Scale class="w-4 h-4" />
            Compare Options
          </button>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <div
            v-for="(service, i) in category.services"
            :key="service.slug"
            class="ux-rise relative p-4 rounded-lg border-2 transition-all"
            :style="{ '--ux-delay': Math.min(i, 8) * 40 + 'ms' }"
            :class="
              isServiceSelected(service.slug)
                ? 'border-primary bg-surface-alt ux-selected-glow'
                : 'border-border bg-surface'
            "
          >
            <div class="flex items-start justify-between">
              <div class="flex-1 pr-4">
                <h4 class="font-medium text-text">
                  {{ service.name }}
                </h4>
                <p class="text-sm mt-1 text-text-secondary">
                  <AnnotatedText :text="service.description" />
                </p>

                <!-- Pricing info (lib/serviceInfo priceSummary) -->
                <div class="text-sm mt-2 text-text-muted">
                  {{ priceLine(service) }}
                  <template v-if="service.option?.hourly_rate"> · about ${{ Number(service.option.hourly_rate).toFixed(2) }}/hr</template>
                </div>

                <!-- One choice among several (service-families.yaml) -->
                <button
                  v-if="familyChip(service)"
                  type="button"
                  class="mt-2 inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-text-secondary hover:border-primary hover:text-primary"
                  @click.stop="openDetails(service.slug)"
                >
                  <Layers class="h-3 w-3" aria-hidden="true" />
                  {{ familyChip(service) }}
                </button>

                <!-- Approval badge -->
                <span
                  v-if="getApprovalType(service.slug) !== 'automatic'"
                  class="inline-flex items-center gap-1 text-xs mt-2 px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800"
                >
                  <AlertTriangle class="w-3 h-3" />
                  Requires {{ getApprovalType(service.slug) }}
                </span>

                <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <!-- Details: the whole service, in the same window the services page opens -->
                  <button
                    type="button"
                    class="flex items-center gap-1 text-xs font-medium hover:underline text-primary"
                    @click.stop="openDetails(service.slug)"
                  >
                    <PanelTopOpen class="w-3 h-3" aria-hidden="true" />
                    Details<span class="sr-only">: {{ service.name }}</span>
                  </button>

                  <!-- Notes preview -->
                  <button
                    v-if="getServiceNotes(service.slug)"
                    type="button"
                    class="flex items-center gap-1 text-xs hover:underline text-primary"
                    @click.stop="showRequirements(service)"
                  >
                    <Info class="w-3 h-3" aria-hidden="true" />
                    View requirements
                  </button>
                </div>
              </div>

              <!-- Selection button -->
              <button
                @click="toggleService(service)"
                class="w-8 h-8 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors"
                :class="
                  isServiceSelected(service.slug)
                    ? 'bg-primary border-primary text-on-primary'
                    : 'border-border-strong text-text-muted hover:border-primary hover:text-primary'
                "
                :aria-label="isServiceSelected(service.slug) ? 'Remove service' : 'Add service'"
              >
                <component :is="isServiceSelected(service.slug) ? Check : Plus" class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Bundles view -->
    <div v-else class="space-y-4">
      <div
        v-for="bundle in bundles"
        :key="bundle.slug"
        class="p-4 rounded-lg border-2 transition-all"
        :class="
          getBundleSuitability(bundle) === 'unavailable'
            ? 'border-border bg-canvas opacity-60'
            : getBundleSuitability(bundle) === 'recommended'
              ? 'border-green-200 bg-green-50 dark:border-green-700 dark:bg-green-900/30'
              : 'border-border bg-surface'
        "
      >
        <div class="flex items-start justify-between">
          <div class="flex-1">
            <div class="flex items-center gap-2">
              <h4
                class="font-medium"
                :class="getBundleSuitability(bundle) === 'recommended' ? 'text-green-900 dark:text-green-200' : 'text-text'"
              >
                {{ bundle.name }}
              </h4>
              <span
                v-if="getBundleSuitability(bundle) === 'recommended'"
                class="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300"
              >
                Recommended
              </span>
              <span
                v-else-if="getBundleSuitability(bundle) === 'unavailable'"
                class="text-xs px-2 py-0.5 rounded-full bg-surface-alt text-text-muted"
              >
                Not available for this tier
              </span>
            </div>
            <div
              class="text-sm mt-1 md-body"
              :class="getBundleSuitability(bundle) === 'recommended' ? 'text-green-800 dark:text-green-300' : 'text-text-secondary'"
            >
              <AnnotatedHtml :html="renderMarkdown(bundle.description)" />
            </div>

            <div class="mt-3">
              <p
                class="text-xs font-medium uppercase tracking-wide mb-1"
                :class="getBundleSuitability(bundle) === 'recommended' ? 'text-green-700 dark:text-green-400' : 'text-text-muted'"
              >
                Includes:
              </p>
              <ul
                class="text-sm space-y-1"
                :class="getBundleSuitability(bundle) === 'recommended' ? 'text-green-800 dark:text-green-300' : 'text-text-secondary'"
              >
                <li v-for="item in bundle.services" :key="item.service" class="flex items-center gap-2">
                  <span
                    class="w-4 h-4 rounded-full flex items-center justify-center"
                    :class="isServiceSelected(item.service) ? 'bg-primary text-on-primary' : 'bg-surface-alt text-text-muted'"
                  >
                    <Check v-if="isServiceSelected(item.service)" class="w-3 h-3" />
                  </span>
                  {{ configStore.servicesBySlug[item.service]?.name || item.service }}
                </li>
              </ul>
            </div>
          </div>

          <button
            v-if="getBundleSuitability(bundle) !== 'unavailable'"
            @click="applyBundle(bundle)"
            class="px-4 py-2 text-sm font-medium bg-primary text-on-primary rounded-md hover:bg-primary-dark flex-shrink-0"
          >
            Apply Bundle
          </button>
        </div>
      </div>
    </div>

    <!-- Selected services summary -->
    <div class="mt-8 p-4 rounded-lg bg-surface-alt">
      <h3 class="font-medium mb-2 text-text">
        Selected Services ({{ sessionStore.session.selected_services.length }})
      </h3>
      <div
        v-if="sessionStore.session.selected_services.length === 0"
        class="text-sm text-text-muted"
      >
        No services selected yet. Select at least one service to continue.
      </div>
      <ul v-else class="space-y-1">
        <li
          v-for="selected in sessionStore.session.selected_services"
          :key="selected.service_slug"
          class="flex items-center justify-between text-sm"
        >
          <span class="text-text-secondary">
            {{ configStore.servicesBySlug[selected.service_slug]?.name }}
          </span>
          <button
            @click="sessionStore.removeService(selected.service_slug)"
            class="text-red-600 hover:text-red-700"
          >
            <Minus class="w-4 h-4" />
          </button>
        </li>
      </ul>
    </div>

    <!-- Requirements modal (mapping notes — trusted config, rendered unsanitized) -->
    <Teleport to="body">
      <div
        v-if="showNotesModal"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
        @click.self="showNotesModal = false"
      >
        <div
          class="rounded-lg shadow-xl max-w-lg w-full p-6 bg-surface"
          role="dialog"
          aria-modal="true"
        >
          <h3 class="text-lg font-semibold mb-4 text-text">
            {{ activeNotes.title }}
          </h3>
          <div class="text-sm md-body mb-6 prose prose-sm max-w-none text-text-secondary"
            v-html="renderMarkdown(activeNotes.content)"
          ></div>
          <div class="flex justify-end">
            <button
              @click="showNotesModal = false"
              class="px-4 py-2 rounded-md bg-primary/10 text-primary hover:bg-primary/20"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Compare modal -->
    <Teleport to="body">
      <CompareModal
        v-if="compareCategory"
        :category="compareCategory"
        @close="compareCategory = null"
        @select="handleCompareSelect"
      />
    </Teleport>

    <!-- Service details -->
    <ServiceDetailModal
      v-if="detailService"
      :service="detailService"
      :tiers="tiers"
      :category="configStore.categoriesBySlug[detailService.category] || null"
      :mappings-index="mappingsIndex"
      :services-by-slug="configStore.servicesBySlug"
      :tier-class="tierClass"
      :family="detailFamily"
      :add-label="isServiceSelected(detailService.slug) ? 'In your plan · remove' : 'Add to plan'"
      :added="isServiceSelected(detailService.slug)"
      :add-blocked="detailBlocked"
      :shareable="false"
      @close="detailSlug = null"
      @add="toggleFromDetails"
      @open="openDetails"
    />
  </div>
</template>
