/** Pages with what `optimize()` gives, and the player for that: dist/optimized.js. */
import { expect, test, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { gunzipSync, inflateRawSync } from 'node:zlib'
import { bell, chime, door, glow, GREEN, marked, RED, slide } from '../../rive/test/make.ts'
import { FORMAT } from '../../tiny/format.ts'
import { markup } from '../src/markup.ts'
import { optimize, type OptimizeOptions } from '../src/optimize.ts'
import { photo } from './adapters.ts'
import { chirp, listen, sounding, tape, zip } from '../../player/test/chirp.ts'

const k = (value: unknown) => ({ a: 0, k: value })
const rect = (color: number[], line: object[] = []) => ({ ty: 4, ip: 0, op: 120, st: 0, ks: {}, shapes: [{ ty: 'rc', p: k([50, 50]), s: { a: 1, k: [{ t: 0, s: [40, 40], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 120, s: [90, 90] }] }, r: k(0) }, ...line, { ty: 'fl', c: k(color), o: k(100) }] })
const file = (color: number[], more: object[] = [], assets: object[] = []) => JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 120, w: 100, h: 100, assets, layers: [rect(color), ...more] })
/** An image that is not there cannot be compiled. */
const lacking = [[{ ty: 2, ip: 0, op: 120, st: 0, refId: 'gone', ks: {} }], [{ id: 'gone', w: 9, h: 9, u: '', p: 'gone.png' }]] as const
const files: Record<string, string | Uint8Array> = { 'door.riv': door(), 'red.json': file([1, 0, 0]), 'blue.json': file([0, 0, 1], ...(lacking as unknown as [object[], object[]])) }
const how = { autoplay: true, loop: true }
files['slide.riv'] = slide()
files['marked.riv'] = marked()
files['glow.riv'] = glow()
/** With a line around it, which the smallest player cannot draw. */
files['line.json'] = JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 120, w: 100, h: 100, layers: [rect([1, 0, 0], [{ ty: 'st', c: k([0, 0, 1]), o: k(100), w: k(4) }])] })
const get = (name: string, options?: OptimizeOptions) => optimize(Buffer.from(files[name]!), options)
/** The same in a page. */
const tag = async (id: string, name: string, attributes = {}, options?: OptimizeOptions) => markup(await get(name, options), { id, ...how, ...attributes })

const types: Record<string, string> = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' }
let server: Server
let base: string
let html = ''
/** What the server does to some files, by a part of their names: so many milliseconds before it answers, or other bytes, or `null` for none. */
let spoiled: Record<string, number | null | ((data: Buffer) => Buffer)> = {}
/** When each file of the player was asked for, and when it was all sent. */
let times: Record<string, [asked: number, sent: number]> = {}

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://x')
    const send = (status: number, type: string, data: string | Uint8Array) => void response.writeHead(status, { 'content-type': type }).end(data)
    if (pathname === '/') return send(200, 'text/html', html)
    if (pathname.startsWith('/formats/')) return send(200, 'application/octet-stream', readFileSync(new URL(`.${pathname}`, import.meta.url)))
    if (files[pathname.slice(1)]) return send(200, 'application/json', files[pathname.slice(1)]!)
    const path = new URL(`../../player${pathname}`, import.meta.url)
    if (pathname.startsWith('/dist/') && existsSync(path)) {
      const how = Object.entries(spoiled).find(([part]) => pathname.includes(part))?.[1]
      const data = readFileSync(path)
      const name = pathname.split('/').pop()!
      times[name] = [performance.now(), 0]
      if (how === null) return send(404, 'text/plain', '')
      return void setTimeout(() => {
        send(200, types[extname(pathname)] ?? 'text/plain', typeof how === 'function' ? how(data) : data)
        times[name]![1] = performance.now()
      }, typeof how === 'number' ? how : 0)
    }
    send(404, 'text/plain', '')
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
test.afterAll(() => server.close())
test.beforeEach(() => void ((spoiled = {}), (times = {})))
test.setTimeout(60_000)

