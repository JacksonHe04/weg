import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// No production plugins, environment files, static assets or school startup.
export default defineConfig({
  root: resolve(import.meta.dirname, '../..'),
  resolve: { tsconfigPaths: true },
  envDir: false,
  publicDir: false,
  test: {
    environment: 'node',
    include: ['tools/tests/unit/**/*.test.ts'],
  },
})
