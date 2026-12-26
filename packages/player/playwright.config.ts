import { defineConfig, devices } from '@playwright/test'

/**
 * The server takes any free port and says which. With a fixed one, two runs at a time can end up with one server: Playwright
 * only looks whether the port is free before it starts its own, and a run whose server died goes on with the next one there.
 */
const port = process.env.SERVER_PORT
const webServer = { command: 'node test/server.ts', wait: { stdout: /port (?<server_port>\d+)/ }, env: { PORT: '0' } }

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
  webServer,
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 1, launchOptions: { env } } },
  ],
})
