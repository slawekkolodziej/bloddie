import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const sizes = { wide: { width: 1440, height: 900 }, phone: { width: 360, height: 740 } }
const browsers = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] }

/** As in Bloddie's tests: WebKit on Linux shows no canvas of a worker while it draws with the GPU. Safari has other code for that. */
const env = { ...process.env, WEBKIT_SKIA_ENABLE_CPU_RENDERING: '1' } as Record<string, string>

export default defineConfig({
  testDir: 'test',
  timeout: 90_000,
  // Other work on the machine can make everything several times slower.
  expect: { timeout: 20_000 },
  workers: 4,
  reporter: 'list',
  use: { baseURL: process.env.URL ?? 'http://localhost:8099' },
  ...(!process.env.URL && { webServer: { command: 'node server/main.ts', env: { PORT: '8099', STATE: join(tmpdir(), 'bloddie-browser-test') }, url: 'http://localhost:8099/api/setup', reuseExistingServer: true } }),
  projects: Object.entries(browsers).flatMap(([name, device]) => Object.entries(sizes).map(([size, viewport]) => ({ name: `${name}-${size}`, use: { ...device, viewport, ...(name === 'webkit' && { launchOptions: { env } }), deviceScaleFactor: size === 'phone' ? 2 : 1, ...(size === 'phone' && name !== 'firefox' && { hasTouch: true }) } }))),
})
