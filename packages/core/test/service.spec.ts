/** A page without a build, whose animations come from the service, and the player for that: dist/compiled.js. */
import { expect, test, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { FORMAT } from '../../tiny/parts.ts'
import { createOptimizer, optimize } from '../src/optimize.ts'

const k = (value: unknown) => ({ a: 0, k: value })
const rect = (color: number[]) => ({ ty: 4, ip: 0, op: 120, st: 0, ks: {}, shapes: [{ ty: 'rc', p: k([50, 50]), s: { a: 1, k: [{ t: 0, s: [40, 40], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 120, s: [90, 90] }] }, r: k(0) }, { ty: 'fl', c: k(color), o: k(100) }] })
const file = (color: number[], more: object[] = [], assets: object[] = []) => JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 120, w: 100, h: 100, assets, layers: [rect(color), ...more] })
/** An image that is not there cannot be compiled. */
const lacking = [[{ ty: 2, ip: 0, op: 120, st: 0, refId: 'gone', ks: {} }], [{ id: 'gone', w: 9, h: 9, u: '', p: 'gone.png' }]] as const
const files: Record<string, string> = { 'red.json': file([1, 0, 0]), 'blue.json': file([0, 0, 1], ...(lacking as unknown as [object[], object[]])) }

const service = createOptimizer({ load: (name) => (files[name] ? Buffer.from(files[name]) : null) })
const types: Record<string, string> = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' }
let server: Server
let base: string

