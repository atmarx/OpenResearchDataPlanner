<script setup>
import { computed, ref } from 'vue'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { softwareTierCheck } from '@/lib/softwareTiers'
import {
  Check,
  CheckCircle,
  AlertCircle,
  XCircle,
  ExternalLink,
  Search,
  X,
  Info,
  Server,
  Monitor,
  Cloud,
  Laptop
} from 'lucide-vue-next'

const configStore = useConfigStore()
const sessionStore = useSessionStore()

// Search and filter state
const searchQuery = ref('')
const categoryFilter = ref('all')
const statusFilter = ref('all')
const platformFilter = ref('all')

// Get software config
const softwareConfig = computed(() => configStore.config?.software || {})
const softwareList = computed(() => softwareConfig.value.software || [])
const softwareCategories = computed(() => softwareConfig.value.categories || [])
const licenseStatuses = computed(() => softwareConfig.value.license_statuses || {})

// Infer software platforms (the software.yaml `availability` keys: hpc / cloud /
// vdi) from the user's selected services. services.yaml has no platform field,
// so this keys off category, deployment, and slug substrings — renaming an HPC
// or VDI slug (or adding a non-matching one, e.g. secure-enclave) silently drops
// it from the mapping. Cloud compute is any compute service deployed to `cloud`. The result also rides along into the session via toggleSoftware.
const selectedPlatforms = computed(() => {
  const platforms = new Set()
  for (const selection of sessionStore.session.selected_services) {
    const service = configStore.servicesBySlug[selection.service_slug]
    if (!service) continue

    if (service.category === 'compute') {
      if (service.slug.includes('hpc') || service.slug.includes('k8s')) {
        platforms.add('hpc')
      } else if ((service.deployment || []).includes('cloud')) {
        platforms.add('cloud')
      }
    } else if (service.category === 'environment') {
      if (service.slug.includes('vdi') || service.slug.includes('jupyterhub')) {
        platforms.add('vdi')
      }
    }
  }
  return Array.from(platforms)
})

// 'restricted' counts as available (licensed, just gated). With no platforms
// inferred, everything counts so the sort below is a plain alphabetical one.
function isAvailableOnSelectedPlatforms(software) {
  if (selectedPlatforms.value.length === 0) return true

  for (const platform of selectedPlatforms.value) {
    const availability = software.availability?.[platform]
    if (availability?.status === 'full' || availability?.status === 'restricted') {
      return true
    }
  }
  return false
}

// Filter and sort software
const filteredSoftware = computed(() => {
  let result = softwareList.value

  // Search filter
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase()
    result = result.filter(sw =>
      sw.name.toLowerCase().includes(query) ||
      sw.description?.toLowerCase().includes(query) ||
      sw.vendor?.toLowerCase().includes(query) ||
      sw.tags?.some(t => t.toLowerCase().includes(query))
    )
  }

  // Category filter
  if (categoryFilter.value !== 'all') {
    result = result.filter(sw => sw.category === categoryFilter.value)
  }

  // Platform filter
  if (platformFilter.value !== 'all') {
    result = result.filter(sw => {
      const availability = sw.availability?.[platformFilter.value]
      return availability?.status === 'full' || availability?.status === 'restricted'
    })
  }

  // Status filter
  if (statusFilter.value !== 'all') {
    result = result.filter(sw => {
      // Status buckets across platforms: 'full' = fully licensed somewhere;
      // 'restricted' = gated somewhere, full nowhere; 'byol' = no institutional
      // license on any platform.
      const statuses = Object.values(sw.availability || {}).map(a => a.status)
      if (statusFilter.value === 'full') {
        return statuses.includes('full')
      } else if (statusFilter.value === 'restricted') {
        return statuses.includes('restricted') && !statuses.includes('full')
      } else if (statusFilter.value === 'byol') {
        return statuses.every(s => s === 'byol' || s === 'unavailable')
      }
      return true
    })
  }

  // Sort: prioritize software available on user's platforms
  return result.sort((a, b) => {
    const aAvailable = isAvailableOnSelectedPlatforms(a)
    const bAvailable = isAvailableOnSelectedPlatforms(b)
    if (aAvailable && !bAvailable) return -1
    if (!aAvailable && bAvailable) return 1
    return a.name.localeCompare(b.name)
  })
})

