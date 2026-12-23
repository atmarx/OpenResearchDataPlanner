<script setup>
import { computed, ref } from 'vue'
import { useConfigStore } from '@/stores/configStore'
import { useSessionStore } from '@/stores/sessionStore'
import { Info, ChevronDown, ChevronUp, AlertTriangle, Calculator } from 'lucide-vue-next'
import { renderMarkdown } from '@/lib/markdown'
import { archiveYearsFor } from '@/lib/pricing'
import ExplainerJit from '@/components/explainers/ExplainerJit.vue'
import RateSizer from '@/components/services/RateSizer.vue'
import CalculatorPicker from '@/components/estimate/CalculatorPicker.vue'
import { calculatorsForService } from '@/lib/calculatorTargets'
import { canSizeByRate, familyView, sizingLabel } from '@/lib/serviceFamilies'
import { quantityPeriod } from '@/lib/serviceInfo'

const configStore = useConfigStore()
const sessionStore = useSessionStore()

// Track which services have expanded details
const expandedServices = ref(new Set())

// Get selected services with their config
const selectedServices = computed(() => {
  return sessionStore.session.selected_services.map(s => ({
    ...s,
    config: configStore.servicesBySlug[s.service_slug],
    mapping: configStore.getMapping(s.service_slug, sessionStore.selectedTier)
  }))
})

// Services that require acknowledgment but haven't been acknowledged yet
const pendingAcknowledgments = computed(() => {
  return selectedServices.value.filter(s =>
    s.config?.acknowledgment?.required && !s.acknowledged
  )
})

// Toggle service expansion
function toggleExpand(slug) {
  if (expandedServices.value.has(slug)) {
    expandedServices.value.delete(slug)
  } else {
    expandedServices.value.add(slug)
  }
}

// Update estimate for a service
function updateEstimate(serviceSlug, value) {
  sessionStore.updateServiceEstimate(serviceSlug, parseFloat(value) || 0)
}

// Help Me Estimate: calculators that count in the unit a service is priced in.
const calculatorsFor = (service) => calculatorsForService(service, configStore.config?.calculators)
const estimatingSlug = ref(null)
const estimatingService = computed(() => configStore.servicesBySlug[estimatingSlug.value] || null)

function applyCalculator(quantity) {
  sessionStore.updateServiceEstimate(estimatingSlug.value, quantity)
  estimatingSlug.value = null
}

// Budget a pass-through cloud service from an hourly rate (RateSizer).
function applySizing(serviceSlug, sizing) {
  sessionStore.updateServiceSizing(serviceSlug, sizing)
}

// Apply preset value
function applyPreset(serviceSlug, value) {
  sessionStore.updateServiceEstimate(serviceSlug, value)
}

// Toggle subsidy. use_subsidy holds a single slug, so the opt-in subsidy
// checkboxes behave like a deselectable radio group — picking one replaces any
// other. auto_apply subsidies are never stored here; the cost engine applies them.
function toggleSubsidy(serviceSlug, subsidySlug) {
  const current = sessionStore.session.selected_services.find(
    s => s.service_slug === serviceSlug
  )?.use_subsidy

  if (current === subsidySlug) {
    sessionStore.updateServiceSubsidy(serviceSlug, null)
  } else {
    sessionStore.updateServiceSubsidy(serviceSlug, subsidySlug)
  }
}

// Get archive service if applicable
function getArchiveService(service) {
  if (!service.config?.archive_option?.service_slug) return null
  return configStore.servicesBySlug[service.config.archive_option.service_slug]
}

// Archive years after the grant (lib/pricing archiveYearsFor). Zero means the
// retention schedule ends inside the grant, so there's no archive to size.
const archiveYears = computed(() => archiveYearsFor(
  sessionStore.session.retention.schedules,
  configStore.config?.retention?.schedules || [],
  sessionStore.session.grant_period.months
))

// Suggested archive size (active estimate × retention archive_ratio). Shown in
// the input while archive_estimate is null, and priced as-shown everywhere
// (lib/pricing effectiveArchiveEstimate) — what you see is what you pay. Typing
// a value (0 included) overrides it.
function getDefaultArchiveEstimate(service) {
  const ratio = sessionStore.session.retention.archive_ratio
  return (service.estimate || 0) * ratio
}

