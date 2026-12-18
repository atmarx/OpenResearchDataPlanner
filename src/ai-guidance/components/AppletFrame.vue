<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAiGuidanceStore } from '../stores/aiGuidanceStore'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Home
} from 'lucide-vue-next'
import PageFeedback from '@/components/feedback/PageFeedback.vue'
import { nextStep } from '@/lib/appletNext'

const props = defineProps({
  appletId: {
    type: String,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  coreQuestion: {
    type: String,
    required: true
  },
  // lucide-vue-next icons are functional components (functions), not objects —
  // typing this Object-only warned "Expected Object, got Function" on every
  // applet mount. Accept both component shapes.
  icon: {
    type: [Object, Function],
    default: null
  },
  // Optional: where to go next
  nextApplet: {
    type: String,
    default: null
  },
  // Optional: conditional next based on output. Wins over nextApplet. Called
  // with this applet's entry from the AI guidance store (what it passed to
  // completeApplet, plus completedAt) — not DecisionFlow's raw emit — and
  // returns a path under /ai/, e.g. 'tool-picker' (falsy = stay put).
  getNextApplet: {
    type: Function,
    default: null
  },
  // Is the applet complete?
  isComplete: {
    type: Boolean,
    default: false
  }
})

// Declared but never emitted — applets record completion in the store directly.
const emit = defineEmits(['complete'])

const router = useRouter()
const route = useRoute()
const aiStore = useAiGuidanceStore()

// PageFeedback already POSTs to the feedback API; this just mirrors the vote
// into the in-memory store.
function handleFeedbackEvent(event) {
  aiStore.setFeedback(props.appletId, event.sentiment)
}

function goBack() {
  router.back()
}

function goHome() {
  router.push('/ai')
}

// The button under a finished guide: on to the next guide, or, at the end of
// a path, back to the page the guides are listed on (lib/appletNext).
const step = computed(() => nextStep({
  getNextApplet: props.getNextApplet,
  nextApplet: props.nextApplet,
  output: aiStore.getAppletOutput(props.appletId),
  path: route.path
}))
</script>

<template>
  <div class="min-h-screen transition-colors bg-canvas">
    <!-- Header -->
    <header class="border-b sticky top-[var(--site-bar-height,0px)] z-10 bg-surface border-border">
      <div class="max-w-5xl mx-auto px-4 py-4">
        <div class="flex items-center justify-between">
          <!-- Back / Home -->
          <div class="flex items-center gap-2">
            <button
              @click="goBack"
              class="p-2 rounded-lg transition-colors text-text-muted hover:text-text hover:bg-surface-alt"
              title="Go back"
            >
              <ArrowLeft class="w-5 h-5" />
            </button>
            <button
              @click="goHome"
              class="p-2 rounded-lg transition-colors text-text-muted hover:text-text hover:bg-surface-alt"
              title="AI Guidance Home"
            >
              <Home class="w-5 h-5" />
            </button>
          </div>

          <!-- Title -->
          <div class="flex items-center gap-3">
            <component
              v-if="icon"
              :is="icon"
              class="w-6 h-6 text-primary"
            />
            <h1 class="text-lg font-semibold text-text">
              {{ title }}
            </h1>
          </div>

          <!-- Complete indicator -->
          <div class="w-20 flex justify-end">
            <CheckCircle
              v-if="isComplete"
              class="w-6 h-6 text-green-500"
            />
          </div>
        </div>
      </div>
    </header>

    <!-- Main content -->
    <main class="max-w-5xl mx-auto px-4 py-8">
      <!-- Core Question -->
      <div
        class="mb-8 p-4 rounded-lg border-l-4 bg-surface-alt border-primary text-primary"
      >
        <p class="text-lg font-medium italic">"{{ coreQuestion }}"</p>
      </div>

      <!-- Applet Content (slot) -->
      <div class="space-y-6">
        <slot />
      </div>

      <!-- Completion Actions -->
      <div v-if="isComplete" class="mt-8 space-y-6">
        <!-- Feedback -->
        <PageFeedback
          :page-id="appletId"
          prompt="Was this guide helpful?"
          :metadata="{ appletId, type: 'ai-guidance' }"
          @feedback="handleFeedbackEvent"
        />

        <!-- Next Action: Continue, or Return at the end of a path -->
        <div class="flex justify-end">
          <button
            type="button"
            @click="router.push(step.to)"
            class="flex items-center gap-2 px-6 py-3 bg-primary text-on-primary rounded-lg font-medium hover:bg-primary-dark transition-colors"
          >
            <Home v-if="step.end" class="w-5 h-5" aria-hidden="true" />
            {{ step.label }}
            <ArrowRight v-if="!step.end" class="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </main>
  </div>
</template>