// The compressed bytes determine the file name. Compare the player suffix,
// the unpacked animation and every other output, including stills, as-is.
function unpacked(result: Awaited<ReturnType<typeof optimize>>, saved: Record<string, string>) {
  if (result.player !== 'compiled' && result.player !== 'program') return { result, saved }
  const [picture = '', sound] = result.src.split('#sound=')
  const [url = '', marker] = picture.split('#')
  const inline = url.startsWith('data:')
  const encoded = inline ? url.split(',')[1]! : saved[url]!
  const animation = inflateRawSync(Buffer.from(encoded, 'base64'))
  const src = marker ?? (inline ? url.split(',')[0] : url.slice(url.indexOf('.')))
  delete saved[url]
  const raw = sound && Buffer.from(saved[sound]!, 'base64')
  const score = raw && raw[0] === 31 && raw[1] === 139 ? gunzipSync(raw) : raw
  if (sound) delete saved[sound]
  return { result: { ...result, src }, animation, score, saved }
}

test('browser and Node emit identical animations after unpacking', async ({ page }) => {
  await page.goto(base)
  files['photo.json'] = file([0, 0, 1], [...lacking[0]], [{ ...lacking[1][0], e: 1, p: `data:image/png;base64,${photo.toString('base64')}` }])
  const song = sounding()
  files['pcm.json'] = Buffer.from(JSON.stringify({ ...song, layers: [...song.layers, rect([1, 0, 0])] }))
  for (const name of ['hop.json', 'logo.json', 'drop.lottie', 'pcm.json', 'sea.riv', 'door.riv', 'slide.riv', 'blue.json', 'photo.json', 'linked.json']) {
    const linked = name === 'linked.json'
    const attributes = name === 'drop.lottie' || name === 'pcm.json' ? { ...how, render: 'compiled', sound: true } : how
    const data = Buffer.from(files[linked ? 'blue.json' : name] ?? readFileSync(new URL(`../../site/src/anim/${name}`, import.meta.url)))
    const saved: Record<string, string> = {}
    const expected = await optimize(data, { attributes, load: linked ? () => photo : undefined, put(name, data) {
      saved[name] = Buffer.from(data).toString('base64')
      return name
    } })
    const actual = await page.evaluate(async ({ bytes, attributes, image }) => {
      const path = '/dist/plugins/optimize.browser.js'
      const { optimize } = await import(path) as typeof import('../src/browser.ts')
      const saved: Record<string, string> = {}
      const read = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0))
      const progress: number[] = []
      const result = await optimize(read(bytes), { attributes, progress: share => progress.push(share), load: image ? () => read(image) : undefined, put(name, data) {
        saved[name] = btoa(Array.from(data, c => String.fromCharCode(c)).join(''))
        return name
      } })
      return { result, saved, progress }
    }, { bytes: data.toString('base64'), attributes, image: linked ? photo.toString('base64') : '' })
    expect(actual.progress.at(-1)).toBe(1)
    expect(actual.progress.every((share, i) => !i || share > actual.progress[i - 1]!)).toBe(true)
    if (name === 'drop.lottie') expect(actual.progress.length).toBeGreaterThan(10)
    expect(unpacked(actual.result, actual.saved), name).toEqual(unpacked(expected, saved))
  }
})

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
/** The base alone plays what has solid shapes. */
const SMALL = ['optimized.js', 'plugins/compiled/raster-images-slots.js', 'plugins/levels/base.wasm']
/** What a file that needs more adds to the base. */
const patch = (level: string) => [`plugins/levels/${level}.patch.wasm`, 'plugins/levels/patch.js']
const ENGINE = ['engine.wasm', 'optimized.js', 'original.wasm', 'worker.js']

