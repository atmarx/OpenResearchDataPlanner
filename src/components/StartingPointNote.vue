<script setup>
/**
 * "A starting point for the conversation, not a finished plan" — shown
 * wherever the planner hands a researcher an output.  Wording is config
 * (meta.starting_point); see src/lib/startingPoint.js.
 *   variant="line"   one quiet sentence
 *   variant="panel"  heading, the fuller text, and who to talk to
 */
import { computed } from 'vue'
import { useConfigStore } from '@/stores/configStore'
import { startingPoint } from '@/lib/startingPoint'
import { MessagesSquare, ExternalLink } from 'lucide-vue-next'

defineProps({
  variant: { type: String, default: 'line' } // 'line' | 'panel'
})

const configStore = useConfigStore()
const sp = computed(() => startingPoint(configStore.config))
const isExternal = href => /^https?:/.test(href)
</script>

<template>
  <section
    v-if="variant === 'panel'"
    class="rounded-lg border border-primary/30 bg-primary/5 p-4 sm:p-5"
    aria-labelledby="starting-point-heading"
  >
    <div class="flex items-start gap-3">
      <MessagesSquare class="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <h3 id="starting-point-heading" class="font-semibold text-text">{{ sp.heading }}</h3>
        <p class="mt-1 text-sm leading-relaxed text-text-secondary">{{ sp.long }}</p>
        <div v-if="sp.action || sp.contact" class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <a
            v-if="sp.action"
            :href="sp.action.href"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-on-primary hover:opacity-90"
          >
            {{ sp.action.label }}
            <ExternalLink class="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            v-if="sp.contact"
            :href="sp.contact.href"
            :target="isExternal(sp.contact.href) ? '_blank' : undefined"
            :rel="isExternal(sp.contact.href) ? 'noopener noreferrer' : undefined"
            class="text-sm font-medium text-primary hover:underline"
          >
            Contact {{ sp.contact.label }}
          </a>
        </div>
      </div>
    </div>
  </section>
  <p v-else class="flex items-start gap-1.5 text-xs text-text-muted">
    <MessagesSquare class="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
    <span>{{ sp.short }}</span>
  </p>
</template>