// Group software by category for display
const softwareByCategory = computed(() => {
  const grouped = {}
  for (const sw of filteredSoftware.value) {
    const cat = sw.category || 'other'
    if (!grouped[cat]) {
      grouped[cat] = {
        category: softwareCategories.value.find(c => c.slug === cat) || { slug: cat, name: cat },
        software: []
      }
    }
    grouped[cat].software.push(sw)
  }
  return Object.values(grouped)
})

// Get status color and icon
function getStatusInfo(status) {
  const info = {
    full: { color: 'green', icon: CheckCircle, label: 'Available' },
    restricted: { color: 'yellow', icon: AlertCircle, label: 'Restricted' },
    byol: { color: 'gray', icon: ExternalLink, label: 'BYOL' },
    unavailable: { color: 'red', icon: XCircle, label: 'N/A' }
  }
  return info[status] || info.unavailable
}

// Get best status for software (across all platforms)
function getBestStatus(software) {
  const statuses = Object.values(software.availability || {}).map(a => a.status)
  if (statuses.includes('full')) return 'full'
  if (statuses.includes('restricted')) return 'restricted'
  if (statuses.includes('byol')) return 'byol'
  return 'unavailable'
}

// Get platform icon
function getPlatformIcon(platform) {
  const icons = {
    hpc: Server,
    vdi: Monitor,
    cloud: Cloud,
    local: Laptop
  }
  return icons[platform] || Server
}

// Check if software is selected
function isSoftwareSelected(slug) {
  return sessionStore.selectedSoftwareSlugs.includes(slug)
}

// Tier limits (software.yaml tier_restrictions): blocked software can't be
// added, and if the tier changed after it was added it stays removable.
const currentTier = computed(() => configStore.tiersBySlug[sessionStore.selectedTier])

function tierBlock(software) {
  const check = softwareTierCheck(software, sessionStore.selectedTier, configStore.tiers)
  return check.allowed ? null : check
}

function tierBlockText(software) {
  const block = tierBlock(software)
  if (!block) return ''
  const tierName = currentTier.value?.name || 'this tier'
  // The tier name says it plainly; the catalog's own notes stay in the tooltip.
  return block.reason === 'above_max'
    ? `Not approved for ${tierName} data.`
    : `Only for projects above ${tierName}.`
}

// Toggle software selection
function toggleSoftware(software) {
  if (tierBlock(software) && !isSoftwareSelected(software.slug)) return
  sessionStore.toggleSoftware(software.slug, selectedPlatforms.value)
}

// Details are all-or-nothing. Per-card chevrons meant hunting for the one row
// you cared about and expanding it alone; comparing two packages took two
// clicks and a scroll. One switch up top opens every card at once.
const showDetails = ref(false)

// Format BYOL pricing
function formatByolPricing(software) {
  if (!software.license_info) return null

  if (software.license_info.cost_estimate) {
    const cost = software.license_info.cost_estimate
    const period = software.license_info.cost_period || 'year'
    return `~$${cost}/${period}`
  }

  return null
}

// Resolve the institutional default support contact from meta.contact.primary.
// Falls back to a placeholder so the UI stays usable in unconfigured deployments.
const defaultSoftwareSupportContact = computed(() => {
  const primary = configStore.config?.meta?.contact?.primary
  if (primary?.type === 'email' && primary?.value) return primary.value
  return 'rc-help@example.edu'
})

function getSoftwareSupportContact(software) {
  return software.license_server?.contact || defaultSoftwareSupportContact.value
}

function getSoftwareSupportMailto(software, requestType) {
  const subjectPrefix = requestType === 'quote' ? 'License quote request' : 'License pricing request'
  const askWord = requestType === 'quote' ? 'an updated quote' : 'pricing information'
  const body = `I'm interested in using ${software.name} for my research project. Could you help me with ${askWord}?`
  return `mailto:${getSoftwareSupportContact(software)}?subject=${encodeURIComponent(`${subjectPrefix}: ${software.name}`)}&body=${encodeURIComponent(body)}`
}

// Clear all filters
function clearFilters() {
  searchQuery.value = ''
  categoryFilter.value = 'all'
  statusFilter.value = 'all'
  platformFilter.value = 'all'
}
</script>