test('a machine action changes a solid color theme on the current frame', async ({ page }) => {
  const picture = JSON.parse(file([1, 0, 0]))
  picture.slots = { ink: { p: k([1, 0, 0, 1]) } }
  picture.layers[0].shapes[1].c.sid = 'ink'
  const archive = zip({
    'manifest.json': JSON.stringify({ version: '2', animations: [{ id: 'dot' }], stateMachines: [{ id: 'paint' }], themes: [{ id: 'night' }] }),
    'a/dot.json': JSON.stringify(picture),
    't/night.json': JSON.stringify({ rules: [{ id: 'ink', type: 'Color', value: [0, 0, 1, 1] }] }),
    's/paint.json': JSON.stringify({ initial: 'day', inputs: [{ type: 'Event', name: 'change' }], states: [
      { type: 'PlaybackState', name: 'day', animation: '', autoplay: false, transitions: [{ type: 'Transition', toState: 'night', guards: [{ type: 'Event', inputName: 'change' }] }] },
      { type: 'PlaybackState', name: 'night', animation: '', autoplay: false, entryActions: [{ type: 'SetTheme', themeId: 'night' }] },
    ] }),
  })
  const result = await optimize(archive, { attributes: { 'state-machine': 'paint' } })
  expect(result.player).toBe('compiled')
  const { wrong } = await open(page, markup(result, { id: 'dot' }))
  await shows(page, 'dot', 'red')
  await page.locator('#dot').evaluate((it: any) => it.player.stateMachineFireEvent('change'))
  await shows(page, 'dot', 'blue')
  expect(wrong).toEqual([])
})

function singingMachine() {
  const song = sounding()
  const jump = (toState: string, inputName: string) => ({ type: 'Transition', toState, guards: [{ type: 'Event', inputName }] })
  const archive = zip({
    'manifest.json': JSON.stringify({ version: '2', animations: [{ id: 'song' }], stateMachines: [{ id: 'm' }] }),
    'a/song.json': JSON.stringify({ ...song, markers: [{ cm: 'high', tm: 120, dr: 120 }], layers: [...song.layers, rect([1, 0, 0])] }),
    's/m.json': JSON.stringify({ initial: 'hold', inputs: ['go', 'stop'].map(name => ({ type: 'Event', name })), states: [
      { type: 'PlaybackState', name: 'hold', animation: '', autoplay: false, transitions: [jump('play', 'go')] },
      { type: 'PlaybackState', name: 'play', animation: '', segment: 'high', autoplay: true, loop: true, transitions: [jump('hold', 'stop')] },
    ] }),
  })
  return optimize(archive, { attributes: { 'state-machine': 'm', sound: true }, put(name, data) { files[name] = data; return '/' + name } })
}

test('compiled dotLottie and Rive machines play independent sounds on one page', async ({ page }) => {
  const song = await singingMachine()
  const door = await optimize(bell(chirp(1)), { attributes: { sound: true }, put(name, data) { files[name] = data; return '/' + name } })
  expect(song.src).toContain('-acts.bin#sound=')
  expect(door).toMatchObject({ player: 'program', sound: true })
  await page.addInitScript(tape)
  const { asked, wrong } = await open(page, markup(song, { id: 'song', sound: true }) + markup(door, { id: 'door', sound: true }))
  const fire = (name: string) => page.locator('#song').evaluate((it: any, name) => it.player.stateMachineFireEvent(name), name)
  await expect.poll(() => page.evaluate(() => ['song', 'door'].every(id => !!(document.getElementById(id) as any).player?.info))).toBe(true)
  await page.locator('#song').click()
  await fire('go')
  await expect.poll(() => page.evaluate(() => window.given.open)).toBeGreaterThan(0)
  const before = await page.evaluate(() => window.given.all)
  await page.locator('#door').click()
  await expect.poll(() => page.evaluate(() => window.given.all)).toBeGreaterThan(before)
  await fire('stop')
  await expect.poll(() => page.evaluate(() => window.given.open)).toBe(0)
  expect(asked.some(url => url.endsWith('/raster-acts-sound.js'))).toBe(true)
  expect(asked.some(url => /\/riv\/acts[^/]*-sound\.js$/.test(url))).toBe(true)
  expect(wrong).toEqual([])
})

