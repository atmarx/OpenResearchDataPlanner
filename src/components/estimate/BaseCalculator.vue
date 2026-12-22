<script setup>
import { ref, computed, inject, useId } from 'vue'
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Check,
  Calculator,
  RefreshCw,
  AlertCircle
} from 'lucide-vue-next'
import PageFeedback from '@/components/feedback/PageFeedback.vue'
import { USAGE_PERIODS } from '@/lib/calculatorTargets'

// Presentational shell shared by every "Help Me Estimate" calculator. It does
// no math: each wrapper (e.g. GenomicsStorageCalculator) owns its inputs via
// useCalculator(id), which holds the formulas and reads the rule-of-thumb
// constants from config/calculators.yaml. `result` already includes the global
// safety_multiplier (1.5× in the example config). The only slot is `inputs`.
//
// Wrapper conventions: dropdowns store an option's *label*, and useCalculator
// finds the option by label, so labels must be unique within a list in the
// YAML. Wrappers seed defaults right after calling useCalculator(), which trips
// its debounced (200 ms) input watcher — results auto-compute without the
// Calculate button, which is just an immediate recalc.

const props = defineProps({
  /**
   * Calculator title
   */
  title: {
    type: String,
    required: true
  },

  /**
   * Calculator description
   */
  description: {
    type: String,
    default: ''
  },

  /**
   * Icon component to display
   */
  icon: {
    type: [Object, Function],
    default: null
  },

  /**
   * Category badge (Storage, Compute, GPU, API). Also load-bearing: exactly
   * 'Storage' switches sub-1 TB results to GB display (see showAsGB).
   */
  categoryLabel: {
    type: String,
    default: ''
  },

  /**
   * Presets array: [{ label, description, ...values }]
   */
  presets: {
    type: Array,
    default: () => []
  },

  /**
   * Current result value
   */
  result: {
    type: Number,
    default: null
  },

  /**
   * Unit for result (TB, SU, GPU-hour, $) — usually useCalculator's outputUnit.label
   */
  resultUnit: {
    type: String,
    default: 'units'
  },

  /**
   * Calculation breakdown: [{ label, value, highlight? }]
   */
  breakdown: {
    type: Array,
    default: () => []
  },

  /**
   * Error message if any
   */
  error: {
    type: String,
    default: null
  },

  /**
   * Relatable comparison text
   */
  comparison: {
    type: String,
    default: null
  },

  /**
   * Whether the result was just added to slate. Owned by the wrapper, which
   * clears it on preset/calculate/reset but not on the debounced auto-recalc.
   */
  justAdded: {
    type: Boolean,
    default: false
  },

  /**
   * False when no slate service matches this calculator's output (the LLM
   * API calculator's dollar figure) — the result stands alone, no button.
   */
  canAddToSlate: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['applyPreset', 'calculate', 'addToSlate', 'reset'])

// How often the work happens, and where the result goes: provided by
// useCalculator, so wrappers don't forward it.
const usage = inject('calculatorUsage', null)
const asksPeriod = computed(() => Boolean(usage?.asks.value))
const planService = usage?.planService || null
const periodName = useId()

const showBreakdown = ref(false)
const showComparison = ref(false)

/**
 * Check if this is a storage calculator showing sub-TB values
 */
const showAsGB = computed(() => {
  return props.categoryLabel === 'Storage' && props.result !== null && props.result < 1
})

/**
 * Format result for display
 */
const formattedResult = computed(() => {
  if (props.result === null) return '—'

  // Dollars read as "$1,234.56", never "1234.6 $".
  if (isCurrency.value) {
    return `$${props.result.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  // For storage < 1 TB, show as GB. ×1024 because useCalculator's TB is binary
  // (bytes / 1024^4), so this stays consistent with its breakdown rows.
  if (showAsGB.value) {
    const gb = Math.round(props.result * 1024)
    return gb.toLocaleString()
  }

  if (props.result >= 1000) {
    return props.result.toLocaleString()
  } else if (props.result >= 1) {
    return props.result.toFixed(1)
  } else {
    return props.result.toFixed(2)
  }
})

/**
 * Get the display unit (GB for small storage, otherwise original)
 */
const isCurrency = computed(() => props.resultUnit === '$')

const displayUnit = computed(() => {
  if (isCurrency.value) return ''
  if (showAsGB.value) {
    return 'GB'
  }
  return props.resultUnit
})

/**
 * Handle preset click
 */
function handlePresetClick(preset) {
  emit('applyPreset', preset)
}

/**
 * Handle calculate button
 */
function handleCalculate() {
  emit('calculate')
}

/**
 * Handle add to slate button
 */
function handleAddToSlate() {
  emit('addToSlate')
}

/**
 * Handle reset button
 */
function handleReset() {
  emit('reset')
}
</script>

<template>
  <div class="bg-surface rounded-lg border border-border overflow-hidden">
    <!-- Header -->
    <div class="px-6 py-4 border-b border-border bg-canvas">
      <div class="flex items-center gap-3">
        <div
          v-if="icon"
          class="w-10 h-10 rounded-lg bg-surface-alt text-primary flex items-center justify-center"
        >
          <component :is="icon" class="w-5 h-5" />
        </div>
        <div class="flex-1">
          <div class="flex items-center gap-2">
            <h3 class="text-lg font-semibold text-text">{{ title }}</h3>
            <span
              v-if="categoryLabel"
              class="text-xs px-2 py-0.5 rounded-full bg-surface-alt text-text-secondary"
            >
              {{ categoryLabel }}
            </span>
          </div>
          <p v-if="description" class="text-sm text-text-muted">{{ description }}</p>
        </div>
      </div>
    </div>

    <!-- Presets -->
    <div v-if="presets.length > 0" class="px-6 py-4 border-b border-border bg-canvas/50">
      <div class="text-xs font-medium text-text-muted uppercase tracking-wide mb-2">
        Quick Presets
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="preset in presets"
          :key="preset.label"
          @click="handlePresetClick(preset)"
          class="px-3 py-1.5 text-sm bg-surface border border-border rounded-lg hover:border-primary hover:bg-surface-alt transition-colors"
          :title="preset.description"
        >
          {{ preset.label }}
        </button>
      </div>
    </div>

    <!-- Input Section (slot) -->
    <div class="px-6 py-5">
      <slot name="inputs">
        <p class="text-text-muted text-sm">Configure your inputs above to estimate requirements.</p>
      </slot>
    </div>

    <!-- Calculate Button -->
    <div class="px-6 py-3 border-t border-border bg-canvas">
      <div class="flex items-center gap-3">
        <button
          @click="handleCalculate"
          class="flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-lg hover:bg-primary-dark transition-colors"
        >
          <Calculator class="w-4 h-4" />
          Calculate
        </button>
        <button
          @click="handleReset"
          class="flex items-center gap-2 px-3 py-2 text-text-secondary hover:text-text hover:bg-surface-alt rounded-lg transition-colors"
          title="Reset to defaults"
        >
          <RefreshCw class="w-4 h-4" />
        </button>
      </div>
    </div>

    <!-- Result Section -->
    <div
      v-if="result !== null || error"
      class="px-6 py-5 border-t border-border"
      :class="error ? 'bg-red-50 dark:bg-red-900/20' : 'bg-surface-alt'"
    >
      <!-- Error Display -->
      <div v-if="error" class="flex items-start gap-3 text-red-700 dark:text-red-300">
        <AlertCircle class="w-5 h-5 mt-0.5 flex-shrink-0" />
        <p>{{ error }}</p>
      </div>

      <!-- Result Display -->
      <div v-else>
        <div class="text-center mb-4">
          <div class="text-4xl font-bold text-text">
            {{ formattedResult }}
            <span class="text-xl font-normal text-text-muted">{{ displayUnit }}</span>
          </div>

          <!-- Relatable comparison (hidden by default) -->
          <div v-if="comparison" class="mt-3">
            <button
              v-if="!showComparison"
              @click="showComparison = true"
              class="text-sm text-primary hover:text-primary-dark hover:underline"
            >
              Put this in perspective
            </button>
            <p
              v-else
              class="text-sm text-text-secondary italic bg-surface-alt rounded-lg px-3 py-2 inline-block"
            >
              {{ comparison }}
            </p>
          </div>
        </div>

        <!-- Breakdown Toggle -->
        <div v-if="breakdown.length > 0" class="mt-4">
          <button
            @click="showBreakdown = !showBreakdown"
            class="flex items-center gap-2 text-sm text-text-secondary hover:text-text"
          >
            <component :is="showBreakdown ? ChevronUp : ChevronDown" class="w-4 h-4" />
            {{ showBreakdown ? 'Hide' : 'Show' }} calculation
          </button>

          <div
            v-if="showBreakdown"
            class="mt-3 bg-surface rounded-lg border border-border divide-y divide-border"
          >
            <div
              v-for="(item, index) in breakdown"
              :key="index"
              class="flex justify-between px-4 py-2 text-sm"
              :class="item.highlight ? 'font-semibold bg-surface-alt' : ''"
            >
              <span class="text-text-secondary">{{ item.label }}</span>
              <span class="text-text">{{ item.value }}</span>
            </div>
          </div>
        </div>

        <!-- How often: turns a job's total into the monthly figure budgets use -->
        <fieldset v-if="asksPeriod && (canAddToSlate || planService)" class="mt-6 rounded-lg border border-border bg-surface p-4">
          <legend class="px-1 text-sm font-medium text-text-secondary">How often will you do this work?</legend>
          <div class="flex flex-wrap gap-x-5 gap-y-2">
            <label v-for="p in USAGE_PERIODS" :key="p.id" class="flex cursor-pointer items-center gap-2 text-sm text-text">
              <input
                v-model="usage.period.value"
                type="radio"
                :name="periodName"
                :value="p.id"
                class="border-border-strong text-primary focus:ring-primary"
              />
              {{ p.label }}
            </label>
          </div>
          <p class="mt-3 text-sm text-text" aria-live="polite">
            Budgeted as <strong>{{ usage.monthly.value.toLocaleString() }} {{ usage.unit.value.plural }} a month</strong><template v-if="usage.period.value === 'grant'">, spread over your {{ usage.grantMonths.value }}-month grant</template><template v-else-if="usage.period.value === 'year'">, spread over 12 months</template>.
          </p>
        </fieldset>

        <!-- Add to Slate / plan button -->
        <p v-if="!canAddToSlate && !planService" class="mt-6 text-center text-sm text-text-muted">
          No slate service is priced this way. Carry this figure into your budget directly.
        </p>
        <div v-else class="mt-6 flex justify-center">
          <button
            v-if="!justAdded"
            @click="handleAddToSlate"
            class="flex items-center gap-2 px-6 py-3 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 dark:bg-green-500 dark:hover:bg-green-600 transition-colors shadow-sm"
          >
            <Plus class="w-5 h-5" />
            {{ planService ? `Use for ${planService}` : 'Add to Slate' }}
          </button>
          <div
            v-else
            class="flex items-center gap-2 px-6 py-3 bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-300 rounded-lg font-medium"
          >
            <Check class="w-5 h-5" />
            {{ planService ? 'Added to your plan' : 'Added to Slate!' }}
          </div>
        </div>

        <!-- Feedback -->
        <PageFeedback
          variant="inline"
          prompt="Was this calculator helpful?"
          :metadata="{ type: 'calculator' }"
        />
      </div>
    </div>
  </div>
</template>
