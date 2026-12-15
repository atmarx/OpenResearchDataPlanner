<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import { TOOL_CATEGORIES, getToolStatus as getToolStatusFor } from '@/lib/flows/toolPicker'
import {
  Wrench,
  Cloud,
  Building,
  Server,
  Laptop,
  CheckCircle,
  XCircle,
  AlertTriangle
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'tool-picker'

// Get context from previous applets. Sensitivity comes from DataCheck's stored
// output (skipped Data Check = 'internal'); flags are the union of every
// completed applet's flags — 'export-control'/'fre' from DataCheck,
// 'cloud-prohibited'/'irb-prohibits-ai' from IrbWorkflow — and drive the
// special-case banners at the bottom of the template.
const dataSensitivity = computed(() => aiStore.dataSensitivity || 'internal')
const allFlags = computed(() => aiStore.allFlags)

// Tool categories: src/lib/flows/toolPicker.js
const categoryIcons = {
  consumer: Cloud,
  enterprise: Building,
  institutional: Server,
  local: Laptop
}

const toolCategories = TOOL_CATEGORIES.map(cat => ({ ...cat, icon: categoryIcons[cat.id] }))

// Determine which tools are available for current sensitivity
const availableTools = computed(() => {
  return toolCategories.map(cat => ({
    ...cat,
    status: getToolStatus(cat)
  }))
})

function getToolStatus(category) {
  return getToolStatusFor(category, dataSensitivity.value)
}

function getStatusClasses(status) {
  if (status === 'available') {
    return 'bg-green-50 border-green-200 dark:bg-green-900/30 dark:border-green-700'
  }
  if (status === 'prohibited') {
    return 'bg-red-50 border-red-200 opacity-60 dark:bg-red-900/30 dark:border-red-700'
  }
  return 'bg-yellow-50 border-yellow-200 dark:bg-yellow-900/30 dark:border-yellow-700'
}

function getStatusIcon(status) {
  if (status === 'available') return CheckCircle
  if (status === 'prohibited') return XCircle
  return AlertTriangle
}

// Mark complete when user views
const isComplete = ref(false)

function markComplete() {
  isComplete.value = true
  aiStore.completeApplet(APPLET_ID, {
    sensitivity: dataSensitivity.value,
    availableCategories: availableTools.value
      .filter(t => t.status === 'available')
      .map(t => t.id)
  })
}

// Auto-complete on mount (informational applet — viewing it is the task). The
// timer isn't cleared on unmount, so even a sub-second click-through still
// marks it complete; the delay only postpones the check mark.
import { onMounted } from 'vue'
onMounted(() => {
  setTimeout(markComplete, 1000)
})

function getNextApplet() {
  return 'task-fit'
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="Tool Picker"
    core-question="Which AI tools can you use for this data sensitivity level?"
    :icon="Wrench"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <!-- Context from previous applets -->
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <div class="flex items-center justify-between">
        <div>
          <p class="text-sm text-text-muted">
            Based on your Data Check:
          </p>
          <p class="font-semibold capitalize text-text">
            {{ dataSensitivity }} sensitivity
          </p>
        </div>
        <div v-if="allFlags.length > 0" class="flex flex-wrap gap-1">
          <span
            v-for="flag in allFlags.slice(0, 3)"
            :key="flag"
            class="px-2 py-0.5 text-xs rounded-full bg-surface-alt text-text-secondary"
          >
            {{ flag.replace(/-/g, ' ') }}
          </span>
        </div>
      </div>
    </div>

    <!-- Tool Categories -->
    <div class="space-y-4">
      <div
        v-for="tool in availableTools"
        :key="tool.id"
        class="p-4 rounded-lg border-2 transition-all"
        :class="getStatusClasses(tool.status)"
      >
        <div class="flex items-start gap-4">
          <!-- Icon -->
          <div class="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 bg-surface">
            <component :is="tool.icon" class="w-6 h-6 text-text-secondary" />
          </div>

          <div class="flex-1">
            <!-- Header -->
            <div class="flex items-center gap-2 mb-1">
              <h3 class="font-semibold text-text">
                {{ tool.name }}
              </h3>
              <component
                :is="getStatusIcon(tool.status)"
                class="w-5 h-5"
                :class="{
                  'text-green-500': tool.status === 'available',
                  'text-red-500': tool.status === 'prohibited',
                  'text-yellow-500': tool.status === 'caution'
                }"
              />
            </div>

            <!-- Examples -->
            <p class="text-sm mb-2 text-text-muted">
              {{ tool.examples }}
            </p>

            <!-- Description -->
            <p class="text-sm mb-2 text-text-secondary">
              {{ tool.description }}
            </p>

            <!-- Status message -->
            <div
              v-if="tool.status === 'prohibited'"
              class="text-sm font-medium text-red-600 dark:text-red-400"
            >
              ❌ Not available for {{ dataSensitivity }} sensitivity data
            </div>
            <div
              v-else-if="tool.status === 'caution'"
              class="text-sm font-medium text-yellow-600 dark:text-yellow-400"
            >
              ⚠️ {{ tool.warning }}
            </div>
            <div
              v-else
              class="text-sm font-medium text-green-600 dark:text-green-400"
            >
              ✓ Available for your data type
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Special cases -->
    <div
      v-if="allFlags.includes('export-control')"
      class="mt-6 p-4 rounded-lg border bg-red-50 border-red-200 dark:bg-red-900/20 dark:border-red-800"
    >
      <p class="font-medium text-red-800 dark:text-red-300">
        🔒 Export Controlled Data
      </p>
      <p class="text-sm mt-1 text-red-700 dark:text-red-400">
        Only inside an environment your Export Control Office or Research Security approves for this data — a model on a
        personal laptop doesn't qualify by default. Contact them before ANY AI use.
      </p>
    </div>

    <div
      v-if="allFlags.includes('peer-review')"
      class="mt-6 p-4 rounded-lg border bg-red-50 border-red-200 dark:bg-red-900/20 dark:border-red-800"
    >
      <p class="font-medium text-red-800 dark:text-red-300">
        🔒 Peer Review Material
      </p>
      <p class="text-sm mt-1 text-red-700 dark:text-red-400">
        No AI tool, local models included, unless the journal, funder, or committee explicitly allows it.
        NIH bars reviewers from using generative AI on applications, and NSF bars uploading proposal content to
        non-approved AI tools.
      </p>
    </div>

    <div
      v-if="allFlags.includes('fre') && !allFlags.includes('export-control')"
      class="mt-6 p-4 rounded-lg border bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-800"
    >
      <p class="font-medium text-amber-800 dark:text-amber-300">
        📘 Fundamental Research — ECO to confirm
      </p>
      <p class="text-sm mt-1 text-amber-700 dark:text-amber-400">
        Institutionally hosted or local tools until your Export Control Officer confirms the exclusion.
        Keep any sponsor-provided controlled inputs out of AI tools entirely.
      </p>
    </div>

    <div
      v-if="allFlags.includes('cloud-prohibited') || allFlags.includes('irb-prohibits-ai')"
      class="mt-6 p-4 rounded-lg border bg-orange-50 border-orange-200 dark:bg-orange-900/20 dark:border-orange-800"
    >
      <p class="font-medium text-orange-800 dark:text-orange-300">
        📋 Protocol Restriction
      </p>
      <p class="text-sm mt-1 text-orange-700 dark:text-orange-400">
        Your IRB protocol restricts cloud AI use. Local models may still be an option.
      </p>
    </div>
  </AppletFrame>
</template>
