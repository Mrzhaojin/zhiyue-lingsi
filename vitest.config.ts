import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    testTimeout: 30000,
    env: {
      VITE_LOCAL_MODE: 'true',
    },
  },
})