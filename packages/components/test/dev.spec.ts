/** Development servers, which bundle nothing: one that writes the pages, as those of the frameworks for whole sites do. */
import { createServer as listenTo } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { createServer } from 'vite'
import { kinds, watch } from '../../core/test/page.ts'
import { cases, frameworks } from './apps.ts'
import { configOf, page as pageWith, write } from './setup.ts'

for (const [name, { file, app, client, server }] of Object.entries(frameworks)) {
  for (const which of ['compiled', 'url']) {
    test(`${name}, ${which}: the development server writes the page, and it goes on in the browser`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'what differs between browsers is tested in builds')
      test.setTimeout(60_000)
      const root = fileURLToPath(new URL(`.site/dev-${name}-${which}/`, import.meta.url))
      write(root, { [file]: app, 'client.js': client, 'server.js': server, 'sources.js': cases[which]!.sources })
      const config = await configOf(name, which, root)
      const vite = await createServer({ ...config, appType: 'custom', server: { middlewareMode: true, watch: null, hmr: false, ws: false } })
      const host = listenTo((request, response) =>
        vite.middlewares(request, response, async () => {
          if (request.url !== '/') return void response.writeHead(404).end()
          const html = await (await vite.ssrLoadModule('/server.js')).html()
          response.setHeader('content-type', 'text/html').end(await vite.transformIndexHtml('/', pageWith(html)))
        }),
      )
      await new Promise<void>((done) => host.listen(0, '127.0.0.1', done))
      try {
        const { wrong } = watch(page)
        page.on('console', (message) => message.type() === 'warning' && /hydrat|mismatch|\[Vue|svelte/i.test(message.text()) && wrong.push(message.text()))
        await page.goto(`http://127.0.0.1:${(host.address() as AddressInfo).port}/`)
        await expect.poll(() => kinds(page).catch(() => []), { timeout: 20_000 }).toEqual([['hero', which === 'url' ? 'engine' : 'compiled']])
        await expect.poll(() => page.evaluate(() => (globalThis as any).heard.length)).toBeGreaterThan(0)
        await page.evaluate(() => (globalThis as any).set({ title: '1' }))
        await expect(page.getByTitle('1')).toHaveId('hero')
        expect(wrong).toEqual([])
      } finally {
        host.closeAllConnections()
        host.close()
        await vite.close()
      }
    })
  }
}

test('svelte accepts camelCase event props like onReady and onComplete', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'what differs between browsers is tested in builds')
  test.setTimeout(60_000)
  const root = fileURLToPath(new URL('.site/dev-svelte-camel/', import.meta.url))
  const camelApp = frameworks.svelte!.app
    .replace('onready={hear(\'ready\')}', 'onReady={hear(\'ready\')}')
    .replace('oncomplete={hear(\'complete\')}', 'onComplete={hear(\'complete\')}')
    .replace('onstateMachineError={hear(\'machine\')}', 'onStateMachineError={hear(\'machine\')}')
  write(root, { 'App.svelte': camelApp, 'client.js': frameworks.svelte!.client, 'server.js': frameworks.svelte!.server, 'sources.js': cases.compiled!.sources })
  const config = await configOf('svelte', 'compiled', root)
  const vite = await createServer({ ...config, appType: 'custom', server: { middlewareMode: true, watch: null, hmr: false, ws: false } })
  const host = listenTo((request, response) =>
    vite.middlewares(request, response, async () => {
      if (request.url !== '/') return void response.writeHead(404).end()
      const html = await (await vite.ssrLoadModule('/server.js')).html()
      response.setHeader('content-type', 'text/html').end(await vite.transformIndexHtml('/', pageWith(html)))
    }),
  )
  await new Promise<void>((done) => host.listen(0, '127.0.0.1', done))
  try {
    const { wrong } = watch(page)
    await page.goto(`http://127.0.0.1:${(host.address() as AddressInfo).port}/`)
    await expect.poll(() => page.evaluate(() => (globalThis as any).heard.filter(([type]: [string]) => type === 'ready'))).toEqual([['ready', 200]])
    await page.evaluate(() => (globalThis as any).set({ loop: false, speed: 4 }))
    await expect.poll(() => page.evaluate(() => (globalThis as any).heard.filter(([type]: [string]) => type === 'complete').length)).toBe(1)
    expect(wrong).toEqual([])
  } finally {
    host.closeAllConnections()
    host.close()
    await vite.close()
  }
})

test('dev ?url imports include &import so plain HTTP origins get JavaScript without Sec-Fetch-Dest', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'server-side check')
  const root = fileURLToPath(new URL('.site/dev-url-mime/', import.meta.url))
  write(root, { 'entry.js': `import anim from './line.json?bloddie'\nexport default anim` })
  const config = await configOf('react', 'free', root)
  const vite = await createServer({ ...config, appType: 'custom', server: { middlewareMode: true, watch: null, hmr: false, ws: false } })
  const host = listenTo((request, response) => vite.middlewares(request, response, () => void response.writeHead(404).end()))
  await new Promise<void>((done) => host.listen(0, '127.0.0.1', done))
  try {
    const base = `http://127.0.0.1:${(host.address() as AddressInfo).port}`
    const mod = await fetch(`${base}/line.json?bloddie&import`).then((r) => r.text())
    const match = mod.match(/import src from "([^"]+)"/)
    expect(match?.[1]).toContain('?url&import')
    // Simulate a plain HTTP non-localhost origin where browsers omit Sec-Fetch-Dest.
    const urlRes = await fetch(`${base}${match![1]}`)
    expect(urlRes.status).toBe(200)
    expect(urlRes.headers.get('content-type')).toContain('text/javascript')
    expect(await urlRes.text()).toContain('export default')
  } finally {
    host.closeAllConnections()
    host.close()
    await vite.close()
  }
})

test('under Vitest, ?bloddie imports return lightweight stubs without vite:json errors', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'server-side check')
  const root = fileURLToPath(new URL('.site/dev-vitest-stub/', import.meta.url))
  write(root, {
    'entry.js': `import raster from './line.json?bloddie&render=raster&slots'\nimport css from './line.json?bloddie&render=css'\nexport { raster, css }`,
  })
  const before = process.env.VITEST
  process.env.VITEST = 'true'
  const config = await configOf('react', 'free', root)
  const vite = await createServer({ ...config, appType: 'custom', server: { middlewareMode: true, watch: null, hmr: false, ws: false } })
  try {
    const { raster, css } = await vite.ssrLoadModule('/entry.js')
    expect(raster).toMatchObject({ src: 'line.json', width: 100, height: 100 })
    expect(css).toMatchObject({ src: '', width: 100, height: 100, elements: { html: '', css: '' } })
  } finally {
    if (before === undefined) delete process.env.VITEST
    else process.env.VITEST = before
    await vite.close()
  }
})
