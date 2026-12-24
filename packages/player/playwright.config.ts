import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.ts',
  globalSetup: './test/setup.ts',
  fullyParallel: true,
  // Timing is part of what is tested, so leave room for the browsers' own threads.
  workers: 6,
  timeout: 20_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4317' },
  webServer: { command: 'node test/server.ts', port: 4317, reuseExistingServer: false },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    // WebKitGTK crashes in about 1 of 25 pages that draw to a worker canvas, whatever they draw.
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 }, retries: 2 },
  ],
})
