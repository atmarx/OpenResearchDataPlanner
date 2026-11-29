<script setup>
import { ref, computed, watch } from 'vue'
import { useCalculator } from '@/composables/useCalculator'
import BaseCalculator from './BaseCalculator.vue'
import ExplainerJit from '@/components/explainers/ExplainerJit.vue'
import { tiersForModel, llmCost } from '@/lib/llmPricing'
import { MessageSquareText, Info, AlertTriangle } from 'lucide-vue-next'

const emit = defineEmits(['added'])

// $ = requests_per_day × days × (input_tokens × input_per_million +
// output_tokens × output_per_million) / 1e6. Prices are per million tokens in
// calculators.yaml → llm-api-costs.models; the global safety_multiplier applies too.
// The estimate is always at the Standard rate; a processing option (Batch,
// Flex, Fast, off-peak — llm-api-costs.processing_tiers) is shown beside it.
const {
  config,
  inputs,
  result,
  breakdown,
  error,
  outputUnit,
  relatableComparison,
  applyPreset,
  calculate,
  addToSlate,
  canAddToSlate,
  resetInputs
} = useCalculator('llm-api-costs')

const justAdded = ref(false)

// Initialize with defaults
inputs.model = null
inputs.use_case = null
inputs.input_tokens = 1000
inputs.output_tokens = 500
inputs.requests_per_day = 10
inputs.time_period = 'Monthly'
inputs.custom_days = 365
inputs.processing_tier = 'standard'

// Selected model details
const selectedModel = computed(() => {
  if (!inputs.model || !config.value?.models) return null
  return config.value.models.find(m => m.label === inputs.model)
})

// Processing options this model's provider actually sells (Standard first)
const processingOptions = computed(() =>
  tiersForModel(selectedModel.value, config.value?.processing_tiers)
)
const selectedOption = computed(() =>
  processingOptions.value.find(t => t.id === inputs.processing_tier) || processingOptions.value[0]
)
// Back to Standard when a new model doesn't offer the chosen option
watch(processingOptions, (opts) => {
  if (!opts.some(t => t.id === inputs.processing_tier)) inputs.processing_tier = 'standard'
})

// What the workload would cost with the chosen option, vs the Standard budget
const optionComparison = computed(() => {
  const model = selectedModel.value
  const opt = selectedOption.value
  if (!model || !opt || opt.id === 'standard') return null
  const period = config.value?.time_periods?.find(p => p.label === inputs.time_period)
  const days = period ? (period.multiplier === 0 ? (inputs.custom_days || 365) : period.multiplier) : 1
  const load = {
    inputTokens: inputs.input_tokens || 0,
    outputTokens: inputs.output_tokens || 0,
    requests: (inputs.requests_per_day || 1) * days
  }
  const standard = llmCost(model, load)
  const alt = llmCost(model, load, opt)
  return { standard: standard.total, alt: alt.total, rates: alt.rates }
})

// Selected use case
const selectedUseCase = computed(() => {
  if (!inputs.use_case || !config.value?.use_cases) return null
  return config.value.use_cases.find(u => u.label === inputs.use_case)
})

// Time period multiplier (days). multiplier: 0 in calculators.yaml is the
// sentinel for "Grant period (custom)" → use custom_days. Mirrors
// useCalculator's math; currently unused in this component.
const timePeriodMultiplier = computed(() => {
  if (!inputs.time_period || !config.value?.time_periods) return 1
  const period = config.value.time_periods.find(p => p.label === inputs.time_period)
  if (!period) return 1
  if (period.multiplier === 0) return inputs.custom_days || 365
  return period.multiplier
})

// Is custom time period
const isCustomPeriod = computed(() => {
  const period = config.value?.time_periods?.find(p => p.label === inputs.time_period)
  return period?.multiplier === 0
})

// Group models by provider
const modelsByProvider = computed(() => {
  if (!config.value?.models) return {}
  return config.value.models.reduce((acc, model) => {
    if (!acc[model.provider]) acc[model.provider] = []
    acc[model.provider].push(model)
    return acc
  }, {})
})

// When use case changes, update token estimates. avg_input_tokens: 0 marks
// "Custom (manual entry)", which leaves whatever the user typed in place.
watch(() => inputs.use_case, (newUseCase) => {
  const useCase = config.value?.use_cases?.find(u => u.label === newUseCase)
  if (useCase && useCase.avg_input_tokens > 0) {
    inputs.input_tokens = useCase.avg_input_tokens
    inputs.output_tokens = useCase.avg_output_tokens
  }
})

// Presets are use cases, whose fields (avg_*_tokens) don't match the input
// names, so applyPreset() would be useless here — map them by hand. No explicit
// calculate(): the input changes trip useCalculator's debounced auto-recalc.
function handleApplyPreset(preset) {
  const useCase = config.value?.use_cases?.find(u => u.label === preset.label)
  if (useCase) {
    inputs.use_case = useCase.label
    if (useCase.avg_input_tokens > 0) {
      inputs.input_tokens = useCase.avg_input_tokens
      inputs.output_tokens = useCase.avg_output_tokens
    }
  }
  justAdded.value = false
}

