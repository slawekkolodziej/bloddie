import { defineConfig, devices } from '@playwright/test'

/** Set PORT to test two checkouts at the same time. */
const port = Number(process.env.PORT ?? 4317)

/** WebKit on Linux crashes in some pages with a worker canvas while it draws with the GPU, and Safari has other code for that. */
const env = { ...process.env, WEBKIT_SKIA_ENABLE_CPU_RENDERING: '1' } as Record<string, string>

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.ts',
  globalSetup: './test/setup.ts',
  fullyParallel: true,
  // Timing is part of what is tested, so leave room for the browsers' own threads.
  workers: 6,
  timeout: 20_000,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}` },
  webServer: { command: 'node test/server.ts', port, env: { PORT: `${port}` }, reuseExistingServer: false },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 1, launchOptions: { env } } },
  ],
})
