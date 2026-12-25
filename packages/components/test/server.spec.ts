/** React's server components: what is CSS needs nothing in browsers, and what is played is in a client component. */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { createBuilder } from 'vite'
import { kinds, watch } from '../../core/test/page.ts'
import { write } from './setup.ts'

const files = {
  'Hero.jsx': `'use client'
import { useState } from 'react'
import { Bloddie } from 'bloddie/react'
import line from './line.json?bloddie&render=raster'
export function Hero() {
  const [speed, set] = useState(1)
  return <Bloddie src={line} autoplay loop speed={speed} id="line" style={{ width: 200 }} onClick={() => set(3)} />
}`,
  'entry.rsc.jsx': `import { renderToReadableStream } from '@vitejs/plugin-rsc/rsc'
import { Bloddie } from 'bloddie/react'
import orbit from './orbit.json?bloddie&render=css'
import { Hero } from './Hero.jsx'
const Page = ({ all }) => <html><head><title>test</title>{import.meta.viteRsc.loadCss()}</head><body><Bloddie src={orbit} autoplay loop id="orbit" className="big" style={{ width: 200 }} />{all && <Hero />}</body></html>
export default async function handler({ url }) {
  const stream = renderToReadableStream(<Page all={/all/.test(url)} />)
  if (/\\.rsc$/.test(url)) return new Response(stream)
  const ssr = await import.meta.viteRsc.loadModule('ssr', 'index')
  return new Response(await ssr.html(stream), { headers: { 'content-type': 'text/html' } })
}`,
  'entry.ssr.jsx': `import { createFromReadableStream } from '@vitejs/plugin-rsc/ssr'
import { renderToReadableStream } from 'react-dom/server.edge'
export const html = async (stream) => renderToReadableStream(await createFromReadableStream(stream), { bootstrapScriptContent: await import.meta.viteRsc.loadBootstrapScriptContent('index') })`,
  'entry.browser.jsx': `import { createFromFetch } from '@vitejs/plugin-rsc/browser'
import { hydrateRoot } from 'react-dom/client'
hydrateRoot(document, await createFromFetch(fetch(location.pathname + '.rsc')))`,
}

test.describe.configure({ mode: 'serial' })
let url = ''
let close = () => {}

test.beforeAll(async ({ browserName }) => {
  test.setTimeout(60_000)
  const root = fileURLToPath(new URL(`.site/rsc-${browserName}/`, import.meta.url))
  write(root, files)
  const [{ default: rsc }, { default: bloddie }] = await Promise.all([import('@vitejs/plugin-rsc'), import('../../vite/dist/index.js' as string)])
  const entry = (name: string) => ({ build: { minify: false, outDir: `dist/${name}`, rollupOptions: { input: { index: `${root}entry.${name === 'client' ? 'browser' : name}.jsx` } } } })
  const before = process.env.NODE_ENV
  // Only then React says what it finds.
  process.env.NODE_ENV = 'development'
  const builder = await createBuilder({ root, configFile: false, mode: 'development', logLevel: 'error', cacheDir: `${root}cache`, plugins: [rsc(), bloddie()], environments: { rsc: entry('rsc'), ssr: entry('ssr'), client: entry('client') } })
  await builder.buildApp()
  const { default: handler } = await import(`${root}dist/rsc/index.js`)
  if (before === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = before
  const types: Record<string, string> = { js: 'text/javascript', css: 'text/css', wasm: 'application/wasm' }
  const host = createServer(async (request, response) => {
    const file = join(root, 'dist/client', request.url!)
    if (request.url !== '/' && existsSync(file)) return void response.setHeader('content-type', types[file.split('.').at(-1)!] ?? 'application/octet-stream').end(readFileSync(file))
    if (/favicon/.test(request.url!)) return void response.writeHead(404).end()
    const made: Response = await handler(new Request(`http://127.0.0.1${request.url}`))
    response.writeHead(200, Object.fromEntries(made.headers)).end(Buffer.from(await made.arrayBuffer()))
  })
  await new Promise<void>((done) => host.listen(0, '127.0.0.1', done))
  url = `http://127.0.0.1:${(host.address() as AddressInfo).port}/`
  close = () => (host.closeAllConnections(), host.close())
  expect(readdirSync(`${root}dist/client`, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.wasm'))).toHaveLength(1)
})
test.afterAll(() => close())

const hydrated = '__reactFiber'

test('CSS in a server component takes no code of ours', async ({ page }) => {
  const { wrong, asked } = watch(page)
  await page.goto(`${url}css`)
  await expect.poll(() => kinds(page)).toEqual([['orbit', 'css']])
  await expect(page.locator('#orbit')).toHaveClass('big')
  await expect.poll(() => page.evaluate((name) => Object.keys(document.body).some((key) => key.startsWith(name)), hydrated)).toBe(true)
  const scripts = await Promise.all(asked.filter((url) => /\.js$/.test(url)).map(async (url) => (await page.request.get(url)).text()))
  expect(scripts.length).toBeGreaterThan(0)
  expect(scripts.filter((text) => text.includes('bloddie-player'))).toEqual([])
  expect(wrong).toEqual([])
})

test('a client component plays next to it', async ({ page }) => {
  const { wrong, wasm } = watch(page)
  await page.goto(`${url}all`)
  await expect.poll(() => kinds(page)).toEqual([['orbit', 'css'], ['line', 'compiled']])
  await expect(page.locator('#line>img')).toHaveCSS('visibility', 'hidden')
  await page.locator('#line').click()
  await expect(page.locator('#line')).toHaveAttribute('speed', '3')
  expect(wasm()).toHaveLength(1)
  expect(wrong).toEqual([])
})