test('a compiled machine starts its sound at the chosen marker and silences it on hold', async ({ page }) => {
  const result = await singingMachine()
  expect(result).toMatchObject({ player: 'compiled', sound: true })
  expect(result.src).toContain('-acts.bin#sound=')
  await page.addInitScript(listen)
  const { asked, wrong } = await open(page, markup(result, { id: 'song', sound: true }))
  const fire = (name: string) => page.locator('#song').evaluate((it: any, name) => it.player.stateMachineFireEvent(name), name)
  await page.locator('#song').click()
  await expect.poll(() => asked.some(url => url.endsWith('/rig.wasm'))).toBe(true)
  await fire('go')
  await expect.poll(() => page.evaluate(() => window.heard().pitch)).toBeGreaterThan(1150)
  await fire('stop')
  const silent = () => expect.poll(() => page.evaluate(() => window.heard().level), { intervals: [20], timeout: 1000 }).toBe(0)
  await silent()
  await fire('go')
  await expect.poll(() => page.evaluate(() => window.heard().pitch)).toBeGreaterThan(1150)
  await page.locator('#song').evaluate((it: any) => it.player.stop())
  await silent()
  expect(asked.some((url) => url.includes('engine.wasm'))).toBe(false)
  expect(wrong).toEqual([])
})

for (const path of ['inline', 'embedded', 'beside', 'root', 'archive']) test(`compiled sound starts on demand, ${path}`, async ({ page }) => {
  const song = sounding(path === 'embedded' ? undefined : path === 'root' || path === 'inline' ? '/chirp.wav' : 'chirp.wav')
  const json = JSON.stringify({ ...song, layers: [...song.layers, rect([1, 0, 0])] })
  const source = path === 'archive' ? zip({
    'manifest.json': JSON.stringify({ version: '2', animations: [{ id: 'song' }] }),
    'a/song.json': json,
    'u/chirp.wav': chirp(),
  }) : Buffer.from(json)
  files['chirp.wav'] = chirp()
  const result = await optimize(source, {
    attributes: { sound: true, ...how },
    load: (name) => Buffer.from(files[name]!),
    put: path === 'inline' ? undefined : (name, data) => {
      files[name] = data
      return `/${name}`
    },
  })
  expect(result).toMatchObject({ player: 'compiled', sound: true })
  if (path === 'inline') expect(result.src).toContain('#sound=data:')
  else expect(result.src.length).toBeLessThan(4000)
  await page.addInitScript(listen)
  const { asked, wrong } = await open(page, markup(result, { id: 'song', ...how }))
  await moves(page, 'song')
  expect(asked.some((url) => url.endsWith('.score'))).toBe(false)
  await page.locator('#song').click()
  await page.evaluate(() => (document.querySelector('bloddie-player') as any).player.set({ sound: true, volume: 0.5 }))
  await expect.poll(() => page.evaluate(() => window.heard().level)).toBeGreaterThan(0.1)
  expect(asked.some((url) => url.includes('engine.wasm'))).toBe(false)
  await page.evaluate(() => (document.querySelector('bloddie-player') as any).player.set({ volume: 0 }))
  await expect.poll(() => page.evaluate(() => window.heard().level)).toBe(0)
  expect(wrong).toEqual([])
})

test('a paused compiled image gets sharper on growth and releases the larger size on shrink', async ({ page }) => {
  const uri = `data:image/png;base64,${photo.toString('base64')}`
  files['resize.json'] = JSON.stringify({ w: 300, h: 300, fr: 30, ip: 0, op: 30, v: '5.9.0',
    layers: [{ ty: 2, ip: 0, op: 30, st: 0, ks: {}, refId: 'image' }],
    assets: [{ id: 'image', w: 300, h: 300, e: 1, p: uri }] })
  const built = await get('resize.json', { attributes: { render: 'compiled' } })
  expect(built.player).toBe('compiled')
  spoiled = { 'raster-images-slots.js': data => Buffer.concat([data, Buffer.from(`
    ;{
      const prototype = OffscreenCanvasRenderingContext2D.prototype
      const draw = prototype.drawImage
      const sizes = new BroadcastChannel('sizes')
      prototype.drawImage = function(image, ...args) {
        sizes.postMessage(image.width)
        return draw.call(this, image, ...args)
      }
    }`)]) }
  await page.addInitScript(() => new BroadcastChannel('sizes').onmessage = ({ data }) => document.title = String(data))
  const { wrong } = await open(page, markup(built, { id: 'resize', style: 'width:100px;height:100px' }))
  for (const [side, pixels] of [[100, 150], [240, 300], [50, 75]] as const) {
    await page.locator('#resize').evaluate((it, size) => { it.style.width = it.style.height = `${size}px` }, side)
    await expect(page).toHaveTitle(`${pixels}`, { timeout: 15_000 })
  }
  expect(wrong).toEqual([])
})

