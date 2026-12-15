<script setup>
// The inside of one menu: its blurb, its lead card (the call to action), its
// entries, and — for a catalog group — the catalog's sections as columns.
// `layout="panel"` is the desktop drop-down; `layout="sheet"` is the phone
// menu, where the catalog's sections fold so the list stays short.
import { ArrowRight, ChevronDown } from 'lucide-vue-next'
import NavEntry from './NavEntry.vue'
import NavLeadCard from './NavLeadCard.vue'

defineProps({
  group: { type: Object, required: true },
  plan: { type: Object, default: null },
  guides: { type: Object, default: null },
  isGuideDone: { type: Function, default: () => false },
  layout: { type: String, default: 'panel' }
})
defineEmits(['navigate', 'reset-plan'])
</script>

<template>
  <!-- ===== Desktop panel ===== -->
  <div v-if="layout === 'panel'" class="p-5">
    <div class="mb-4 flex items-baseline justify-between gap-6">
      <p class="text-sm text-text-secondary">{{ group.blurb }}</p>
      <router-link
        v-if="group.to"
        :to="group.to"
        class="group/all inline-flex flex-none items-center gap-1 text-sm font-medium text-primary hover:underline underline-offset-2"
        @click="$emit('navigate')"
      >
        {{ group.toLabel }}
        <ArrowRight class="w-3.5 h-3.5 transition-transform group-hover/all:translate-x-0.5" aria-hidden="true" />
      </router-link>
    </div>

    <div class="flex gap-6">
      <NavLeadCard
        v-if="group.lead"
        class="w-64 flex-none"
        :item="group.lead"
        :plan="plan"
        :guides="guides"
        @navigate="$emit('navigate')"
        @reset-plan="$emit('reset-plan')"
      />

      <ul v-if="group.items.length" class="w-80 flex-none space-y-1" role="list">
        <li v-for="item in group.items" :key="item.to">
          <NavEntry :item="item" @navigate="$emit('navigate')" />
        </li>
      </ul>

      <div
        v-if="group.sections.length"
        class="grid flex-1 min-w-0 grid-cols-2 gap-x-6 gap-y-5 xl:grid-cols-4"
      >
        <section v-for="section in group.sections" :key="section.id" :aria-labelledby="`nav-sec-${section.id}`">
          <h3 :id="`nav-sec-${section.id}`" class="flex items-baseline gap-2">
            <router-link
              v-if="section.home"
              :to="section.home"
              class="text-xs font-semibold uppercase tracking-wider text-text hover:text-primary"
              @click="$emit('navigate')"
            >{{ section.title }}</router-link>
            <span v-else class="text-xs font-semibold uppercase tracking-wider text-text">{{ section.title }}</span>
            <span class="text-xs tabular-nums text-text-muted">{{ section.guides.length }}</span>
          </h3>
          <p v-if="section.description" class="mt-0.5 mb-2 text-xs leading-snug text-text-muted">{{ section.description }}</p>
          <ul class="space-y-0.5" role="list">
            <li v-for="guide in section.guides" :key="guide.to">
              <NavEntry
                :item="guide"
                variant="guide"
                :done="isGuideDone(guide.storeKey)"
                @navigate="$emit('navigate')"
              />
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>

  <!-- ===== Phone sheet ===== -->
  <div v-else class="space-y-3">
    <p class="text-sm text-text-secondary">{{ group.blurb }}</p>

    <NavLeadCard
      v-if="group.lead"
      :item="group.lead"
      :plan="plan"
      :guides="guides"
      @navigate="$emit('navigate')"
      @reset-plan="$emit('reset-plan')"
    />

    <ul v-if="group.items.length" class="space-y-1" role="list">
      <li v-for="item in group.items" :key="item.to">
        <NavEntry :item="item" @navigate="$emit('navigate')" />
      </li>
    </ul>

    <div v-if="group.sections.length" class="divide-y divide-border rounded-xl border border-border">
      <details
        v-for="section in group.sections"
        :key="section.id"
        class="group/sec"
      >
        <summary class="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-3 [&::-webkit-details-marker]:hidden">
          <span>
            <span class="font-medium text-text">{{ section.title }}</span>
            <span class="ml-2 text-xs tabular-nums text-text-muted">{{ section.guides.length }}</span>
            <span v-if="section.description" class="block text-xs text-text-muted">{{ section.description }}</span>
          </span>
          <ChevronDown class="w-4 h-4 flex-none text-text-muted transition-transform group-open/sec:rotate-180" aria-hidden="true" />
        </summary>
        <ul class="space-y-0.5 px-3 pb-3" role="list">
          <li v-for="guide in section.guides" :key="guide.to">
            <NavEntry
              :item="guide"
              variant="guide"
              :done="isGuideDone(guide.storeKey)"
              @navigate="$emit('navigate')"
            />
          </li>
          <li v-if="section.home" class="pt-1">
            <router-link
              :to="section.home"
              class="text-sm font-medium text-primary hover:underline"
              @click="$emit('navigate')"
            >{{ section.title }} overview</router-link>
          </li>
        </ul>
      </details>
    </div>

    <router-link
      v-if="group.to"
      :to="group.to"
      class="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
      @click="$emit('navigate')"
    >
      {{ group.toLabel }}
      <ArrowRight class="w-3.5 h-3.5" aria-hidden="true" />
    </router-link>
  </div>
</template>
