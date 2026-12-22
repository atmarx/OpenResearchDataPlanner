<script setup>
// "Save & Continue Later" in Get Help.  The plan is already saved in this
// browser; this names it and hands over the file that moves it anywhere else.
import { ref } from 'vue'
import { Check, Download } from 'lucide-vue-next'
import { useDraftsStore } from '@/stores/draftsStore'
import { UNTITLED } from '@/lib/planFile'

const drafts = useDraftsStore()
const name = ref(drafts.activeName === UNTITLED ? '' : drafts.activeName)
</script>

<template>
  <div class="rounded-lg border border-border bg-surface-alt p-4 text-sm text-text-secondary">
    <p v-if="!drafts.hasContent">There's nothing to save yet. Once you start a plan, it saves in this browser as you go.</p>
    <template v-else>
      <p v-if="drafts.saveFailed" role="alert" class="text-red-700 dark:text-red-300">
        This browser wouldn't store your plan. Download it to keep a copy.
      </p>
      <p v-else class="flex items-start gap-2">
        <Check class="mt-0.5 h-4 w-4 flex-shrink-0 text-green-600 dark:text-green-400" aria-hidden="true" />
        Your plan is saved in this browser. Come back any time and pick it up under "Your plans" on the home page.
      </p>
      <label class="mt-3 block font-medium text-text">
        Plan name
        <input
          v-model="name"
          type="text"
          maxlength="120"
          placeholder="e.g. NIH R01, genomics core"
          class="mt-1 block w-full rounded-md border border-border-strong bg-surface px-3 py-2 font-normal text-text"
          @change="drafts.rename(drafts.activeId, name)"
        />
      </label>
      <p class="mt-3">To continue on another computer, or share it with a colleague, take the file with you.</p>
      <button
        type="button"
        class="mt-2 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 font-medium text-on-primary hover:bg-primary-dark"
        @click="drafts.download()"
      >
        <Download class="h-4 w-4" aria-hidden="true" />
        Download plan file
      </button>
    </template>
  </div>
</template>