<template>
  <div class="p-8">
    <div class="mb-6">
      <h2 class="text-2xl font-bold mb-2 text-text">
        Software Catalog
      </h2>
      <p class="text-text-secondary">
        Review available software for your selected services.
        Flag any software you'll need for your project, especially items requiring separate licensing.
      </p>
      <p
        v-if="selectedPlatforms.length > 0"
        class="text-sm mt-2 text-primary"
      >
        Showing software for: {{ selectedPlatforms.map(p => p.toUpperCase()).join(', ') }}
      </p>
    </div>

    <!-- Search and filters -->
    <div class="mb-6 space-y-4">
      <!-- Search -->
      <div class="relative">
        <Search
          class="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted"
        />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search software..."
          class="w-full pl-10 pr-10 py-2 rounded-lg border bg-surface border-border-strong text-text placeholder-text-muted"
        />
        <button
          v-if="searchQuery"
          @click="searchQuery = ''"
          class="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Filter pills -->
      <div class="flex flex-wrap gap-2">
        <!-- Category filter -->
        <select
          v-model="categoryFilter"
          class="px-3 py-1.5 rounded-md text-sm border bg-surface border-border-strong text-text-secondary"
        >
          <option value="all">All Categories</option>
          <option v-for="cat in softwareCategories" :key="cat.slug" :value="cat.slug">
            {{ cat.name }}
          </option>
        </select>

        <!-- Platform filter -->
        <select
          v-model="platformFilter"
          class="px-3 py-1.5 rounded-md text-sm border bg-surface border-border-strong text-text-secondary"
        >
          <option value="all">All Platforms</option>
          <option value="hpc">HPC</option>
          <option value="vdi">VDI</option>
          <option value="cloud">Cloud</option>
        </select>

        <!-- Status filter -->
        <select
          v-model="statusFilter"
          class="px-3 py-1.5 rounded-md text-sm border bg-surface border-border-strong text-text-secondary"
        >
          <option value="all">All Status</option>
          <option value="full">Available</option>
          <option value="restricted">Restricted</option>
          <option value="byol">BYOL Only</option>
        </select>

        <!-- Clear filters -->
        <button
          v-if="searchQuery || categoryFilter !== 'all' || statusFilter !== 'all' || platformFilter !== 'all'"
          @click="clearFilters"
          class="px-3 py-1.5 rounded-md text-sm text-text-muted hover:text-text-secondary"
        >
          Clear filters
        </button>

        <!-- Details: one switch for every card, replacing the per-row chevrons -->
        <button
          type="button"
          role="switch"
          :aria-checked="showDetails"
          @click="showDetails = !showDetails"
          class="ml-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm font-medium transition-colors"
          :class="showDetails
            ? 'bg-primary/10 border-primary text-primary'
            : 'bg-surface border-border-strong text-text-secondary hover:border-primary hover:text-primary'"
        >
          Details
          <span
            class="relative w-9 h-5 rounded-full transition-colors"
            :class="showDetails ? 'bg-primary' : 'bg-border-strong'"
          >
            <span
              class="absolute top-0.5 w-4 h-4 rounded-full bg-surface shadow transition-all"
              :class="showDetails ? 'left-[1.125rem]' : 'left-0.5'"
            />
          </span>
        </button>
      </div>
    </div>

    <!-- Software list -->
    <div class="space-y-6">
      <div v-for="group in softwareByCategory" :key="group.category.slug">
        <h3 class="text-lg font-semibold mb-3 text-text">
          {{ group.category.name }}
        </h3>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div
            v-for="software in group.software"
            :key="software.slug"
            class="rounded-lg border transition-all"
            :class="[
              isSoftwareSelected(software.slug)
                ? 'border-primary bg-primary/10'
                : 'border-border bg-surface',
              (!isAvailableOnSelectedPlatforms(software) || tierBlock(software)) && 'opacity-60'
            ]"
          >
            <!-- Card content -->
            <div class="p-4">
              <!-- Header row -->
              <div class="flex items-start gap-3">
                <!-- Status indicator -->
                <div
                  class="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                  :class="{
                    'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400': getBestStatus(software) === 'full',
                    'bg-yellow-100 text-yellow-600 dark:bg-yellow-900/30 dark:text-yellow-400': getBestStatus(software) === 'restricted',
                    'bg-surface-alt text-text-muted': getBestStatus(software) === 'byol',
                    'bg-red-100 text-red-500 dark:bg-red-900/30 dark:text-red-400': getBestStatus(software) === 'unavailable'
                  }"
                >
                  <component :is="getStatusInfo(getBestStatus(software)).icon" class="w-4 h-4" />
                </div>

                <!-- Software info -->
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2">
                    <h4 class="font-medium text-text">
                      {{ software.name }}
                    </h4>
                    <span
                      v-if="software.vendor === 'Open Source'"
                      class="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
                    >
                      OSS
                    </span>
                  </div>
                  <p
                    v-if="software.vendor && software.vendor !== 'Open Source'"
                    class="text-xs text-text-muted"
                  >
                    {{ software.vendor }}
                  </p>
                </div>

                <!-- Actions -->
                <div class="flex items-center gap-1 flex-shrink-0">
                  <!-- Select button -->
                  <button
                    @click="toggleSoftware(software)"
                    :disabled="!!tierBlock(software) && !isSoftwareSelected(software.slug)"
                    class="w-7 h-7 rounded-full border-2 flex items-center justify-center transition-colors disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border-strong disabled:hover:text-text-muted"
                    :class="[
                      isSoftwareSelected(software.slug)
                        ? 'bg-primary border-primary text-on-primary'
                        : 'border-border-strong text-text-muted hover:border-primary hover:text-primary'
                    ]"
                    :aria-label="isSoftwareSelected(software.slug) ? `Remove ${software.name}` : tierBlock(software) ? `${software.name} isn't available at this tier` : `Add ${software.name}`"
                  >
                    <Check v-if="isSoftwareSelected(software.slug)" class="w-4 h-4" />
                    <span v-else class="text-lg leading-none">+</span>
                  </button>
                </div>
              </div>

              <!-- Description -->
              <p class="text-sm mt-2 line-clamp-2 text-text-secondary">
                {{ software.description }}
              </p>

              <!-- Tier limit -->
              <p
                v-if="tierBlock(software)"
                :title="tierBlock(software).notes || undefined"
                class="flex items-start gap-1.5 text-xs mt-2 text-red-700 dark:text-red-300"
              >
                <AlertCircle class="w-3.5 h-3.5 mt-px flex-shrink-0" aria-hidden="true" />
                <span>{{ tierBlockText(software) }}</span>
              </p>

              <!-- Platform availability pills -->
              <div class="flex flex-wrap gap-1.5 mt-2">
                <span
                  v-for="(avail, platform) in software.availability"
                  :key="platform"
                  class="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full"
                  :class="{
                    'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300': avail.status === 'full',
                    'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300': avail.status === 'restricted',
                    'bg-surface-alt text-text-muted': avail.status === 'byol',
                    'bg-red-50 text-red-400 dark:bg-red-900/20 dark:text-red-400': avail.status === 'unavailable'
                  }"
                >
                  <component :is="getPlatformIcon(platform)" class="w-3 h-3" />
                  {{ platform.toUpperCase() }}
                </span>
              </div>

              <!-- BYOL pricing if applicable -->
              <div
                v-if="getBestStatus(software) === 'byol'"
                class="text-xs mt-3 pt-2 border-t text-text-muted border-border"
              >
                <template v-if="formatByolPricing(software)">
                  <div>
                    {{ formatByolPricing(software) }}
                    <span class="italic">(estimate)</span>
                  </div>
                  <a
                    :href="getSoftwareSupportMailto(software, 'quote')"
                    class="text-primary"
                  >
                    Request quote
                  </a>
                  <span v-if="software.license_server?.we_can_host" class="block text-primary mt-1">
                    We can host your license
                  </span>
                </template>
                <a
                  v-else
                  :href="getSoftwareSupportMailto(software, 'pricing')"
                  class="text-primary"
                >
                  Request pricing
                </a>
              </div>
            </div>

            <!-- Expanded details — driven by the one Details switch up top -->
            <div
              v-if="showDetails"
              class="px-4 pb-4 pt-0 border-t border-border"
            >
              <div class="mt-4 space-y-4">
                <!-- Platform details -->
                <div>
                  <h5 class="text-sm font-medium mb-2 text-text-secondary">
                    Platform Availability
                  </h5>
                  <div class="space-y-2">
                    <div
                      v-for="(avail, platform) in software.availability"
                      :key="platform"
                      class="flex items-start gap-3 text-sm"
                    >
                      <component
                        :is="getPlatformIcon(platform)"
                        class="w-4 h-4 mt-0.5 flex-shrink-0 text-text-muted"
                      />
                      <div>
                        <span class="font-medium text-text-secondary">
                          {{ platform.toUpperCase() }}:
                        </span>
                        <span
                          :class="{
                            'text-green-600 dark:text-green-400': avail.status === 'full',
                            'text-yellow-600 dark:text-yellow-400': avail.status === 'restricted',
                            'text-text-muted': avail.status === 'byol',
                            'text-red-500 dark:text-red-400': avail.status === 'unavailable'
                          }"
                        >
                          {{ getStatusInfo(avail.status).label }}
                        </span>
                        <span
                          v-if="avail.notes"
                          class="ml-1 text-text-muted"
                        >
                          - {{ avail.notes }}
                        </span>
                        <span
                          v-if="avail.versions"
                          class="ml-1 text-text-muted"
                        >
                          ({{ avail.versions.join(', ') }})
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- BYOL info -->
                <div v-if="software.license_info">
                  <h5 class="text-sm font-medium mb-2 text-text-secondary">
                    Licensing
                  </h5>
                  <div class="text-sm text-text-secondary">
                    <p v-if="software.license_info.cost_notes">
                      {{ software.license_info.cost_notes }}
                    </p>
                    <p v-if="software.license_server?.we_can_host" class="mt-1 text-primary">
                      We can host your license server at no additional cost.
                      Contact: {{ getSoftwareSupportContact(software) }}
                    </p>
                  </div>
                </div>

                <!-- Links -->
                <div class="flex flex-wrap gap-3">
                  <a
                    v-if="software.institutional_support_url"
                    :href="software.institutional_support_url"
                    target="_blank"
                    rel="noopener"
                    class="inline-flex items-center gap-1 text-sm text-primary"
                  >
                    <Info class="w-4 h-4" />
                    {{ software.institutional_support_label || 'Institutional Support' }}
                  </a>
                  <a
                    v-if="software.documentation_url"
                    :href="software.documentation_url"
                    target="_blank"
                    rel="noopener"
                    class="inline-flex items-center gap-1 text-sm text-primary"
                  >
                    <Info class="w-4 h-4" />
                    Documentation
                  </a>
                  <a
                    v-if="software.website"
                    :href="software.website"
                    target="_blank"
                    rel="noopener"
                    class="inline-flex items-center gap-1 text-sm text-primary"
                  >
                    <ExternalLink class="w-4 h-4" />
                    Vendor Site
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Empty state -->
      <div
        v-if="filteredSoftware.length === 0"
        class="text-center py-12 text-text-muted"
      >
        <p>No software matches your filters.</p>
        <button
          @click="clearFilters"
          class="mt-2 text-primary"
        >
          Clear filters
        </button>
      </div>
    </div>

    <!-- Selected software summary -->
    <div class="mt-8 p-4 rounded-lg bg-surface-alt">
      <h3 class="font-medium mb-2 text-text">
        Selected Software ({{ sessionStore.session.selected_software.length }})
      </h3>
      <div
        v-if="sessionStore.session.selected_software.length === 0"
        class="text-sm text-text-muted"
      >
        No software flagged. This step is optional - continue if you don't need specific software.
      </div>
      <ul v-else class="space-y-2">
        <li
          v-for="selected in sessionStore.session.selected_software"
          :key="selected.software_slug"
          class="flex items-center justify-between text-sm"
        >
          <div>
            <span class="text-text-secondary">
              {{ softwareList.find(s => s.slug === selected.software_slug)?.name || selected.software_slug }}
            </span>
            <span
              v-if="softwareList.find(s => s.slug === selected.software_slug)?.license_model === 'byol'"
              class="ml-2 text-xs px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300"
            >
              BYOL
            </span>
          </div>
          <button
            @click="sessionStore.removeSoftware(selected.software_slug)"
            class="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 p-1"
          >
            <X class="w-4 h-4" />
          </button>
        </li>
      </ul>

      <!-- BYOL reminder -->
      <div
        v-if="sessionStore.session.selected_software.some(s => softwareList.find(sw => sw.slug === s.software_slug)?.license_model === 'byol')"
        class="mt-4 p-3 rounded border bg-yellow-50 border-yellow-200 dark:bg-yellow-900/30 dark:border-yellow-700"
      >
        <div class="flex gap-2">
          <AlertCircle class="w-5 h-5 text-yellow-500 flex-shrink-0" />
          <p
            class="text-sm text-yellow-700 dark:text-yellow-300"
          >
            Some selected software requires separate licensing (BYOL).
            These costs will be noted in your budget but must be purchased directly from vendors.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
