import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // PGlite startup is CPU-heavy on shared runners; avoid flaky 10s hooks.
    hookTimeout: 30000,
    testTimeout: 30000,
    // Local capture/verification artifacts can contain nested test copies.
    // The committed suite is only the repository's tests/ directory.
    exclude: ['**/node_modules/**', '**/dist/**', '**/runs/**', '**/.git/**'],
  },
})