for (const kind of ['program', 'compiled'] as const) test(`Rive ${kind}: sound waits for opt-in and follows the volume`, async ({ page }) => {
  const source = kind === 'program' ? bell(chirp(1)) : chime(chirp(1))
  const result = await optimize(source, {
    attributes: { ...how, sound: true },
    put(name, data) { files[name] = data; return `/${name}` },
  })
  expect(result).toMatchObject({ player: kind, sound: true })
  await page.addInitScript(listen)
  const { asked, wrong } = await open(page, markup(result, { id: 'bell', ...how }))
  const node = page.locator('#bell')
  await expect.poll(() => node.evaluate((it: any) => !!it.player?.info)).toBe(true)
  expect(asked.some(url => url.endsWith('.score'))).toBe(false)
  await node.evaluate((it: any) => it.player.set({ sound: true, volume: 0.5 }))
  await node.click()
  await expect.poll(() => page.evaluate(() => window.heard().level)).toBeGreaterThan(0.05)
  await node.evaluate((it: any) => it.player.set({ volume: 0 }))
  await expect.poll(() => page.evaluate(() => window.heard().level)).toBe(0)
  expect(wrong).toEqual([])
})

test('a Rive timeline stays silent in CSS and repeats its sound when compiled', async ({ page }) => {
  const source = chime(chirp(0.1))
  const silent = await optimize(source, { attributes: { ...how, render: 'css' } })
  expect(silent.player).toBe('css')
  expect(silent.sound).toBeFalsy()
  const result = await optimize(source, { attributes: { ...how, sound: true } })
  expect(result.player).toBe('compiled')
  await page.addInitScript(tape)
  const { wrong } = await open(page, markup(result, { id: 'bell', ...how, sound: true }))
  await page.locator('#bell').click()
  await expect.poll(() => page.evaluate(() => window.given.all)).toBeGreaterThan(1)
  expect(wrong).toEqual([])
})

test('a .riv loop uses the same worker as a compiled Lottie animation', async ({ page }) => {
  const { wrong, dist } = await open(page, await tag('a', 'slide.riv'))
  await moves(page, 'a')
  expect([wrong, dist()]).toEqual([[], SMALL])
})

test('a watermark uses its own raster player without a patch', async ({ page }) => {
  const { wrong, dist } = await open(page, await tag('a', 'marked.riv'))
  await expect.poll(() => color(page, 'a')).toBe(GREEN.join())
  expect(dist().filter(name => name.endsWith('.wasm'))).toEqual(['plugins/riv/acts-shapes-mark.wasm'])
  expect(wrong).toEqual([])
})

test('a click opens the door with only its core player', async ({ page }) => {
  const { wrong, dist } = await open(page, await tag('a', 'door.riv'))
  await expect(page.locator('#a > img')).toHaveCSS('visibility', 'hidden')
  await expect.poll(() => color(page, 'a')).toBe(RED.join())
  await page.locator('#a').click()
  await expect.poll(() => color(page, 'a')).toBe(GREEN.join())
  expect([wrong, dist()]).toEqual([[], ['interact.js', 'optimized.js', ...patch('acts-lines'), 'plugins/levels/base.wasm', 'plugins/riv/acts.js'].sort()])
})