function handleCalculate() {
  calculate()
  justAdded.value = false
}

function handleReset() {
  resetInputs()
  inputs.model = null
  inputs.use_case = null
  inputs.input_tokens = 1000
  inputs.output_tokens = 500
  inputs.requests_per_day = 10
  inputs.time_period = 'Monthly'
  inputs.custom_days = 365
  inputs.processing_tier = 'standard'
  justAdded.value = false
}

function handleAddToSlate() {
  if (addToSlate()) {
    justAdded.value = true
    emit('added')
  }
}

// Create presets from use cases (minus the zero-token "Custom" entry)
const presets = computed(() => {
  return config.value?.use_cases?.filter(u => u.avg_input_tokens > 0).map(u => ({
    label: u.label,
    description: u.description
  })) || []
})

// Format currency — only used by the #result-display slot below, which never renders
function formatCurrency(amount) {
  if (amount < 0.01) return `$${amount.toFixed(4)}`
  if (amount < 1) return `$${amount.toFixed(3)}`
  if (amount < 100) return `$${amount.toFixed(2)}`
  return `$${Math.round(amount).toLocaleString()}`
}

// Suffix in the model list: why a model is grayed out, or what to know about
// one that's still selectable (preview, deprecated with its shutdown date).
function statusLabel(model) {
  switch (model.status) {
    case 'limited': return 'Verified organisations only'
    case 'preview': return 'Preview'
    case 'deprecated': return model.shutdown ? `Deprecated, shuts down ${model.shutdown}` : 'Deprecated'
    case 'embargoed': return 'Embargoed'
    default: return model.disabled ? 'Unavailable' : ''
  }
}

function formatRate(n) {
  return Number(n).toFixed(2).replace(/\.00$/, '')
}
</script>

