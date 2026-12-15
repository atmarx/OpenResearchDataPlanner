<script setup>
// One menu entry: icon tile, title, live count, and the one-line blurb that
// says what it's for.  The whole row is the link.
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { navIcon } from './icons'

const props = defineProps({
  item: { type: Object, required: true },
  // 'row' — icon tile + two lines (Plan, Browse); 'guide' — tight one-icon
  // line for the AI columns, with a done mark
  variant: { type: String, default: 'row' },
  done: { type: Boolean, default: false }
})
defineEmits(['navigate'])

const route = useRoute()
const here = computed(() => route.path === props.item.to)
const icon = computed(() => navIcon(props.item.icon))
const blurb = computed(() => props.item.blurb ?? props.item.question ?? '')
</script>

<template>
  <router-link
    :to="item.to"
    class="nav-entry group/entry flex gap-3 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :class="[
      variant === 'guide' ? 'px-2 py-1.5 -mx-2' : 'p-2.5 -mx-2.5',
      here ? 'bg-primary/10' : 'hover:bg-surface-alt'
    ]"
    :aria-current="here ? 'page' : undefined"
    @click="$emit('navigate')"
  >
    <span
      v-if="icon && variant === 'row'"
      class="flex-none grid place-items-center w-9 h-9 rounded-lg bg-primary/10 text-primary transition-transform group-hover/entry:scale-105"
      aria-hidden="true"
    >
      <component :is="icon" class="w-[18px] h-[18px]" />
    </span>
    <span v-else-if="icon" class="flex-none pt-0.5 text-text-muted group-hover/entry:text-primary transition-colors" aria-hidden="true">
      <component :is="icon" class="w-4 h-4" />
    </span>

    <span class="min-w-0 flex-1">
      <span class="flex items-baseline gap-2">
        <span
          class="font-medium text-text group-hover/entry:text-primary transition-colors"
          :class="variant === 'guide' ? 'text-sm' : ''"
        >{{ item.label ?? item.title }}</span>
        <span
          v-if="item.countLabel"
          class="text-xs tabular-nums text-text-muted"
        >{{ item.countLabel }}</span>
        <span v-if="done" class="text-xs font-medium text-primary">· done</span>
      </span>
      <span
        v-if="blurb"
        class="block text-text-muted leading-snug"
        :class="variant === 'guide' ? 'text-xs' : 'text-sm mt-0.5'"
      >{{ blurb }}</span>
    </span>
  </router-link>
</template>
