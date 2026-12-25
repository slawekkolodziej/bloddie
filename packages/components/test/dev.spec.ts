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
