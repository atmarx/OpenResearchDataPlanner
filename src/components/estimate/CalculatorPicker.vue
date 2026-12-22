<script setup>
// Help Me Estimate inside the wizard: pick a calculator that counts in this
// service's unit, and send its monthly figure to the service's estimate.
// Mounted only while open (v-if), for one service at a time.
import { computed, nextTick, onMounted, onUnmounted, provide, ref } from 'vue'
import { ArrowLeft, FileText, X } from 'lucide-vue-next'
import { calculatorComponents, calculatorIcons } from './registry'

const props = defineProps({
  service: { type: Object, required: true },      // the service's config
  calculators: { type: Array, required: true }    // calculatorsForService()
})
const emit = defineEmits(['apply', 'close'])

// useCalculator sends the result here instead of the slate.
provide('calculatorPlanTarget', {
  service: props.service.name,
  apply: (quantity) => emit('apply', quantity)
})

const usable = computed(() => props.calculators.filter(c => calculatorComponents[c.id]))
const active = ref(usable.value.length === 1 ? usable.value[0].id : null)

const closeBtn = ref(null)
let returnFocus = null

function onKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); emit('close') }
}
onMounted(() => {
  returnFocus = document.activeElement
  document.addEventListener('keydown', onKey)
  nextTick(() => closeBtn.value?.focus())
})
onUnmounted(() => {
  document.removeEventListener('keydown', onKey)
  returnFocus?.focus?.()
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      @click.self="emit('close')"
    >
      <div
        class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-surface shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calculator-picker-title"
      >
        <div class="flex items-center gap-2 border-b border-border px-4 py-3">
          <button
            v-if="active && usable.length > 1"
            type="button"
            aria-label="Back to all calculators"
            class="rounded-lg p-2 text-text-muted hover:bg-surface-alt hover:text-text"
            @click="active = null"
          >
            <ArrowLeft class="h-5 w-5" aria-hidden="true" />
          </button>
          <h2 id="calculator-picker-title" class="flex-1 font-medium text-text">
            Estimate {{ service.name }}
          </h2>
          <button
            ref="closeBtn"
            type="button"
            aria-label="Close"
            class="rounded-lg p-2 text-text-muted hover:bg-surface-alt hover:text-text"
            @click="emit('close')"
          >
            <X class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div class="overflow-y-auto p-4">
          <component :is="calculatorComponents[active]" v-if="active" />
          <template v-else>
            <p class="mb-3 text-sm text-text-secondary">What kind of work is it?</p>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                v-for="c in usable"
                :key="c.id"
                type="button"
                class="flex items-start gap-3 rounded-lg border border-border p-3 text-left hover:border-primary hover:bg-surface-alt"
                @click="active = c.id"
              >
                <component :is="calculatorIcons[c.icon] || FileText" class="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" />
                <span>
                  <span class="block font-medium text-text">{{ c.name }}</span>
                  <span class="block text-sm text-text-muted">{{ c.description }}</span>
                </span>
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>
