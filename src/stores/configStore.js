import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { useEditsStore } from './editsStore.js'
import { applyChanges, showHiddenForReview } from '../lib/configEdits.js'

export const useConfigStore = defineStore('config', () => {
  // What /config.json holds.
  const baseConfig = ref(null)
  // Suggest-edits mode (stores/editsStore) changes what a reviewer looks at in
  // two ways: content the school has switched off until it's approved (the AI
  // section) shows where it will sit, and their own rewrites show in place.
  // With the mode off, this is the config as built.
  const preview = computed(() => {
    const edits = useEditsStore()
    if (!baseConfig.value || !edits.enabled) return { config: baseConfig.value, stale: [], shown: [] }
    const { config: visible, shown } = showHiddenForReview(baseConfig.value)
    if (!edits.rewrites) return { config: visible, stale: [], shown }
    return { ...applyChanges(visible, edits.changes), shown }
  })
  // What the reviewer is being shown that the live site hides (e.g. ['ai']).
  const shownForReview = computed(() => preview.value.shown)
  // The config every component reads.  Writable so loadConfig (and tests) can set it.
  const config = computed({
    get: () => preview.value.config,
    set: (v) => { baseConfig.value = v }
  })
  // Ids of suggestions whose "was" no longer matches the site's text.
  const staleEdits = computed(() => {
    const edits = useEditsStore()
    return baseConfig.value && edits.count ? applyChanges(baseConfig.value, edits.changes).stale : []
  })
  const loading = ref(true)
  const error = ref(null)

  // Direct access to arrays
  const tiers = computed(() => config.value?.tiers || [])
  const categories = computed(() => config.value?.categories || [])
  const services = computed(() => config.value?.services || [])

  // Computed lookups for quick access
  const tiersBySlug = computed(() => {
    if (!config.value?.tiers) return {}
    return Object.fromEntries(
      config.value.tiers.map(t => [t.slug, t])
    )
  })

  const categoriesBySlug = computed(() => {
    if (!config.value?.categories) return {}
    return Object.fromEntries(
      config.value.categories.map(c => [c.slug, c])
    )
  })

  const servicesBySlug = computed(() => {
    if (!config.value?.services) return {}
    return Object.fromEntries(
      config.value.services.map(s => [s.slug, s])
    )
  })

  const bundlesBySlug = computed(() => {
    if (!config.value?.bundles) return {}
    return Object.fromEntries(
      config.value.bundles.map(b => [b.slug, b])
    )
  })

  // Mapping lookup: "service:tier" -> mapping object
  const mappingLookup = computed(() => {
    if (!config.value?.mappings) return {}
    return Object.fromEntries(
      config.value.mappings.map(m => [`${m.service}:${m.tier}`, m])
    )
  })

  // Services available for each tier. Availability IS the existence of a
  // mappings.yaml row for that service+tier — there is no "available: false";
  // an absent row means the service isn't offered at that tier.
  const servicesForTier = computed(() => {
    if (!config.value?.mappings) return {}
    const result = {}
    for (const mapping of config.value.mappings) {
      if (!result[mapping.tier]) result[mapping.tier] = []
      result[mapping.tier].push(mapping.service)
    }
    return result
  })

  // Retention schedules by slug
  const retentionBySlug = computed(() => {
    if (!config.value?.retention?.schedules) return {}
    return Object.fromEntries(
      config.value.retention.schedules.map(r => [r.slug, r])
    )
  })

  // Get mapping for a service-tier combination
  function getMapping(serviceSlug, tierSlug) {
    return mappingLookup.value[`${serviceSlug}:${tierSlug}`] || null
  }

  // Check if a service is available for a tier
  function isServiceAvailableForTier(serviceSlug, tierSlug) {
    return !!getMapping(serviceSlug, tierSlug)
  }

  // Get services available for a tier (full service objects)
  function getServicesForTier(tierSlug) {
    const slugs = servicesForTier.value[tierSlug] || []
    return slugs.map(slug => servicesBySlug.value[slug]).filter(Boolean)
  }

  // Load configuration from JSON file
  async function loadConfig() {
    try {
      loading.value = true
      error.value = null

      // Built from config/*.yaml by scripts/build-config.js (npm run build:config).
      const response = await fetch('/config.json')
      if (!response.ok) {
        throw new Error(`Failed to load config: ${response.status} ${response.statusText}`)
      }

      config.value = await response.json()
    } catch (e) {
      error.value = e.message
      console.error('Failed to load configuration:', e)
    } finally {
      loading.value = false
    }
  }

  return {
    // State
    config,
    baseConfig,
    staleEdits,
    shownForReview,
    loading,
    error,

    // Direct array access
    tiers,
    categories,
    services,

    // Computed lookups
    tiersBySlug,
    categoriesBySlug,
    servicesBySlug,
    bundlesBySlug,
    mappingLookup,
    servicesForTier,
    retentionBySlug,

    // Methods
    loadConfig,
    getMapping,
    isServiceAvailableForTier,
    getServicesForTier
  }
})