test('a program below a Lottie loop waits until it comes near', async ({ page }) => {
  const { wrong, dist } = await open(page, (await tag('a', 'red.json')) + '<div style="height:3000px"></div>' + (await tag('b', 'door.riv')))
  await moves(page, 'a')
  expect(dist()).toEqual(SMALL)
  await page.locator('#b').scrollIntoViewIfNeeded()
  await expect(page.locator('#b > img')).toHaveCSS('visibility', 'hidden')
  await page.locator('#b').click()
  await expect.poll(() => color(page, 'b')).toBe(GREEN.join())
  expect(wrong).toEqual([])
})

test('near programs with different builds share the larger player instead of loading two patches', async ({ page }) => {
  const { wrong, dist } = await open(page, (await tag('a', 'door.riv')) + (await tag('b', 'glow.riv')))
  for (const id of ['a', 'b']) {
    await expect(page.locator(`#${id} > img`)).toHaveCSS('visibility', 'hidden')
    await page.locator(`#${id}`).click()
    await expect.poll(() => color(page, id)).toBe(GREEN.join())
  }
  expect(dist().filter((name) => name.endsWith('.wasm'))).toEqual(['plugins/levels/acts-full.patch.wasm', 'plugins/levels/base.wasm'])
  expect(page.workers()).toHaveLength(1)
  expect(wrong).toEqual([])
})

test('a compiled animation plays without the engine', async ({ page }) => {
  const { wrong, dist } = await open(page, await tag('a', 'red.json'))
  await shows(page, 'a', 'red')
  await moves(page, 'a')
  expect([wrong, dist()]).toEqual([[], SMALL])
})

test('a file that needs more than the base gets one patch when it comes near, and retires the base worker once offscreen', async ({ page }) => {
  const { wrong, asked, dist } = await open(page, (await tag('a', 'red.json')) + '<div style="height:3000px"></div>' + (await tag('b', 'line.json')))
  await moves(page, 'a')
  expect(dist()).toEqual(SMALL)
  await page.locator('#b').scrollIntoViewIfNeeded()
  await moves(page, 'b')
  await shows(page, 'b', 'red')
  // #a is now 3000px offscreen, so the base worker is retired and #a switches to the master lines worker.
  await expect.poll(() => page.workers().length).toBe(1)
  await page.locator('#a').scrollIntoViewIfNeeded()
  await moves(page, 'a')
  await shows(page, 'a', 'red')
  expect(page.workers()).toHaveLength(1)
  expect([wrong, dist()]).toEqual([[], [...SMALL, ...patch('lines')].sort()])
  expect(asked.filter((url) => url.endsWith('base.wasm')).length).toBe(1)
})

test('a patch waits for the base only where something plays with the base alone', async ({ page }) => {
  spoiled = { 'base.wasm': 500 }
  await open(page, (await tag('a', 'red.json')) + (await tag('b', 'door.riv')))
  await moves(page, 'a')
  await expect.poll(() => color(page, 'b')).toBe(RED.join())
  expect(times['acts-lines.patch.wasm']![0]).toBeGreaterThan(times['base.wasm']![1])
  times = {}
  await open(page, await tag('b', 'line.json'))
  await moves(page, 'b')
  expect(times['lines.patch.wasm']![0]).toBeLessThan(times['base.wasm']![1])
  expect(times['patch.js']![0]).toBeLessThan(times['base.wasm']![1])
})

test('a file plays with a larger player that the page has already, instead of one more', async ({ page }) => {
  const { wrong, dist } = await open(page, (await tag('b', 'line.json')) + '<div style="height:3000px"></div>' + (await tag('a', 'red.json')))
  await moves(page, 'b')
  await page.locator('#a').scrollIntoViewIfNeeded()
  await moves(page, 'a')
  await shows(page, 'a', 'red')
  expect([wrong, dist(), await page.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => name.endsWith('raster-images-slots.js')).length)]).toEqual([[], [...SMALL, ...patch('lines')].sort(), 1])
})

