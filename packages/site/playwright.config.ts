import { defineConfig, devices } from '@playwright/test'

/** WebKit on Linux crashes in some pages with a worker canvas while it draws with the GPU, and Safari has other code for that. */
const env = { ...process.env, WEBKIT_SKIA_ENABLE_CPU_RENDERING: '1' } as Record<string, string>

/**
 * Up to 1.63, Playwright now and then loses a page of Firefox that sends `cross-origin-opener-policy`: the page plays on, but
 * nothing asked of it is answered (github.com/microsoft/playwright/issues/42731). Firefox itself has no trouble with it.
 */
const firefoxUserPrefs = { 'browser.tabs.remote.useCrossOriginOpenerPolicy': false }

export default defineConfig({
  testDir: 'test',
  fullyParallel: true,
  workers: 12,
  timeout: 40_000,
  reporter: 'list',
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], launchOptions: { firefoxUserPrefs } } },
    // Even so it sometimes crashes when a canvas of a worker is copied for a screenshot.
    { name: 'webkit', retries: 2, use: { ...devices['Desktop Safari'], deviceScaleFactor: 1, launchOptions: { env } } },
  ],
})
