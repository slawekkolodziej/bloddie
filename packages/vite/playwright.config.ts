import { defineConfig, devices } from '@playwright/test'

/** Set PORT to test two checkouts at the same time. */
const port = Number(process.env.PORT ?? 4318)

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.ts',
  globalSetup: './test/setup.ts',
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}/site/` },
  webServer: { command: 'node ../player/test/server.ts', port, env: { PORT: `${port}` }, reuseExistingServer: false },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 }, retries: 2 },
  ],
})