for (const [what, how] of [['does not arrive', null], ['is for another base', (data: Buffer) => Buffer.concat([data.subarray(0, 4), Buffer.from([1, 2, 3, 4]), data.subarray(8)])], ['is cut off', (data: Buffer) => data.subarray(0, data.length >> 1)]] as const)
  test(`a patch that ${what} gives the finished build, and the console says so once`, async ({ page }) => {
    spoiled = { '.patch.wasm': how }
    const warned: string[] = []
    page.on('console', (message) => message.type() === 'warning' && warned.push(message.text()))
    const { wrong, dist } = await open(page, (await tag('a', 'red.json')) + (await tag('b', 'line.json')) + (await tag('c', 'door.riv')))
    for (const id of ['a', 'b']) await moves(page, id).then(() => shows(page, id, 'red'))
    await page.locator('#c').click()
    await expect.poll(() => color(page, 'c')).toBe(GREEN.join())
    expect(wrong.filter((text) => !/404/.test(text))).toEqual([])
    expect(warned.filter((text) => text.startsWith('bloddie:')).length).toBe(1)
    expect(dist().filter((name) => name.endsWith('.wasm') && !name.includes('.patch.'))).toEqual(['plugins/compiled/all-slots.wasm', 'plugins/levels/base.wasm', 'plugins/riv/acts-full.wasm'])
  })

test('one for the engine gets that, and nothing else', async ({ page, browserName }) => {
  const { wrong, dist } = await open(page, await tag('a', 'blue.json'))
  await shows(page, 'a', 'blue')
  await moves(page, 'a')
  const seen = dist().filter(name => !(browserName === 'webkit' && name === 'clock.js'))
  expect([wrong, seen]).toEqual([[], ENGINE])
})

test('CSS moves without a player', async ({ page }) => {
  const { wrong, asked } = await open(page, await tag('a', 'red.json', {}, { attributes: how }), '')
  await shows(page, 'a', 'red')
  await expect.poll(() => page.locator('#a').evaluate((it) => it.getAnimations({ subtree: true }).some(({ currentTime }) => Number(currentTime) > 0))).toBe(true)
  expect([wrong, asked.filter((url) => !/favicon/.test(url))]).toEqual([[], ['/']])
})

