import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  globalSetup: './serve-builds.mjs',
  outputDir: '../../node_modules/.cache/weg/playwright-results',
  reporter: 'list',
  forbidOnly: !!process.env.CI,
  workers: 1,
  use: { serviceWorkers: 'block', reducedMotion: 'reduce' },
  projects: ['chromium', 'firefox', 'webkit'].map(browserName => ({
    name: browserName,
    use: { browserName },
  })),
})
