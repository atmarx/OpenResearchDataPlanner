<script setup>
// A menu's lead card: the one clear next step.  `live: plan` shows where your
// plan is and continues it; `live: guides` shows how far through the core AI
// guides you are and opens the next one.  Both carry the same segmented strip,
// so "where am I" reads the same in either menu.
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, RotateCcw } from 'lucide-vue-next'
import { navIcon } from './icons'
import { leadView } from '@/lib/navigation'

const props = defineProps({
  item: { type: Object, required: true },
  plan: { type: Object, default: null },
  guides: { type: Object, default: null }
})
const emit = defineEmits(['navigate', 'reset-plan'])
const router = useRouter()

const icon = computed(() => navIcon(props.item.icon))

// One shape for both kinds: heading, detail line, strip, button (lib/navigation.js).
const view = computed(() => leadView(props.item, { plan: props.plan, guides: props.guides }))

function go() {
  emit('navigate')
  router.push(view.value.to)
}
</script>

<template>
  <div v-if="view" class="lead-card relative flex flex-col self-start rounded-xl border border-border bg-surface-alt p-4">
    <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
      <component :is="icon" v-if="icon" class="w-3.5 h-3.5 text-primary" aria-hidden="true" />
      {{ view.eyebrow }}
      <span v-if="item.countLabel" class="normal-case tracking-normal font-normal tabular-nums">· {{ item.countLabel }}</span>
    </div>

    <p class="mt-2 text-base font-semibold leading-snug text-text">{{ view.heading }}</p>
    <p v-if="view.detail" class="mt-1 text-sm leading-snug text-text-secondary">{{ view.detail }}</p>

    <!-- Segmented strip: one segment per step / core guide. Decorative — the
         heading already says the same thing in words. -->
    <div
      v-if="view.segments"
      class="mt-3 flex gap-1"
      aria-hidden="true"
    >
      <span
        v-for="n in view.segments.total"
        :key="n"
        class="h-1.5 flex-1 rounded-full transition-colors"
        :class="n <= view.segments.done
          ? 'bg-primary'
          : n === view.segments.current ? 'bg-primary/40' : 'bg-border-strong/60'"
      />
    </div>

    <button
      type="button"
      class="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary shadow-sm transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      @click="go"
    >
      {{ view.cta }}
      <ArrowRight class="w-4 h-4" aria-hidden="true" />
    </button>

    <button
      v-if="item.live === 'plan' && plan?.canReset"
      type="button"
      class="mt-2 inline-flex items-center justify-center gap-1.5 self-center text-xs text-text-muted underline-offset-2 hover:text-text hover:underline"
      @click="$emit('reset-plan')"
    >
      <RotateCcw class="w-3 h-3" aria-hidden="true" />
      Start over
    </button>
  </div>
</template>
