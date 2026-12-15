<script setup>
import { ref, computed } from 'vue'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import AppletFrame from '../components/AppletFrame.vue'
import DecisionFlow from '../components/DecisionFlow.vue'
import { resolveIrbStatus } from '@/lib/irbStatus'
import { IRB_QUESTIONS, IRB_STATUS_INFO } from '@/lib/flows/irbWorkflow'
import { withIcons } from '@/lib/flows/withIcons'
import {
  Users,
  AlertTriangle,
  CheckCircle,
  FileText,
  XCircle
} from 'lucide-vue-next'

const aiStore = useAiGuidanceStore()

const APPLET_ID = 'irb-workflow'

const questions = IRB_QUESTIONS

const result = ref(null)
const isComplete = computed(() => result.value !== null)

const statusInfo = withIcons(IRB_STATUS_INFO, {
  covered: CheckCircle,
  consult_irb: AlertTriangle,
  amendment_needed: FileText,
  local_only: AlertTriangle,
  prohibited: XCircle
})

function handleComplete({ output, flags }) {
  const status = resolveIrbStatus(output)
  const info = statusInfo[status]

  result.value = {
    status,
    ...info,
    flags,
    output
  }

  aiStore.completeApplet(APPLET_ID, {
    status,
    flags,
    ...output
  })
}

function getNextApplet(output) {
  return 'tool-picker'
}

function getLevelColorClasses(color) {
  const colors = {
    green: 'bg-green-50 border-green-200 text-green-700 dark:bg-green-900/30 dark:border-green-700 dark:text-green-400',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-700 dark:bg-yellow-900/30 dark:border-yellow-700 dark:text-yellow-400',
    orange: 'bg-orange-50 border-orange-200 text-orange-700 dark:bg-orange-900/30 dark:border-orange-700 dark:text-orange-400',
    blue: 'bg-surface-alt border-primary text-primary',
    red: 'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/30 dark:border-red-700 dark:text-red-400'
  }
  return colors[color] || colors.yellow
}
</script>

<template>
  <AppletFrame
    :applet-id="APPLET_ID"
    title="IRB/Human Subjects Workflow"
    core-question="Does your IRB protocol cover AI-assisted analysis?"
    :icon="Users"
    :is-complete="isComplete"
    :get-next-applet="getNextApplet"
  >
    <div class="p-4 rounded-lg border mb-6 bg-surface border-border">
      <h3 class="font-semibold mb-2 text-text">
        Why This Matters
      </h3>
      <p class="text-sm text-text-secondary">
        Many researchers discover mid-project that their consent forms say nothing about AI.
        Using cloud AI tools may constitute "data sharing" that requires IRB awareness or approval.
        It's better to clarify now than to face compliance issues later.
      </p>
    </div>

    <DecisionFlow :questions="questions" @complete="handleComplete">
      <template #complete="{ output, flags }">
        <div class="p-6 rounded-lg border-2" :class="getLevelColorClasses(result.color)">
          <div class="flex items-start gap-4">
            <component :is="result.icon" class="w-8 h-8 flex-shrink-0" />
            <div class="flex-1">
              <h3 class="text-xl font-bold mb-2 text-text">
                {{ result.label }}
              </h3>
              <p class="mb-4">{{ result.description }}</p>

              <div v-if="flags.length > 0" class="flex flex-wrap gap-2 mb-4">
                <span
                  v-for="flag in flags"
                  :key="flag"
                  class="px-2 py-1 text-xs rounded-full font-medium uppercase bg-surface-alt text-text-secondary"
                >
                  {{ flag.replace(/-/g, ' ') }}
                </span>
              </div>

              <div v-if="result.status === 'amendment_needed'" class="p-3 rounded-lg bg-surface">
                <p class="text-sm font-medium">
                  <strong>Next step:</strong> Your protocol doesn't mention AI, so the IRB hasn't approved it yet.
                  Ask your IRB office whether AI use needs a formal amendment before you start.
                </p>
              </div>

              <div v-if="result.status === 'consult_irb'" class="p-3 rounded-lg bg-surface">
                <p class="text-sm font-medium">
                  <strong>Next step:</strong> Contact your IRB office for a determination on AI tool use.
                  Bring your protocol number and describe the specific AI tools you want to use.
                </p>
              </div>
            </div>
          </div>
        </div>
      </template>
    </DecisionFlow>
  </AppletFrame>
</template>
