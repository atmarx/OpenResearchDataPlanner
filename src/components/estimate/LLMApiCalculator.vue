<script setup>
import { ref, computed, watch } from 'vue'
import { useCalculator } from '@/composables/useCalculator'
import BaseCalculator from './BaseCalculator.vue'
import ExplainerJit from '@/components/explainers/ExplainerJit.vue'
import {
  configForRoute,
  defaultRoute,
  tiersForModel,
  llmCost,
  llmLoad,
  compareModels,
  defaultThinkingLevel
} from '@/lib/llmPricing'
import { MessageSquareText, Info, AlertTriangle } from 'lucide-vue-next'

const emit = defineEmits(['added'])

// $ = total requests × (input × input rate + (output + thinking) × output
// rate) / 1e6, with the model's long-context rate when a request's input is
// over its threshold.  All of that lives in src/lib/llmPricing.js; useCalculator
// budgets from it at the Standard rate and applies the global safety_multiplier.
// A processing option (Batch, Flex, Fast, off-peak) is shown beside the
// budget, never in it.  The compare panel prices the same workload on every
// model with the same functions, so its row for the chosen model matches the
// result.
const {
  config,
  globalSettings,
  inputs,
  result,
  breakdown,
  error,
  relatableComparison,
  calculate,
  addToSlate,
  canAddToSlate,
  resetInputs
} = useCalculator('llm-api-costs')

const justAdded = ref(false)

function setDefaults() {
  inputs.buy_through = defaultRoute(config.value).id
  inputs.model = null
  inputs.use_case = null
  inputs.input_tokens = 1000
  inputs.output_tokens = 500
  inputs.repeat_percent = 0
  inputs.cache_run = 10
  inputs.thinking_level = defaultThinkingLevel(config.value?.thinking_levels)
  inputs.thinking_tokens = 1000
  inputs.workload_mode = 'rate'
  inputs.requests_per_day = 10
  inputs.time_period = 'Monthly'
  inputs.custom_days = 365
  inputs.total_requests = 10000
  inputs.processing_tier = 'standard'
}
setDefaults()

// The config can arrive after setup; pick up the default thinking level then.
watch(() => config.value?.thinking_levels, (levels) => {
  if (levels && !levels.some(l => l.id === inputs.thinking_level)) {
    inputs.thinking_level = defaultThinkingLevel(levels)
  }
}, { immediate: true })

// ------------------------------------------------------------- where to buy

// The models, prices and options as sold through the chosen route.  Everything
// below reads this, not the config's own list.
const routes = computed(() => config.value?.buy_through || [])
const sold = computed(() => configForRoute(config.value, inputs.buy_through))
// The config can arrive after setup, like the thinking levels above.
watch(routes, (list) => {
  if (list.length && !list.some(r => r.id === inputs.buy_through)) inputs.buy_through = defaultRoute(config.value).id
}, { immediate: true })
// A model this route doesn't sell comes off, and we say so.
const notSold = ref(null)
watch(sold, ({ route, models }) => {
  if (inputs.model && !models.some(m => m.label === inputs.model)) {
    notSold.value = { model: inputs.model, route: route.id }
    inputs.model = null
  }
})
watch(() => [inputs.model, inputs.buy_through], ([model, route]) => {
  if (model || (notSold.value && notSold.value.route !== route)) notSold.value = null
})

// ------------------------------------------------------------------ model

const selectedModel = computed(() => {
  if (!inputs.model) return null
  return sold.value.models.find(m => m.label === inputs.model)
})

const modelsByProvider = computed(() => {
  return sold.value.models.reduce((acc, model) => {
    if (!acc[model.provider]) acc[model.provider] = []
    acc[model.provider].push(model)
    return acc
  }, {})
})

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

const overContextWindow = computed(() => {
  const cw = selectedModel.value?.context_window
  return !!cw && (inputs.input_tokens || 0) > cw
})

// ------------------------------------------------------------- processing

// Processing options this model's provider actually sells (Standard first)
const processingOptions = computed(() =>
  tiersForModel(selectedModel.value, sold.value.processing_tiers)
)
const selectedOption = computed(() =>
  processingOptions.value.find(t => t.id === inputs.processing_tier) || processingOptions.value[0]
)
// Back to Standard when a new model doesn't offer the chosen option
watch(processingOptions, (opts) => {
  if (!opts.some(t => t.id === inputs.processing_tier)) inputs.processing_tier = 'standard'
})

