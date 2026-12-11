import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Local capture/verification artifacts can contain nested test copies.
    // The committed suite is only the repository's tests/ directory.
    exclude: ['**/node_modules/**', '**/dist/**', '**/runs/**', '**/.git/**'],
  },
})
