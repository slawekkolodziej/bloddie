/** Pages with what `optimize()` gives, and the player for that: dist/optimized.js. */
import { expect, test, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { FORMAT } from '../../tiny/format.ts'
import { markup } from '../src/markup.ts'
import { optimize, type OptimizeOptions } from '../src/optimize.ts'

const k = (value: unknown) => ({ a: 0, k: value })
const rect = (color: number[]) => ({ ty: 4, ip: 0, op: 120, st: 0, ks: {}, shapes: [{ ty: 'rc', p: k([50, 50]), s: { a: 1, k: [{ t: 0, s: [40, 40], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 120, s: [90, 90] }] }, r: k(0) }, { ty: 'fl', c: k(color), o: k(100) }] })
const file = (color: number[], more: object[] = [], assets: object[] = []) => JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 120, w: 100, h: 100, assets, layers: [rect(color), ...more] })
/** An image that is not there cannot be compiled. */
const lacking = [[{ ty: 2, ip: 0, op: 120, st: 0, refId: 'gone', ks: {} }], [{ id: 'gone', w: 9, h: 9, u: '', p: 'gone.png' }]] as const
const files: Record<string, string> = { 'red.json': file([1, 0, 0]), 'blue.json': file([0, 0, 1], ...(lacking as unknown as [object[], object[]])) }
const how = { autoplay: true, loop: true }
const get = (name: string, options?: OptimizeOptions) => optimize(Buffer.from(files[name]!), options)
/** The same in a page. */
const tag = async (id: string, name: string, attributes = {}, options?: OptimizeOptions) => markup(await get(name, options), { id, ...how, ...attributes })

const types: Record<string, string> = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' }
let server: Server
let base: string
let html = ''

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://x')
    const send = (status: number, type: string, data: string | Uint8Array) => void response.writeHead(status, { 'content-type': type }).end(data)
    if (pathname === '/') return send(200, 'text/html', html)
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
test.setTimeout(60_000)

