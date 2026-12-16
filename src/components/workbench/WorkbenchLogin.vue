<script setup>
import { ref } from 'vue'
import { useWorkbenchStore } from '@/stores/workbenchStore'
import { Lock, User, AlertCircle } from 'lucide-vue-next'

const emit = defineEmits(['authenticated'])

const workbenchStore = useWorkbenchStore()

const staffName = ref('')
const password = ref('')
const error = ref('')
const isSubmitting = ref(false)

async function handleSubmit() {
  error.value = ''

  if (!staffName.value.trim()) {
    error.value = 'Please enter your name'
    return
  }

  if (!password.value) {
    error.value = 'Please enter the password'
    return
  }

  isSubmitting.value = true

  // Small delay for UX
  await new Promise(resolve => setTimeout(resolve, 300))

  // Client-side gate only (VITE_WORKBENCH_PASSWORD baked into the bundle) —
  // keeps researchers out of staff UI, not a security boundary.
  const success = workbenchStore.authenticate(password.value, staffName.value)

  if (success) {
    emit('authenticated')
  } else {
    error.value = 'Invalid password'
    password.value = ''
  }

  isSubmitting.value = false
}
</script>

<template>
  <div class="min-h-[60vh] flex items-center justify-center p-4">
    <div
      class="w-full max-w-sm rounded-xl shadow-lg border p-6 bg-surface border-border"
    >
      <!-- Header -->
      <div class="text-center mb-6">
        <div
          class="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-primary/10 text-primary"
        >
          <Lock class="w-7 h-7" />
        </div>
        <h1
          class="text-xl font-semibold text-text"
        >
          Support Workbench
        </h1>
        <p
          class="mt-1 text-sm text-text-muted"
        >
          For Research IT and Compliance staff
        </p>
      </div>

      <!-- Form -->
      <form @submit.prevent="handleSubmit" class="space-y-4">
        <!-- Staff Name -->
        <div>
          <label
            class="block text-sm font-medium mb-1.5 text-text-secondary"
          >
            Your Name
          </label>
          <div class="relative">
            <User
              class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted"
            />
            <input
              v-model="staffName"
              type="text"
              placeholder="Your name"
              autocomplete="name"
              class="w-full pl-10 pr-3 py-2 rounded-lg border text-sm bg-surface border-border-strong text-text placeholder-text-muted"
            />
          </div>
        </div>

        <!-- Password -->
        <div>
          <label
            class="block text-sm font-medium mb-1.5 text-text-secondary"
          >
            Password
          </label>
          <div class="relative">
            <Lock
              class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted"
            />
            <input
              v-model="password"
              type="password"
              placeholder="Enter workbench password"
              autocomplete="current-password"
              class="w-full pl-10 pr-3 py-2 rounded-lg border text-sm bg-surface border-border-strong text-text placeholder-text-muted"
            />
          </div>
        </div>

        <!-- Error -->
        <div
          v-if="error"
          class="flex items-center gap-2 text-sm text-red-500"
        >
          <AlertCircle class="w-4 h-4" />
          {{ error }}
        </div>

        <!-- Submit -->
        <button
          type="submit"
          :disabled="isSubmitting"
          class="w-full py-2.5 rounded-lg font-medium text-sm transition-colors bg-primary hover:bg-primary-dark text-on-primary"
          :class="isSubmitting ? 'opacity-50 cursor-not-allowed' : ''"
        >
          {{ isSubmitting ? 'Signing in...' : 'Enter Workbench' }}
        </button>
      </form>

      <!-- Footer -->
      <p
        class="mt-4 text-xs text-center text-text-muted"
      >
        Contact your IT administrator if you need access.
      </p>
      <p class="mt-2 text-xs text-center text-text-muted">
        This sign-in keeps the page out of casual view; it is not a security
        control.  Plans you load stay in this browser, so use your own computer.
      </p>
    </div>
  </div>
</template>