// Update archive estimate
function updateArchiveEstimate(serviceSlug, value) {
  sessionStore.updateServiceArchiveEstimate(serviceSlug, parseFloat(value) || 0)
}

// Toggle acknowledgment
function toggleAcknowledgment(serviceSlug, acknowledged) {
  sessionStore.updateServiceAcknowledgment(serviceSlug, acknowledged)
}
</script>

<template>
  <div class="p-8">
    <div class="mb-6">
      <h2 class="text-2xl font-bold mb-2 text-text">
        Usage Estimates
      </h2>
      <p class="text-text-secondary">
        Enter your estimated usage for each service.
        These estimates will be used to calculate your budget.
      </p>
    </div>

    <div class="space-y-6">
      <div
        v-for="service in selectedServices"
        :key="service.service_slug"
        class="border rounded-lg overflow-hidden border-border"
      >
        <!-- Service header -->
        <button
          @click="toggleExpand(service.service_slug)"
          class="w-full px-4 py-3 flex items-center justify-between text-left bg-canvas"
        >
          <div>
            <h3 class="font-medium text-text">
              {{ service.config?.name }}
            </h3>
            <p class="text-sm text-text-muted">
              {{ service.config?.description }}
            </p>
          </div>
          <component
            :is="expandedServices.has(service.service_slug) ? ChevronUp : ChevronDown"
            class="w-5 h-5 text-text-muted"
          />
        </button>

        <!-- Service details -->
        <div class="p-4 space-y-4">
          <!-- Main estimate input -->
          <div>
            <label class="block text-sm font-medium mb-1 text-text-secondary">
              {{ service.config?.estimation?.prompt || 'Estimated usage' }}
            </label>

            <div class="flex items-center gap-3">
              <input
                type="number"
                :value="service.estimate"
                @input="updateEstimate(service.service_slug, $event.target.value)"
                :min="service.config?.estimation?.min_value || 0"
                :max="service.config?.estimation?.max_value"
                :step="service.config?.estimation?.step || 1"
                class="block w-40 px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary bg-surface border-border-strong text-text"
              />
              <span class="text-text-secondary">
                {{ service.config?.estimation?.unit_display || service.config?.cost_model?.unit_label || 'units' }}
                {{ quantityPeriod(service.config?.cost_model) }}
              </span>
            </div>

            <!-- Presets -->
            <div v-if="service.config?.estimation?.presets?.length" class="mt-3">
              <p class="text-xs mb-2 text-text-muted">Quick estimates:</p>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="preset in service.config.estimation.presets"
                  :key="preset.value"
                  @click="applyPreset(service.service_slug, preset.value)"
                  class="px-3 py-1.5 text-xs rounded-md transition-colors"
                  :class="[
                    service.estimate === preset.value
                      ? 'bg-primary text-on-primary'
                      : 'bg-primary/10 text-primary hover:bg-primary/20'
                  ]"
                  :title="preset.description"
                >
                  {{ preset.label }}
                </button>
              </div>
            </div>

            <!-- Calculators, for services counted in TB, SU or GPU-hours -->
            <button
              v-if="calculatorsFor(service.config).length"
              type="button"
              @click="estimatingSlug = service.service_slug"
              class="mt-3 inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
            >
              <Calculator class="h-4 w-4" aria-hidden="true" />
              Not sure? Use a calculator<span class="sr-only"> for {{ service.config.name }}</span>
            </button>

            <!-- What the figure stands for, when it came from an hourly rate -->
            <p v-if="service.sizing" class="mt-2 text-xs text-text-muted">
              Budgeted as {{ sizingLabel(service.sizing) }}.
            </p>

            <!-- Rate helper: family members budgeted in dollars (service-families.yaml) -->
            <RateSizer
              v-if="canSizeByRate(service.config)"
              :service="service.config"
              :sizing="service.sizing"
              :family="familyView(service.config, configStore.config)"
              @apply="applySizing(service.service_slug, $event)"
            />
          </div>

          <!-- Subsidies -->
          <div v-if="service.config?.subsidies?.filter(s => !s.auto_apply)?.length">
            <p class="text-sm font-medium mb-2 text-text-secondary">Available subsidies:</p>
            <div class="space-y-2">
              <label
                v-for="subsidy in service.config.subsidies.filter(s => !s.auto_apply)"
                :key="subsidy.slug"
                class="flex items-start gap-3 p-3 rounded-md border cursor-pointer transition-colors"
                :class="[
                  service.use_subsidy === subsidy.slug
                    ? 'border-green-500 bg-green-50 dark:bg-green-900/30'
                    : 'border-border hover:border-border-strong'
                ]"
              >
                <input
                  type="checkbox"
                  :checked="service.use_subsidy === subsidy.slug"
                  @change="toggleSubsidy(service.service_slug, subsidy.slug)"
                  class="mt-0.5 rounded border-border-strong text-green-600 focus:ring-green-500"
                />
                <div>
                  <p class="font-medium text-sm text-text">{{ subsidy.name }}</p>
                  <p class="text-xs text-text-secondary">{{ subsidy.description }}</p>
                  <p
                    v-if="subsidy.condition"
                    class="text-xs mt-1 text-yellow-700 dark:text-yellow-300"
                  >
                    {{ subsidy.condition }}
                  </p>
                </div>
              </label>
            </div>
          </div>

          <!-- Service limitations acknowledgment -->
          <div
            v-if="service.config?.acknowledgment?.required"
            class="border-t pt-4 mt-4 border-border"
          >
            <div
              class="p-4 rounded-lg border"
              :class="[
                service.acknowledged
                  ? 'bg-green-50 border-green-200 dark:bg-green-900/30 dark:border-green-700'
                  : 'bg-amber-50 border-amber-200 dark:bg-amber-900/30 dark:border-amber-700'
              ]"
            >
              <div class="flex items-start gap-3">
                <AlertTriangle
                  class="w-5 h-5 flex-shrink-0 mt-0.5"
                  :class="service.acknowledged ? 'text-green-600' : 'text-amber-500'"
                />
                <div class="flex-1">
                  <h4 class="font-medium text-sm text-text">
                    {{ service.config.acknowledgment.title }}
                  </h4>
                  <p class="text-sm mt-1 text-text-secondary">
                    {{ service.config.acknowledgment.message }}
                  </p>
                  <ul class="mt-2 space-y-1">
                    <li
                      v-for="(item, idx) in service.config.acknowledgment.items"
                      :key="idx"
                      class="text-sm flex items-start gap-2 text-text-secondary"
                    >
                      <span class="text-amber-500 mt-0.5">•</span>
                      {{ item }}
                    </li>
                  </ul>
                  <label class="flex items-center gap-2 mt-3 cursor-pointer">
                    <input
                      type="checkbox"
                      :checked="service.acknowledged"
                      @change="toggleAcknowledgment(service.service_slug, $event.target.checked)"
                      class="rounded border-border-strong text-green-600 focus:ring-green-500"
                    />
                    <span class="text-sm font-medium text-text-secondary">
                      I understand these limitations
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <!-- Archive storage (for storage services) -->
          <div v-if="getArchiveService(service) && archiveYears > 0">
            <div class="border-t pt-4 mt-4 border-border">
              <p class="text-sm font-medium mb-2 flex items-center gap-1 text-text-secondary">
                <Info class="w-4 h-4 text-text-muted" />
                Long-term archive storage
              </p>
              <p class="text-xs mb-1 text-text-muted">
                Archive storage is a lower-cost option for data you need to keep for the
                {{ archiveYears.toFixed(1) }} years after your grant ends but won't access day-to-day.  The amount below is based on your archive ratio
                ({{ Math.round(sessionStore.session.retention.archive_ratio * 100) }}% of active storage).
              </p>
              <p class="text-xs mb-3 text-text-muted">
                {{ service.config.archive_option.description }}
              </p>

              <div class="flex items-center gap-3">
                <input
                  type="number"
                  :value="service.archive_estimate ?? getDefaultArchiveEstimate(service)"
                  @input="updateArchiveEstimate(service.service_slug, $event.target.value)"
                  min="0"
                  step="1"
                  class="block w-32 px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary bg-surface border-border-strong text-text"
                />
                <span class="text-sm text-text-secondary">
                  {{ getArchiveService(service)?.cost_model?.unit_label }} for archive
                </span>
                <button
                  @click="updateArchiveEstimate(service.service_slug, getDefaultArchiveEstimate(service))"
                  class="text-xs text-primary hover:underline"
                >
                  Reset to {{ Math.round(sessionStore.session.retention.archive_ratio * 100) }}%
                </button>
              </div>
            </div>
          </div>

          <!-- Expanded details -->
          <div
            v-if="expandedServices.has(service.service_slug)"
            class="border-t pt-4 mt-4 border-border"
          >
            <h4 class="text-sm font-medium mb-2 text-text-secondary">Pricing Details</h4>
            <div class="text-sm space-y-1 text-text-secondary">
              <p v-if="service.config?.cost_model?.type === 'unit'">
                Unit price: ${{ service.config.cost_model.price }}/{{ service.config.cost_model.unit }}{{ service.config.cost_model.billing_period === 'one-time' ? ', charged once' : quantityPeriod(service.config.cost_model) }}
              </p>
              <p v-else-if="service.config?.cost_model?.type === 'tiered'">
                <span class="block font-medium">Tiered pricing:</span>
                <span
                  v-for="(tier, idx) in service.config.cost_model.tiers"
                  :key="idx"
                  class="block ml-2"
                >
                  {{ tier.label }}: ${{ tier.price }}/{{ service.config.cost_model.unit }}
                  <span v-if="tier.up_to">(up to {{ tier.up_to.toLocaleString() }})</span>
                </span>
              </p>
            </div>

            <!-- Spot / Flex / preemptible advice — budget stays at standard -->
            <div v-if="service.config?.pricing_explainer" class="mt-2">
              <ExplainerJit
                :explainer-id="service.config.pricing_explainer"
                anchor="service-pricing"
              />
            </div>

            <!-- Auto-applied subsidies -->
            <div v-if="service.config?.subsidies?.filter(s => s.auto_apply)?.length" class="mt-3">
              <p class="text-sm font-medium mb-1 text-text-secondary">Auto-applied subsidies:</p>
              <ul
                class="text-sm space-y-1 text-green-700 dark:text-green-400"
              >
                <li v-for="subsidy in service.config.subsidies.filter(s => s.auto_apply)" :key="subsidy.slug">
                  {{ subsidy.name }}: {{ subsidy.description }}
                </li>
              </ul>
            </div>

            <!-- Service notes (tier mapping notes from mappings.yaml — trusted config, rendered unsanitized) -->
            <div
              v-if="service.mapping?.notes"
              class="mt-3 p-3 rounded-md bg-yellow-50 dark:bg-yellow-900/30"
            >
              <div
                class="text-sm md-body text-yellow-800 dark:text-yellow-200"
              
                v-html="renderMarkdown(service.mapping.notes)"
              ></div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Validation messages — mirror the 'estimate' gate in useWizard.canProceed -->
    <div
      v-if="selectedServices.some(s => !s.estimate || s.estimate <= 0)"
      class="mt-6 p-4 rounded-lg flex items-start gap-3 bg-yellow-50 dark:bg-yellow-900/30"
    >
      <Info class="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
      <p
        class="text-sm text-yellow-800 dark:text-yellow-200"
      >
        Please enter usage estimates for all selected services to continue.
      </p>
    </div>

    <div
      v-if="pendingAcknowledgments.length > 0"
      class="mt-4 p-4 rounded-lg flex items-start gap-3 bg-amber-50 dark:bg-amber-900/30"
    >
      <AlertTriangle class="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
      <div
        class="text-sm text-amber-800 dark:text-amber-200"
      >
        <p class="font-medium">Acknowledgment required</p>
        <p>
          Please review and acknowledge the limitations for:
          {{ pendingAcknowledgments.map(s => s.config?.name).join(', ') }}
        </p>
      </div>
    </div>

    <CalculatorPicker
      v-if="estimatingService"
      :service="estimatingService"
      :calculators="calculatorsFor(estimatingService)"
      @apply="applyCalculator"
      @close="estimatingSlug = null"
    />
  </div>
</template>
