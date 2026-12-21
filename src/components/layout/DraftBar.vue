<script setup>
// The draft notice (meta.draft_notice): a bar that stays at the top of every
// page while a site is still under review, so a visitor, or a screenshot,
// can't take it for the finished thing.  It can't be dismissed.  Reviewers get
// a button that turns on suggest-edits mode with the picker already armed; once
// that's on, its own bar sits below this one and carries the controls.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { PencilLine } from 'lucide-vue-next'
import { useConfigStore } from '@/stores/configStore'
import { useEditsStore } from '@/stores/editsStore'
import { useSiteBar } from '@/composables/useSiteBars'
import { draftNotice } from '@/lib/draftNotice'

const configStore = useConfigStore()
const edits = useEditsStore()
const notice = computed(() => draftNotice(configStore.config))

const bar = ref(null)
const { top, attach, detach } = useSiteBar('draft')
watch(() => !!notice.value, async (on) => {
  if (on) { await nextTick(); attach(bar.value) } else detach()
}, { immediate: true })
onUnmounted(detach)

// One press and the next click picks text: the reviewer shouldn't have to find
// a second "Suggest a change" in the bar that appears.
function suggest() {
  edits.setEnabled(true)
  edits.picking = true
}
</script>

<template>
  <div
    v-if="notice"
    ref="bar"
    data-edit-ui
    class="draft-bar sticky z-[60] print:static"
    :style="{ top: `${top}px` }"
    role="region"
    aria-label="Draft notice"
  >
    <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 py-1.5 text-center text-xs sm:text-sm">
      <p class="min-w-0">
        <strong class="font-bold tracking-wide">{{ notice.text }}</strong>
        <!-- Room is short on a phone: the notice stays, the extra sentence waits for a wider screen. -->
        <span v-if="notice.detail" class="ml-2 hidden font-normal opacity-90 sm:inline">{{ notice.detail }}</span>
      </p>
      <button
        v-if="notice.suggest && !edits.enabled"
        type="button"
        class="draft-bar__action inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-xs font-semibold sm:text-sm print:hidden"
        aria-label="Suggest a change"
        @click="suggest"
      >
        <PencilLine class="h-3.5 w-3.5" aria-hidden="true" />
        Suggest<span class="hidden sm:inline"> a change</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Fixed colours on purpose: the bar has to read the same on every skin and in
   light and dark, and must not be mistaken for the amber suggest-edits bar. */
.draft-bar {
  background: #9f1239;
  color: #fff;
  border-bottom: 1px solid #4c0519;
}
.draft-bar__action {
  background: #fff;
  color: #881337;
}
.draft-bar__action:hover {
  background: #ffe4e6;
}
.draft-bar__action:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}
</style>