// ------------------------------------------------------------- workload

const load = computed(() => llmLoad(inputs, config.value || {}))
// What caching does for the chosen model, in a sentence.
const cacheNote = computed(() => {
  const model = selectedModel.value
  if (!model || !load.value.repeatTokens) return null
  const { cacheSaving, cacheReason, input } = llmCost(model, load.value)
  switch (cacheReason) {
    case 'unsourced': return `We don't have a caching price we can source for ${model.label}, so the estimate charges full price for all of it.`
    case 'short': return `Too short to cache: ${model.label} needs at least ${model.cache.min_tokens.toLocaleString()} repeated tokens, and this is ${load.value.repeatTokens.toLocaleString()}.  The estimate charges full price.`
    case 'single': return 'Nothing is sent twice in a row, so caching saves nothing.  The estimate charges full price.'
    default: return `Caching takes ${Math.round(100 * cacheSaving / (cacheSaving + input))}% off the input cost here, and the estimate counts it.${model.cache.opt_in ? `  ${model.provider} only caches when your code asks it to.` : ''}`
  }
})
const safety = computed(() => globalSettings.value?.safety_multiplier || 1)

// What the workload would cost with the chosen option, vs the Standard budget
// (both before the safety buffer, as the option is a comparison, not a budget)
const optionComparison = computed(() => {
  const model = selectedModel.value
  const opt = selectedOption.value
  if (!model || !opt || opt.id === 'standard') return null
  const standard = llmCost(model, load.value)
  const alt = llmCost(model, load.value, opt)
  return { standard: standard.total, alt: alt.total, rates: alt.rates }
})

const selectedUseCase = computed(() => {
  if (!inputs.use_case || !config.value?.use_cases) return null
  return config.value.use_cases.find(u => u.label === inputs.use_case)
})

