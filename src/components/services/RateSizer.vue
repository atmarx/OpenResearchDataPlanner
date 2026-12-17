<script setup>
// Budget a pass-through cloud service from an hourly rate: machine type,
// dollars per hour, hours a month, how many.  For a family's reference sizes
// the type and rate start from the catalog; for the "your own size" member
// the researcher brings both back from the provider's price list.
// The figure only lands in the plan when they press the button, so a number
// they typed by hand is never overwritten behind their back.
import { computed, reactive, watch } from 'vue'
import { Calculator, ExternalLink, Check } from 'lucide-vue-next'
import ExplainerJit from '@/components/explainers/ExplainerJit.vue'
import { defaultSizing, normalizeSizing, sizingMonthly, sizingLabel, HOURS_PER_MONTH } from '@/lib/serviceFamilies'

const props = defineProps({
  service: { type: Object, required: true },      // the service's config
  sizing: { type: Object, default: null },        // what the plan holds now
  family: { type: Object, default: null }         // familyView(), for the price list link
})
const emit = defineEmits(['apply'])

const own = computed(() => Boolean(props.service.option?.own))
const form = reactive(defaultSizing(props.service, props.sizing))
// The plan took a different sizing from somewhere else: follow it.  When the
// plan drops its sizing (a figure typed by hand), keep what is in the form so
// it can be used again.
watch(() => props.sizing, s => { if (normalizeSizing(s)) Object.assign(form, defaultSizing(props.service, s)) })

const HOURS = [
  { label: 'Always on', value: HOURS_PER_MONTH, hint: '24 hours a day' },
  { label: 'Half the time', value: 365, hint: 'about 12 hours a day' },
  { label: 'Working hours', value: 175, hint: '8 hours a day, weekdays' }
]

const clean = computed(() => normalizeSizing(form))
const monthly = computed(() => sizingMonthly(form))
const applied = computed(() => {
  const a = normalizeSizing(props.sizing)
  const c = clean.value
  return Boolean(a && c && a.type === c.type && a.hourly_rate === c.hourly_rate
    && a.hours_per_month === c.hours_per_month && a.count === c.count)
})
// What the same machines would cost left on all month, to show what the
// chosen hours save.
const alwaysOn = computed(() => (clean.value ? sizingMonthly({ ...clean.value, hours_per_month: HOURS_PER_MONTH }) : 0))
const saved = computed(() => Math.max(0, alwaysOn.value - monthly.value))
// The family's cost advice (explainers.yaml).  The service's own
// pricing_explainer already sits in Pricing Details on the same card.
const explainerIds = computed(() => (props.family?.explainers || []).filter(e => e !== props.service.pricing_explainer))
const id = computed(() => `rate-sizer-${props.service.slug}`)
</script>

<template>
  <section class="mt-4 rounded-lg border border-border bg-surface-alt/60 p-3" :aria-labelledby="`${id}-title`">
    <h4 :id="`${id}-title`" class="flex items-center gap-1.5 text-sm font-semibold text-text">
      <Calculator class="h-4 w-4 text-text-muted" aria-hidden="true" />
      {{ own ? 'Budget the size you chose' : 'Work it out from the hourly rate' }}
    </h4>
    <p class="mt-1 text-xs text-text-muted">
      <template v-if="own">
        Look up your machine on
        <a
          v-if="family?.pricingUrl"
          :href="family.pricingUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
        >{{ family.pricingLabel }}<ExternalLink class="h-3 w-3" aria-hidden="true" /><span class="sr-only">(opens in a new tab)</span></a>
        <template v-else>the provider's price list</template>,
        then bring back its name and hourly rate.
      </template>
      <template v-else>
        {{ service.option?.label || 'This size' }} is a reference size<template v-if="service.option?.type"> (<code class="rounded bg-surface px-1 py-px">{{ service.option.type }}</code>)</template>.
        Change the rate if the price list shows a different one.
      </template>
    </p>

    <div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div v-if="own" class="sm:col-span-2 lg:col-span-1">
        <label :for="`${id}-type`" class="block text-xs font-medium text-text-secondary">Machine type</label>
        <input
          :id="`${id}-type`"
          v-model="form.type"
          type="text"
          maxlength="80"
          autocomplete="off"
          placeholder="as the price list names it"
          class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-2 py-1.5 text-sm text-text"
        />
      </div>
      <div>
        <label :for="`${id}-rate`" class="block text-xs font-medium text-text-secondary">Dollars per hour</label>
        <input
          :id="`${id}-rate`"
          v-model.number="form.hourly_rate"
          type="number"
          min="0"
          step="0.01"
          inputmode="decimal"
          class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-2 py-1.5 text-sm tabular-nums text-text"
        />
      </div>
      <div>
        <label :for="`${id}-hours`" class="block text-xs font-medium text-text-secondary">Hours a month</label>
        <input
          :id="`${id}-hours`"
          v-model.number="form.hours_per_month"
          type="number"
          min="1"
          max="744"
          step="1"
          inputmode="numeric"
          class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-2 py-1.5 text-sm tabular-nums text-text"
        />
      </div>
      <div>
        <label :for="`${id}-count`" class="block text-xs font-medium text-text-secondary">Machines</label>
        <input
          :id="`${id}-count`"
          v-model.number="form.count"
          type="number"
          min="1"
          step="1"
          inputmode="numeric"
          class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-2 py-1.5 text-sm tabular-nums text-text"
        />
      </div>
    </div>

    <div class="mt-2 flex flex-wrap gap-1.5">
      <button
        v-for="h in HOURS"
        :key="h.value"
        type="button"
        class="rounded-md px-2 py-1 text-xs transition-colors"
        :class="form.hours_per_month === h.value ? 'bg-primary text-on-primary' : 'bg-primary/10 text-primary hover:bg-primary/20'"
        :title="h.hint"
        @click="form.hours_per_month = h.value"
      >{{ h.label }} · {{ h.value }} hr</button>
    </div>
    <p class="mt-2 text-xs text-text-muted">
      You pay for the hours a machine is running, in use or not.  Switched off, the hourly charge stops.
      <template v-for="e in explainerIds" :key="e">
        <ExplainerJit :explainer-id="e" anchor="rate-sizer" />
      </template>
    </p>

    <div class="mt-3 flex flex-wrap items-center gap-3">
      <p class="text-sm text-text" aria-live="polite">
        <template v-if="clean">
          <span class="text-text-muted">{{ sizingLabel(form) }} =</span>
          <span class="font-semibold tabular-nums"> ${{ monthly.toLocaleString('en-US') }}/month</span>
          <span v-if="saved > 0" class="block text-xs text-text-muted">
            ${{ saved.toLocaleString('en-US') }} a month less than leaving {{ clean.count > 1 ? 'them' : 'it' }} on.
          </span>
        </template>
        <span v-else class="text-text-muted">Enter a rate to see the monthly figure.</span>
      </p>
      <button
        type="button"
        class="ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
        :class="applied ? 'border border-border-strong text-text-secondary' : 'bg-primary text-on-primary hover:bg-primary-dark'"
        :disabled="!clean || applied"
        @click="emit('apply', clean)"
      >
        <Check v-if="applied" class="h-4 w-4" aria-hidden="true" />
        {{ applied ? 'In your plan' : 'Use this figure' }}
      </button>
    </div>
  </section>
</template>