<template>
  <BaseCalculator
    title="LLM API Costs"
    description="Estimate costs for commercial LLM APIs for grant budgeting"
    category-label="API"
    :icon="MessageSquareText"
    :presets="presets"
    :result="result"
    result-unit="$"
    :breakdown="breakdown"
    :error="error"
    :comparison="relatableComparison"
    :just-added="justAdded"
    :can-add-to-slate="canAddToSlate"
    @apply-preset="handleApplyPreset"
    @calculate="handleCalculate"
    @add-to-slate="handleAddToSlate"
    @reset="handleReset"
  >
    <template #inputs>
      <div class="space-y-4">
        <!-- PHI / BAA compliance guardrail (config-driven) -->
        <div
          v-if="config?.phi_notice"
          class="flex items-start gap-2 p-3 rounded-lg text-xs bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/50"
        >
          <AlertTriangle class="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
          <span>{{ config?.phi_notice }}</span>
        </div>

        <!-- Model Selection -->
        <div>
          <label class="block text-sm font-medium text-text-secondary mb-1">
            LLM Model
          </label>
          <select
            v-model="inputs.model"
            class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
          >
            <option :value="null" disabled>Select a model...</option>
            <optgroup v-for="(models, provider) in modelsByProvider" :key="provider" :label="provider">
              <option
                v-for="model in models"
                :key="model.label"
                :value="model.label"
                :disabled="model.disabled"
              >
                {{ model.label }}{{ statusLabel(model) ? ` — ${statusLabel(model)}` : '' }}
              </option>
            </optgroup>
          </select>
          <div v-if="selectedModel" class="mt-2 p-2 bg-surface-alt rounded-lg text-xs">
            <p class="text-text-secondary">{{ selectedModel.description }}</p>
            <div class="flex gap-4 mt-1 text-text-muted">
              <span>Input: ${{ selectedModel.input_per_million }}/M tokens</span>
              <span>Output: ${{ selectedModel.output_per_million }}/M tokens</span>
            </div>
            <p v-if="selectedModel.status === 'deprecated' && selectedModel.shutdown" class="mt-1 text-amber-700 dark:text-amber-300">
              Deprecated: shuts down {{ selectedModel.shutdown }}. Budget a replacement if your grant runs past that date.
            </p>
            <p v-if="selectedModel.price_note" class="mt-1 text-amber-700 dark:text-amber-300">
              {{ selectedModel.price_note }}
            </p>
          </div>
        </div>

        <!-- Processing option. Standard is the default and the budget figure;
             the others show what the same workload would cost another way.
             Only options the model's provider sells are listed. -->
        <div v-if="selectedModel">
          <label class="block text-sm font-medium text-text-secondary mb-1">
            Processing
          </label>
          <select
            v-model="inputs.processing_tier"
            class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
          >
            <option v-for="opt in processingOptions" :key="opt.id" :value="opt.id">
              {{ opt.label }}{{ opt.id === 'standard' ? ' (budget figure)' : '' }}
            </option>
          </select>
          <p v-if="selectedOption?.note" class="mt-1 text-xs text-text-muted">
            {{ selectedOption.note }}
          </p>
          <p
            v-if="optionComparison"
            class="mt-1 text-xs text-text-secondary"
          >
            With {{ selectedOption.label }}: ${{ formatRate(optionComparison.rates.input) }} / ${{ formatRate(optionComparison.rates.output) }} per M tokens,
            about ${{ optionComparison.alt.toFixed(2) }} for this workload vs ${{ optionComparison.standard.toFixed(2) }} at Standard.
            The estimate stays at Standard.
          </p>
          <p
            v-if="processingOptions.some(o => o.waits)"
            class="mt-1 text-xs text-text-muted"
          >
            Batch, Flex and off-peak suit work where nobody's waiting on the answer.
          </p>
          <div class="mt-1">
            <ExplainerJit explainer-id="paying-less-to-wait" anchor="llm-model-price" />
          </div>
        </div>

        <!-- Use Case -->
        <div>
          <label class="block text-sm font-medium text-text-secondary mb-1">
            Use Case
          </label>
          <select
            v-model="inputs.use_case"
            class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
          >
            <option :value="null" disabled>Select a use case...</option>
            <option v-for="uc in config?.use_cases || []" :key="uc.label" :value="uc.label">
              {{ uc.label }}
            </option>
          </select>
          <p v-if="selectedUseCase" class="mt-1 text-xs text-text-muted">
            {{ selectedUseCase.description }}
          </p>
        </div>

        <!-- Token Estimates -->
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-text-secondary mb-1">
              Input Tokens (per request)
            </label>
            <input
              v-model.number="inputs.input_tokens"
              type="number"
              min="1"
              class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-text-secondary mb-1">
              Output Tokens (per request)
            </label>
            <input
              v-model.number="inputs.output_tokens"
              type="number"
              min="1"
              class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
        </div>

        <!-- Volume -->
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-text-secondary mb-1">
              Requests per Day
            </label>
            <input
              v-model.number="inputs.requests_per_day"
              type="number"
              min="1"
              class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-text-secondary mb-1">
              Time Period
            </label>
            <select
              v-model="inputs.time_period"
              class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
            >
              <option v-for="tp in config?.time_periods || []" :key="tp.label" :value="tp.label">
                {{ tp.label }}
              </option>
            </select>
          </div>
        </div>

        <!-- Custom Grant Period -->
        <div v-if="isCustomPeriod">
          <label class="block text-sm font-medium text-text-secondary mb-1">
            Grant Period (days)
          </label>
          <input
            v-model.number="inputs.custom_days"
            type="number"
            min="1"
            placeholder="e.g., 365 for 1 year, 1095 for 3 years"
            class="w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary"
          />
          <p class="mt-1 text-xs text-text-muted">
            Common: 365 (1 year), 730 (2 years), 1095 (3 years), 1825 (5 years)
          </p>
        </div>

        <!-- Tips (first three only — order in calculators.yaml matters) -->
        <div v-if="config?.tips" class="bg-surface-alt rounded-lg p-3 text-sm">
          <div class="flex items-start gap-2">
            <Info class="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            <div>
              <p class="font-medium text-primary mb-1">Estimation Tips</p>
              <ul class="text-primary text-xs space-y-0.5">
                <li v-for="tip in config.tips.slice(0, 3)" :key="tip">{{ tip }}</li>
              </ul>
            </div>
          </div>
        </div>

        <!-- Pricing Warning (date is hardcoded; keep in sync with the "Pricing as of" note in calculators.yaml) -->
        <div class="bg-yellow-50 dark:bg-yellow-900/20 rounded-lg p-3 text-sm">
          <div class="flex items-start gap-2">
            <AlertTriangle class="w-4 h-4 text-yellow-600 dark:text-yellow-400 flex-shrink-0 mt-0.5" />
            <p class="text-yellow-700 dark:text-yellow-300 text-xs">
              <strong>Note:</strong> API pricing changes frequently. Verify current prices
              with providers before finalizing grant budgets. Prices were checked
              on 29 November 2026.
            </p>
          </div>
        </div>
      </div>
    </template>

    <!-- Custom result display for currency. Dead: BaseCalculator has no
         result-display slot, so the result renders through its generic
         formatter (e.g. "12.3 $"). -->
    <template #result-display="{ result: r }">
      <div class="text-center">
        <p class="text-3xl font-bold text-green-600 dark:text-green-400">
          {{ formatCurrency(r) }}
        </p>
        <p class="text-sm text-text-muted mt-1">
          Estimated {{ inputs.time_period?.toLowerCase() || 'total' }} cost
        </p>
      </div>
    </template>
  </BaseCalculator>
</template>
