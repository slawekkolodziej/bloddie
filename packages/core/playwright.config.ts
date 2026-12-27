import { defineConfig, devices } from '@playwright/test'

/** WebKit on Linux crashes in some pages with a worker canvas while it draws with the GPU, and Safari has other code for that. */
const env = { ...process.env, WEBKIT_SKIA_ENABLE_CPU_RENDERING: '1' } as Record<string, string>

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.ts',
  globalSetup: './test/setup.ts',
  fullyParallel: true,
  workers: 12,
  timeout: 30_000,
  reporter: 'list',
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 1, launchOptions: { env } } },
  ],
})