test('all kinds share a page, also with files that nothing was done to', async ({ page, browserName }) => {
  const { wrong, dist } = await open(page, (await tag('a', 'red.json')) + (await tag('b', 'blue.json')) + (await tag('c', 'red.json', {}, { attributes: how })) + '<bloddie-player id="d" src="/blue.json" autoplay loop></bloddie-player>')
  for (const [id, what] of [['a', 'red'], ['b', 'blue'], ['c', 'red'], ['d', 'blue']] as const) await shows(page, id, what)
  for (const id of ['a', 'b', 'd']) await moves(page, id)
  // Firefox omits dynamic worker imports from page requests. The server sees them.
  expect(times['film.js']).toBeDefined()
  const seen = dist().filter(name => name !== 'film.js' && !(browserName === 'webkit' && name === 'clock.js'))
  expect([wrong, seen]).toEqual([[], [...ENGINE, 'film.wasm'].sort()])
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

test('an element can change from a compiled file to one for the engine, and back', async ({ page }) => {
  const { wrong } = await open(page, await tag('a', 'red.json'))
  await shows(page, 'a', 'red')
  const change = async (json: string) => {
    const { src } = await optimize(Buffer.from(json))
    await page.locator('#a').evaluate((it, src) => it.setAttribute('src', src), src)
  }
  for (const [next, what] of [[files['blue.json'] as string, 'blue'], [file([1, 0, 0]), 'red'], [file([0, 0, 1]), 'blue']] as const) {
    await change(next)
    await shows(page, 'a', what)
    await moves(page, 'a')
  }
  expect(wrong).toEqual([])
  expect(await page.locator('#a').evaluate((it) => it.shadowRoot!.querySelectorAll('canvas').length)).toBe(1)
})

const RIV = '<script type="module" src="/dist/riv.js"></script>'
for (const [name, other] of [['bloddie/element', '<script type="module" src="/dist/element.js"></script>'], ['bloddie/riv', RIV], ['the element of a plugin', '<script type="module" src="/dist/plugins/element.js"></script>']])
  for (const first of [true, false])
    test(`it joins ${name} that comes ${first ? 'first' : 'later'}`, async ({ page }) => {
      const rivs = other === RIV
      const { wrong, dist } = await open(page, `${await tag('a', 'red.json')}${await tag('b', 'blue.json')}<bloddie-player id="c" src="/blue.json" autoplay loop></bloddie-player>${rivs ? '<bloddie-player id="door" src="/door.riv" width="100" height="100"></bloddie-player>' : ''}`, first ? other + PLAYER : PLAYER + other)
      for (const [id, what] of [['a', 'red'], ['b', 'blue'], ['c', 'blue']] as const) await moves(page, id).then(() => shows(page, id, what))
      if (rivs) await expect.poll(() => page.locator('#door').evaluate((it: any) => !!it.player.info)).toBe(true)
      expect(wrong).toEqual([])
      expect(times['film.js']).toBeDefined()
      expect(dist()).toEqual(expect.arrayContaining([...ENGINE, 'film.wasm']))
      expect(page.workers()).toHaveLength(rivs ? 2 : 1)
      if (!rivs) return
      // Each has a canvas to itself, whatever came before.
      const { src } = await get('red.json')
      for (const [next, what] of [[src, 'red'], ['/blue.json', 'blue'], ['/door.riv', ''], [src, 'red']] as const) {
        // A reused canvas can still show the previous animation's last frame.
        // Wait for this player, then check its pixels before swapping again.
        await page.locator('#c').evaluate((it, src) => new Promise<void>((done, fail) => {
          it.setAttribute('src', src)
          const player = (it as HTMLElementTagNameMap['bloddie-player']).player!
          player.on('ready', () => done())
          player.on('error', fail)
        }), next)
        if (what) await shows(page, 'c', what)
        else await expect.poll(() => color(page, 'c')).toBe(RED.join())
      }
      expect(wrong).toEqual([])
    })

test('it plays with the Content-Security-Policy that the docs name', async ({ page }) => {
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self' data:">`
  const { wrong } = await open(page, (await tag('a', 'red.json')) + (await tag('b', 'blue.json')), policy + PLAYER)
  for (const [id, what] of [['a', 'red'], ['b', 'blue']] as const) await moves(page, id).then(() => shows(page, id, what))
  expect(wrong).toEqual([])
})

test('the counters are of all workers together', async ({ page }) => {
  await open(page, `${await tag('a', 'red.json')}<bloddie-player id="b" src="/blue.json" autoplay loop></bloddie-player>`, `${PLAYER}<script type="module">import { stats } from '/dist/optimized.js'\nwindow.count = stats</script>`)
  for (const id of ['a', 'b']) await moves(page, id)
  await expect.poll(() => page.evaluate(() => (window as any).count())).toMatchObject({ loaded: 2, playing: 2, visible: 2 })
})

test('whoever takes another player from "bloddie" hears what to import, once', async ({ page }) => {
  const said: string[] = []
  page.on('console', (message) => message.type() === 'warning' && /bloddie/.test(message.text()) && said.push(message.text()))
  const TELLS = 'bloddie: This page has a second player. Import Player, configure and stats from "bloddie/optimized", not from "bloddie".'
  const use = (what: string) => `<script type="module">import { Player, configure } from '/dist/index.js'\n${what}</script>`
  const PLAYS = `document.querySelectorAll('canvas').forEach((it) => new Player(it, { src: '/blue.json' }))`
  for (const [scripts, times] of [[PLAYER + use(PLAYS), 1], [use('configure({})') + PLAYER, 1], [PLAYER + use(''), 0], [use(PLAYS), 0]] as const) {
    said.length = 0
    await open(page, `<canvas></canvas><canvas></canvas>${await tag('a', 'red.json')}`, scripts)
    if (scripts.includes(PLAYER)) await moves(page, 'a')
    await page.waitForTimeout(100)
    expect(said).toEqual(Array(times).fill(TELLS))
  }
})
