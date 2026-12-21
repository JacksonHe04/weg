import { defineConfig } from '@playwright/test'

const browsers = /** @type {const} */ (['chromium', 'firefox', 'webkit'])

export default defineConfig({
  testDir: './e2e',
  globalSetup: './serve-builds.mjs',
  outputDir: '../../node_modules/.cache/weg/playwright-results',
  reporter: 'list',
  forbidOnly: !!process.env.CI,
  workers: 1,
  use: { serviceWorkers: 'block', reducedMotion: 'reduce' },
  projects: browsers.map(browserName => ({
    name: browserName,
    use: {
      browserName,
      // Prefer the Mac's native graphics driver for the WebGL scene test.
      launchOptions: browserName === 'chromium' && process.platform === 'darwin' ? { args: ['--enable-gpu'] } : {},
    },
  })),
})
