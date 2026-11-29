import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  // Same '@' alias as vite.config.js, so tests can import composables/stores.
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  test: {
    include: ['tests/**/*.test.js'],
    environment: 'node',
  },
})