const PLAYER = '<script type="module" src="/dist/optimized.js"></script>'
/** Opens a page, and keeps what is downloaded, but for what the engine needs for images, and what goes wrong. */
async function open(page: Page, body: string, script = PLAYER) {
  const asked: string[] = []
  const wrong: string[] = []
  page.on('request', (request) => asked.push(request.url().slice(base.length)))
  page.on('pageerror', (error) => wrong.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !/gone\.png|favicon/.test(message.location().url) && wrong.push(message.text()))
  html = `<!doctype html><style>bloddie-player{width:100px}</style>${script}<body>${body}`
  await page.goto(base)
  return { asked, wrong, dist: () => [...new Set(asked.filter((url) => url.startsWith('/dist/') && !/images\.(js|wasm)$/.test(url)).map((url) => url.slice(6)))].sort() }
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
/** Firefox, on a busy machine and without a graphics card, sometimes stops a page with any of our workers for ten seconds. */
const shows = (page: Page, id: string, what: string) => expect.poll(() => color(page, id), { message: `${id} is ${what}`, timeout: 20_000 }).toBe({ red: '255,0,0', blue: '0,0,255' }[what])
const moves = (page: Page, id: string) => page.locator(`#${id}`).evaluate((it: any) => new Promise((done) => { const seen = new Set(); it.player.on('frame', (frame: number) => seen.add(frame).size > 3 && done(true)) }))
const SMALL = ['optimized.js', 'plugins/compiled/all-slots.wasm', 'plugins/compiled/raster-images-slots.js']
const ENGINE = ['engine.wasm', 'optimized.js', 'worker.js']

test('a compiled animation plays without the engine', async ({ page }) => {
  const { wrong, dist } = await open(page, await tag('a', 'red.json'))
  await shows(page, 'a', 'red')
  await moves(page, 'a')
  expect([wrong, dist()]).toEqual([[], SMALL])
})

test('one for the engine gets that, and nothing else', async ({ page }) => {
  const { wrong, dist } = await open(page, await tag('a', 'blue.json'))
  await shows(page, 'a', 'blue')
  await moves(page, 'a')
  expect([wrong, dist()]).toEqual([[], ENGINE])
})

test('CSS moves without a player', async ({ page }) => {
  const { wrong, asked } = await open(page, await tag('a', 'red.json', {}, { attributes: how }), '')
  await shows(page, 'a', 'red')
  await expect.poll(() => page.locator('#a').evaluate((it) => it.getAnimations({ subtree: true }).some(({ currentTime }) => Number(currentTime) > 0))).toBe(true)
  expect([wrong, asked.filter((url) => !/favicon/.test(url))]).toEqual([[], ['/']])
})

test('all kinds share a page, also with files that nothing was done to', async ({ page }) => {
  const { wrong, dist } = await open(page, (await tag('a', 'red.json')) + (await tag('b', 'blue.json')) + (await tag('c', 'red.json', {}, { attributes: how })) + '<bloddie-player id="d" src="/blue.json" autoplay loop></bloddie-player>')
  for (const [id, what] of [['a', 'red'], ['b', 'blue'], ['c', 'red'], ['d', 'blue']] as const) await shows(page, id, what)
  for (const id of ['a', 'b', 'd']) await moves(page, id)
  expect([wrong, dist()]).toEqual([[], [...new Set([...SMALL, ...ENGINE])].sort()])
})

test('the first picture is there before any script, and nothing moves when the player comes', async ({ page }) => {
  await open(page, `${await tag('a', 'red.json')}<p id="next">x</p>`, '')
  await shows(page, 'a', 'red')
  const boxes = () => page.evaluate(() => ['a', 'next'].map((id) => JSON.stringify(document.getElementById(id)!.getBoundingClientRect())))
  const before = await boxes()
  expect((await page.locator('#a').boundingBox())!.height).toBe(100)
  // Whether it is there at any time, as somebody would see it.
  await page.evaluate(() => {
    const seen = ((window as any).seen = new Set<string>())
    const look = () => (seen.add(JSON.stringify(document.getElementById('next')!.getBoundingClientRect())), requestAnimationFrame(look))
    look()
    document.head.append(Object.assign(document.createElement('script'), { type: 'module', src: '/dist/optimized.js' }))
  })
  await expect.poll(() => page.locator('#a > img').evaluate((it) => getComputedStyle(it).visibility)).toBe('hidden')
  await moves(page, 'a')
  await shows(page, 'a', 'red')
  expect(await boxes()).toEqual(before)
  expect(await page.evaluate(() => [...(window as any).seen])).toEqual([before[1]])
})

test('files that were compiled long ago still play', async ({ page }) => {
  // It has shapes, lines, a gradient, a blur, an image and a slot. If this fails, raise FORMAT in packages/tiny/format.ts.
  const { wrong } = await open(page, `<bloddie-player id="a" src="/formats/${FORMAT}.bin" autoplay loop></bloddie-player>`)
  await shows(page, 'a', 'red')
  await moves(page, 'a')
  expect(wrong).toEqual([])
})

test('an element cannot change from one player to the other, and says so', async ({ page }) => {
  const { wrong } = await open(page, await tag('a', 'red.json'))
  await moves(page, 'a')
  const { src } = await get('blue.json')
  await page.locator('#a').evaluate((it, src) => it.setAttribute('src', src), src)
  await expect.poll(() => wrong.join()).toContain('Make a new <bloddie-player>')
  // Another one of its kind is fine.
  await open(page, await tag('a', 'red.json'))
  await moves(page, 'a')
  await page.locator('#a').evaluate((it, src) => it.setAttribute('src', src), (await optimize(Buffer.from(file([0, 0, 1])))).src)
  await shows(page, 'a', 'blue')
})

test('a second player says what to do', async ({ page }) => {
  const { wrong } = await open(page, '', '<script type="module" src="/dist/element.js"></script>' + PLAYER)
  await expect.poll(() => wrong).toEqual(['bloddie: This page has two players. Import "bloddie/optimized" first, as it plays everything.'])
  const first = await open(page, '', PLAYER + '<script type="module" src="/dist/plugins/element.js"></script>')
  await page.waitForLoadState('networkidle')
  expect(first.wrong).toEqual([])
})

test('it plays with the Content-Security-Policy that the docs name', async ({ page }) => {
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self' data:">`
  const { wrong } = await open(page, (await tag('a', 'red.json')) + (await tag('b', 'blue.json')), policy + PLAYER)
  for (const [id, what] of [['a', 'red'], ['b', 'blue']] as const) await moves(page, id).then(() => shows(page, id, what))
  expect(wrong).toEqual([])
})