const isCustomPeriod = computed(() => {
  const period = config.value?.time_periods?.find(p => p.label === inputs.time_period)
  return period?.multiplier === 0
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

// ------------------------------------------------------------- compare

// Every selectable model, same workload, cheapest first.  Figures include the
// safety buffer so the chosen model's row matches the estimate.
const comparison = computed(() => {
  if (!(load.value.requests > 0)) return []
  return compareModels(sold.value.models, sold.value.processing_tiers, load.value)
    .map(row => ({
      ...row,
      standard: row.standard * safety.value,
      cheapestWait: row.cheapestWait && { ...row.cheapestWait, total: row.cheapestWait.total * safety.value }
    }))
})

function chooseModel(label) {
  inputs.model = label
  justAdded.value = false
}

// ------------------------------------------------------------- handlers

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
  setDefaults()
  justAdded.value = false
}

function handleAddToSlate() {
  if (addToSlate()) {
    justAdded.value = true
    emit('added')
  }
}

// Presets from use cases (minus the zero-token "Custom" entry)
const presets = computed(() => {
  return config.value?.use_cases?.filter(u => u.avg_input_tokens > 0).map(u => ({
    label: u.label,
    description: u.description
  })) || []
})

// ------------------------------------------------------------- formatting

function formatRate(n) {
  return Number(n).toFixed(2).replace(/\.00$/, '')
}

function money(n) {
  if (n < 1) return `$${n.toFixed(2)}`
  return `$${Math.round(n).toLocaleString()}`
}

// "2026-12-04" → "4 December 2026"
function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

const inputClass = 'w-full px-3 py-2 border border-border-strong rounded-lg focus:ring-2 focus:ring-primary focus:border-primary'
const labelClass = 'block text-sm font-medium text-text-secondary mb-1'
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

        <!-- Where the school buys it: sets the models, prices and options -->
        <div v-if="routes.length > 1">
          <label for="llm-buy-through" :class="labelClass">Where you'd buy it</label>
          <select id="llm-buy-through" v-model="inputs.buy_through" aria-describedby="llm-buy-through-note" :class="inputClass">
            <option v-for="r in routes" :key="r.id" :value="r.id">{{ r.label }}</option>
          </select>
          <p id="llm-buy-through-note" class="mt-1 text-xs text-text-muted">{{ sold.route.note }}</p>
          <p v-if="notSold" class="mt-1 text-xs text-amber-700 dark:text-amber-300" role="status">
            {{ notSold.model }} isn't sold this way.  Pick another model.
          </p>
        </div>

        <!-- Model -->
        <div>
          <label for="llm-model" :class="labelClass">LLM Model</label>
          <select id="llm-model" v-model="inputs.model" :class="inputClass">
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
          <p class="mt-1 text-xs text-text-muted">Not sure?  Fill in the workload below and compare every model on it.</p>

          <div v-if="selectedModel" class="mt-2 p-2 bg-surface-alt rounded-lg text-xs">
            <p class="text-text-secondary">{{ selectedModel.description }}</p>
            <div class="flex flex-wrap gap-x-4 mt-1 text-text-muted">
              <span>Input: ${{ formatRate(selectedModel.input_per_million) }}/M tokens</span>
              <span>Output: ${{ formatRate(selectedModel.output_per_million) }}/M tokens</span>
            </div>
            <p v-if="selectedModel.long_context" class="mt-1 text-text-muted">
              Over {{ selectedModel.long_context.over.toLocaleString() }} input tokens, the whole request bills at
              ${{ formatRate(selectedModel.long_context.input) }} / ${{ formatRate(selectedModel.long_context.output) }}.
              The estimate applies this.
            </p>
            <p v-if="selectedModel.route_note" class="mt-1 text-text-secondary">{{ selectedModel.route_note }}</p>
            <p v-if="sold.route.checked || selectedModel.checked" class="mt-1 text-text-muted">
              Price checked {{ formatDate(sold.route.checked || selectedModel.checked) }}.
            </p>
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
          <label for="llm-processing" :class="labelClass">Processing</label>
          <select id="llm-processing" v-model="inputs.processing_tier" :class="inputClass">
            <option v-for="opt in processingOptions" :key="opt.id" :value="opt.id">
              {{ opt.label }}{{ opt.id === 'standard' ? ' (budget figure)' : '' }}
            </option>
          </select>
          <p v-if="selectedOption?.note" class="mt-1 text-xs text-text-muted">
            {{ selectedOption.note }}
          </p>
          <p v-if="optionComparison" class="mt-1 text-xs text-text-secondary">
            With {{ selectedOption.label }}: ${{ formatRate(optionComparison.rates.input) }} / ${{ formatRate(optionComparison.rates.output) }} per M tokens,
            about ${{ optionComparison.alt.toFixed(2) }} for this workload vs ${{ optionComparison.standard.toFixed(2) }} at Standard
            (before the safety buffer).  The estimate stays at Standard.
          </p>
          <p v-if="processingOptions.some(o => o.waits)" class="mt-1 text-xs text-text-muted">
            The options that make you wait suit work where nobody's waiting on the answer.
          </p>
          <div class="mt-1">
            <ExplainerJit explainer-id="paying-less-to-wait" anchor="llm-model-price" />
          </div>
        </div>

        <!-- Use case -->
        <div>
          <label for="llm-use-case" :class="labelClass">Use Case</label>
          <select id="llm-use-case" v-model="inputs.use_case" :class="inputClass">
            <option :value="null" disabled>Select a use case...</option>
            <option v-for="uc in config?.use_cases || []" :key="uc.label" :value="uc.label">
              {{ uc.label }}
            </option>
          </select>
          <p v-if="selectedUseCase" class="mt-1 text-xs text-text-muted">
            {{ selectedUseCase.description }}
          </p>
        </div>

        <!-- Tokens per request -->
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label for="llm-input-tokens" :class="labelClass">Input Tokens (per request)</label>
            <input id="llm-input-tokens" v-model.number="inputs.input_tokens" type="number" min="1" :class="inputClass" />
          </div>
          <div>
            <label for="llm-output-tokens" :class="labelClass">Output Tokens (per request)</label>
            <input id="llm-output-tokens" v-model.number="inputs.output_tokens" type="number" min="1" :class="inputClass" />
          </div>
        </div>
        <p v-if="overContextWindow" class="-mt-2 text-xs text-amber-700 dark:text-amber-300">
          That's more input than {{ selectedModel.label }} accepts in one request
          ({{ selectedModel.context_window.toLocaleString() }} tokens).  Split the input, or pick a model with a larger window.
        </p>

        <!-- Prompt caching -->
        <div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label for="llm-repeat" :class="labelClass">Input that repeats (%)</label>
              <input id="llm-repeat" v-model.number="inputs.repeat_percent" type="number" min="0" max="100" step="5" aria-describedby="llm-repeat-help" :class="inputClass" />
            </div>
            <div v-if="load.repeatTokens">
              <label for="llm-cache-run" :class="labelClass">Requests in a row that share it</label>
              <input id="llm-cache-run" v-model.number="inputs.cache_run" type="number" min="1" aria-describedby="llm-repeat-help" :class="inputClass" />
            </div>
          </div>
          <p id="llm-repeat-help" class="mt-1 text-xs text-text-muted">
            Do you send the same instructions, examples or document each time?  Providers charge far less for text they've just seen, as long as it comes first in the prompt.
            <template v-if="load.repeatTokens">Some forget it after five quiet minutes, so only count requests sent close together.</template>
          </p>
          <p v-if="cacheNote" class="mt-1 text-xs text-text-secondary" aria-live="polite">{{ cacheNote }}</p>
        </div>

        <!-- Thinking tokens -->
        <div v-if="config?.thinking_levels?.length">
          <label for="llm-thinking" :class="labelClass">Hidden reasoning ("thinking")</label>
          <select id="llm-thinking" v-model="inputs.thinking_level" :class="inputClass">
            <option v-for="lvl in config.thinking_levels" :key="lvl.id" :value="lvl.id">{{ lvl.label }}</option>
          </select>
          <div v-if="inputs.thinking_level === 'custom'" class="mt-2">
            <label for="llm-thinking-tokens" :class="labelClass">Thinking tokens (per request)</label>
            <input id="llm-thinking-tokens" v-model.number="inputs.thinking_tokens" type="number" min="0" :class="inputClass" />
          </div>
          <p class="mt-1 text-xs text-text-muted">
            Reasoning models think before they answer, and you pay for that thinking at the output rate even though you never see it.
            <template v-if="load.thinkingTokens">This estimate adds {{ load.thinkingTokens.toLocaleString() }} thinking tokens per request.</template>
            The multiples are planning guesses: no provider publishes one.  A short pilot run gives you the real number.
          </p>
        </div>

        <!-- Workload -->
        <fieldset>
          <legend :class="labelClass">Workload</legend>
          <div class="flex flex-wrap gap-x-6 gap-y-1 text-sm text-text-secondary">
            <label class="inline-flex items-center gap-2">
              <input v-model="inputs.workload_mode" type="radio" value="rate" />
              Ongoing: requests per day
            </label>
            <label class="inline-flex items-center gap-2">
              <input v-model="inputs.workload_mode" type="radio" value="job" />
              A fixed job: a set number of requests
            </label>
          </div>
        </fieldset>

        <div v-if="inputs.workload_mode === 'job'">
          <label for="llm-total-requests" :class="labelClass">Total requests</label>
          <input id="llm-total-requests" v-model.number="inputs.total_requests" type="number" min="1" :class="inputClass" />
          <p class="mt-1 text-xs text-text-muted">
            One request per item is typical: 50,000 abstracts to classify is 50,000 requests.  Add any re-runs you expect.
          </p>
        </div>

        <template v-else>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label for="llm-requests-day" :class="labelClass">Requests per Day</label>
              <input id="llm-requests-day" v-model.number="inputs.requests_per_day" type="number" min="1" :class="inputClass" />
            </div>
            <div>
              <label for="llm-period" :class="labelClass">Time Period</label>
              <select id="llm-period" v-model="inputs.time_period" :class="inputClass">
                <option v-for="tp in config?.time_periods || []" :key="tp.label" :value="tp.label">
                  {{ tp.label }}
                </option>
              </select>
            </div>
          </div>
          <div v-if="isCustomPeriod">
            <label for="llm-days" :class="labelClass">Grant Period (days)</label>
            <input
              id="llm-days"
              v-model.number="inputs.custom_days"
              type="number"
              min="1"
              placeholder="e.g., 365 for 1 year, 1095 for 3 years"
              :class="inputClass"
            />
            <p class="mt-1 text-xs text-text-muted">
              Common: 365 (1 year), 730 (2 years), 1095 (3 years), 1825 (5 years)
            </p>
          </div>
        </template>

        <!-- Compare: the same workload on every model -->
        <details v-if="comparison.length" open class="rounded-lg border border-border">
          <summary class="cursor-pointer px-3 py-2 text-sm font-medium text-text-secondary">
            Compare this workload across models
          </summary>
          <div class="px-3 pb-3">
            <p class="text-xs text-text-muted mb-2">
              {{ load.requests.toLocaleString() }} requests, cheapest first.  Standard is what you'd budget
              <template v-if="safety !== 1">(with the {{ safety }}× safety buffer, like the estimate)</template>.
              "If it can wait" is the cheapest option that makes you wait, for comparison only.
              Choose a row to use that model.
            </p>
            <div class="overflow-x-auto">
              <table class="w-full text-xs">
                <thead>
                  <tr class="text-left text-text-muted">
                    <th scope="col" class="py-1 pr-2 font-medium">Model</th>
                    <th scope="col" class="py-1 pr-2 font-medium text-right">Standard</th>
                    <th scope="col" class="py-1 font-medium text-right">If it can wait</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in comparison"
                    :key="row.model.label"
                    class="border-t border-border"
                    :class="row.model.label === inputs.model ? 'bg-primary/10 font-medium' : ''"
                  >
                    <td class="py-1 pr-2">
                      <button
                        type="button"
                        class="text-left text-primary hover:underline"
                        :aria-pressed="row.model.label === inputs.model"
                        @click="chooseModel(row.model.label)"
                      >
                        {{ row.model.label }}
                      </button>
                      <span class="text-text-muted"> · {{ row.model.provider }}</span>
                    </td>
                    <td class="py-1 pr-2 text-right tabular-nums">{{ money(row.standard) }}</td>
                    <td class="py-1 text-right tabular-nums text-text-muted">
                      <template v-if="row.cheapestWait">{{ money(row.cheapestWait.total) }} <span class="whitespace-nowrap">({{ row.cheapestWait.tier.label }})</span></template>
                      <template v-else>—</template>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </details>

        <!-- Tips: the first three up front, the rest folded -->
        <div v-if="config?.tips?.length" class="bg-surface-alt rounded-lg p-3 text-sm">
          <div class="flex items-start gap-2">
            <Info class="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            <div>
              <p class="font-medium text-primary mb-1">Estimation Tips</p>
              <ul class="text-primary text-xs space-y-0.5">
                <li v-for="tip in config.tips.slice(0, 3)" :key="tip">{{ tip }}</li>
              </ul>
              <details v-if="config.tips.length > 3" class="mt-1">
                <summary class="cursor-pointer text-xs text-primary">More tips</summary>
                <ul class="text-primary text-xs space-y-0.5 mt-1">
                  <li v-for="tip in config.tips.slice(3)" :key="tip">{{ tip }}</li>
                </ul>
              </details>
            </div>
          </div>
        </div>

        <!-- Pricing date, from calculators.yaml prices_checked -->
        <div class="bg-yellow-50 dark:bg-yellow-900/20 rounded-lg p-3 text-sm">
          <div class="flex items-start gap-2">
            <AlertTriangle class="w-4 h-4 text-yellow-600 dark:text-yellow-400 flex-shrink-0 mt-0.5" />
            <p class="text-yellow-700 dark:text-yellow-300 text-xs">
              <strong>Note:</strong> API pricing changes often.  Verify current prices with the provider before
              finalizing a grant budget.<template v-if="sold.route.checked">  These prices were checked on
              {{ formatDate(sold.route.checked) }}.</template><template v-else-if="config?.prices_checked">  Prices were checked on
              {{ formatDate(config.prices_checked) }} against each provider's own pricing page.</template>
            </p>
          </div>
        </div>
      </div>
    </template>
  </BaseCalculator>
</template>