test.beforeAll(async () => {
  server = createServer(async ({ url }, response) => {
    const { pathname, searchParams } = new URL(url!, 'http://x')
    const send = (status: number, type: string, data: string | Uint8Array) => void response.writeHead(status, { 'content-type': type }).end(data)
    if (pathname === '/') return send(200, 'text/html', '<!doctype html><style>bloddie-player{width:100px;height:100px}</style><script type="module" src="/dist/compiled.js"></script><body>')
    // As if the service was newer than the page.
    if (pathname === '/newer') searchParams.set('v', '999')
    if (pathname === '/optimize' || pathname === '/newer') {
      const answer = await service(new Request(`http://x/?${searchParams}`))
      return void response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(Buffer.from(await answer.arrayBuffer()))
    }
    if (pathname === '/red.bin') return send(200, 'application/octet-stream', (await optimize(Buffer.from(files['red.json']!), { format: 'compiled' })).data)
    if (pathname.startsWith('/formats/')) return send(200, 'application/octet-stream', readFileSync(new URL(`.${pathname}`, import.meta.url)))
    if (files[pathname.slice(1)]) return send(200, 'application/json', files[pathname.slice(1)]!)
    const path = new URL(`../../player${pathname}`, import.meta.url)
    if (pathname.startsWith('/dist/') && existsSync(path)) return send(200, types[extname(pathname)] ?? 'text/plain', readFileSync(path))
    send(404, 'text/plain', '')
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
test.afterAll(() => server.close())

/** Opens the page with some elements, and keeps what is downloaded and what goes wrong. */
async function open(page: Page, tags: string) {
  const asked: string[] = []
  const wrong: string[] = []
  page.on('request', (request) => asked.push(request.url().slice(base.length)))
  page.on('pageerror', (error) => wrong.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !message.location().url.endsWith('gone.png') && wrong.push(message.text()))
  await page.goto(base)
  await page.evaluate((html) => void (document.body.innerHTML = html), tags)
  return { asked, wrong, engine: () => asked.some((url) => /^\/dist\/(engine\.wasm|worker\.js)/.test(url)) }
}
const color = async (page: Page, id: string) => {
  const image = await page.locator(`#${id}`).screenshot()
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(1, 1).getContext('2d')!
    context.drawImage(bitmap, -bitmap.width >> 1, -bitmap.height >> 1)
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).join()
  }, image.toString('base64'))
}
const shows = (page: Page, id: string, what: string) => expect.poll(() => color(page, id), { message: `${id} is ${what}` }).toBe({ red: '255,0,0', blue: '0,0,255' }[what])
const moves = (page: Page, id: string) => page.locator(`#${id}`).evaluate((it: any) => new Promise((done) => { const seen = new Set(); it.player.on('frame', (frame: number) => seen.add(frame).size > 3 && done(true)) }))
const tag = (id: string, src: string, more = '') => `<bloddie-player id="${id}" src="${src}" autoplay loop ${more}></bloddie-player>`

test('it asks for a compiled file, and plays it without the engine', async ({ page }) => {
  const { asked, wrong, engine } = await open(page, tag('a', '/optimize?file=red.json'))
  await shows(page, 'a', 'red')
  await moves(page, 'a')
  expect(asked.filter((url) => url.startsWith('/optimize'))).toEqual([`/optimize?file=red.json&format=compiled&v=${FORMAT}`])
  expect(asked.filter((url) => url.startsWith('/dist')).sort()).toEqual(['/dist/compiled.js', '/dist/compiled.worker.js', '/dist/plugins/compiled/all-slots.wasm'])
  expect([wrong, engine()]).toEqual([[], false])
})

test('what cannot be compiled is played by the engine, next to others that are', async ({ page }) => {
  const { wrong, engine } = await open(page, tag('a', '/optimize?file=red.json') + tag('b', '/optimize?file=blue.json') + tag('c', '/blue.json'))
  for (const [id, what] of [['a', 'red'], ['b', 'blue'], ['c', 'blue']] as const) {
    await shows(page, id, what)
    await moves(page, id)
  }
  expect([wrong, engine()]).toEqual([[], true])
})

test('a page that is older than the service still plays', async ({ page }) => {
  const { wrong } = await open(page, tag('a', '/newer?file=red.json'))
  await shows(page, 'a', 'red')
  await moves(page, 'a')
  expect(wrong).toEqual([])
})

test('a compiled file can also be one of the site, and a URL can say what it wants', async ({ page }) => {
  const { asked, wrong } = await open(page, tag('a', '/red.bin') + tag('b', '/optimize?file=red.json&format=lottie'))
  for (const id of ['a', 'b']) await shows(page, id, 'red')
  expect(asked).toContain('/optimize?file=red.json&format=lottie')
  expect(wrong).toEqual([])
})

test('files that were compiled long ago still play', async ({ page }) => {
  // It has shapes, lines, a gradient, a blur, an image and a slot. If this fails, raise FORMAT in packages/tiny/parts.ts.
  const { wrong } = await open(page, tag('a', `/formats/${FORMAT}.bin`))
  await shows(page, 'a', 'red')
  await moves(page, 'a')
  expect(wrong).toEqual([])
})

test('an element can go from one player to the other and back', async ({ page }) => {
  const { wrong } = await open(page, tag('a', '/optimize?file=red.json'))
  for (const [src, what] of [['blue', 'blue'], ['red', 'red'], ['blue', 'blue'], ['red', 'red']] as const) {
    await page.locator('#a').evaluate((it, src) => it.setAttribute('src', `/optimize?file=${src}.json`), src)
    await shows(page, 'a', what)
    await moves(page, 'a')
  }
  expect(wrong).toEqual([])
})

test('nothing gets lost that was said while it was found out who plays', async ({ page }) => {
  await open(page, '')
  const heard = await page.evaluate(async () => {
    await customElements.whenDefined('bloddie-player')
    const it = document.createElement('bloddie-player') as HTMLElement & { player: any }
    it.id = 'a'
    it.setAttribute('src', '/optimize?file=blue.json')
    document.body.append(it)
    const events: string[] = []
    for (const type of ['ready', 'error', 'complete']) it.addEventListener(type, () => events.push(type))
    it.player.set({ segment: [30, 40] })
    it.player.play()
    const frames = new Set<number>()
    it.player.on('frame', (frame: number) => frames.add(frame))
    while (!events.includes('complete') && events.length < 5) await new Promise((done) => setTimeout(done, 50))
    return { events, low: Math.min(...frames), high: Math.max(...frames) }
  })
  expect(heard.events).toEqual(['ready', 'complete'])
  expect(heard.low).toBeGreaterThanOrEqual(30)
  expect(heard.high).toBeLessThanOrEqual(40)
})

test('one that goes away meanwhile leaves nothing behind', async ({ page }) => {
  const { wrong } = await open(page, tag('a', '/optimize?file=blue.json'))
  await page.waitForTimeout(30)
  await page.locator('#a').evaluate((it) => it.remove())
  await page.evaluate((html) => void (document.body.innerHTML = html), tag('b', '/optimize?file=blue.json'))
  await shows(page, 'b', 'blue')
  expect(wrong).toEqual([])
})

test('a file that is not there is an error', async ({ page }) => {
  await open(page, '')
  const message = await page.evaluate(() => new Promise((done) => {
    const it = document.createElement('bloddie-player')
    it.addEventListener('error', (event) => done((event as CustomEvent).detail.message))
    it.setAttribute('src', '/optimize?file=none.json')
    document.body.append(it)
  }))
  expect(message).toMatch(/404/)
})
