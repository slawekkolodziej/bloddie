/** Compiled files with a state machine: a page of a build plays them as the engine does, and loads what that takes when they come near. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
import { chirp, listen, tape, zip } from '../../player/test/chirp.ts'
import { bell } from '../../rive/test/make.ts'
import { adapters } from './adapters.ts'
import type { Case } from './cases.ts'
import { kinds, watch } from './page.ts'
import { serve } from './serve.ts'

/** A box of 40 on the left that goes to the right within 60 frames, with a marker at each end. */
const strip = {
  v: '5.7.0', fr: 100, ip: 0, op: 61, w: 100, h: 100, assets: [], markers: [{ cm: 'rest', tm: 0, dr: 10 }, { cm: 'far', tm: 50, dr: 11 }],
  layers: [{ ty: 1, nm: 'box', ind: 1, ip: 0, op: 61, st: 0, sw: 40, sh: 40, sc: '#ff0000', ks: { p: { a: 1, k: [{ t: 0, s: [20, 50, 0], e: [80, 50, 0], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 60, s: [80, 50, 0] }] }, a: { a: 0, k: [20, 20, 0] } } }],
}
const when = (toState: string, compareTo: boolean, more = {}) => ({ type: 'Transition', toState, guards: [{ type: 'Boolean', inputName: 'on', conditionType: 'Equal', compareTo }], ...more })
/** A click on the box sends it to the other side, and the event `back` brings it home. */
const machine = (blend = {}) => ({
  initial: 'a',
  states: [
    { type: 'PlaybackState', name: 'a', animation: '', segment: 'rest', transitions: [when('b', true, blend)] },
    { type: 'PlaybackState', name: 'b', animation: '', segment: 'far', autoplay: true, entryActions: [{ type: 'FireCustomEvent', value: 'there' }], transitions: [when('a', false), { type: 'Transition', toState: 'a', guards: [{ type: 'Event', inputName: 'back' }] }] },
  ],
  inputs: [{ type: 'Boolean', name: 'on', value: false }, { type: 'Event', name: 'back' }],
  interactions: [{ type: 'Click', layerName: 'box', actions: [{ type: 'Toggle', inputName: 'on' }] }],
})
const archive = (it: object, initial = {}) => zip({ 'manifest.json': JSON.stringify({ version: '2', animations: [{ id: 'one' }], stateMachines: [{ id: 'm' }], ...initial }), 'a/one.json': JSON.stringify(strip), 's/m.json': JSON.stringify(it) })

const script = `const it = document.getElementById('switch')
window.said = []
for (const type of ['stateMachineStart', 'stateMachineStop', 'stateMachineTransition', 'stateMachineStateEntered', 'stateMachineStateExit', 'stateMachineCustomEvent', 'stateMachineInputFired', 'stateMachineBooleanInputValueChange', 'stateMachineError']) it.addEventListener(type, ({ detail }) => said.push([type.slice(12), ...Object.values(detail ?? {})]))
it.addEventListener('frame', ({ detail }) => (window.at = detail))`
const tag = (file: string, becomes: 'compiled' | 'engine', attributes = {}) => ({ file, becomes, attributes: { id: 'switch', style: 'width:200px;display:block', ...attributes } })
const line = { file: 'line', becomes: 'compiled' as const, attributes: { id: 'line', autoplay: '', loop: '', style: 'width:200px' } }
const pages: Record<string, Case> = {
  red: { script, items: [tag('red.lottie', 'compiled', { 'state-machine': 'red', sound: '' })] },
  duet: { script, items: [tag('red.lottie', 'compiled', { 'state-machine': 'red', sound: '' }), tag('blend.lottie', 'engine', { id: 'blend', 'state-machine': 'm' })] },
  live: { script, items: [tag('red.lottie', 'engine', { 'state-machine': 'red', sound: '', render: 'engine' })] },
  acted: { script, items: [tag('switch.lottie', 'compiled', { 'state-machine': 'm' }), line] },
  timed: { script, items: [tag('timer.lottie', 'compiled', { 'state-machine': 'm' })] },
  link: { script, items: [tag('link.lottie', 'compiled', { 'state-machine': 'm', 'open-urls': 'example.org' })] },
  // The file says that it has one, and it is a long way down.
  far: { script, items: [line, tag('starts.lottie', 'compiled', { style: 'width:200px;display:block;margin-top:5000px' })] },
  both: { script, items: [tag('switch.lottie', 'compiled', { 'state-machine': 'm' }), tag('blend.lottie', 'engine', { id: 'blend', 'state-machine': 'm' })] },
  // Only the engine blends.
  blend: { script, items: [tag('blend.lottie', 'engine', { 'state-machine': 'm' }), line] },
}


test('an explicit compiled import plays beside an original from a later chunk', async ({ page }) => {
  const adapter = adapters.vite!({ pair: {
    items: [],
    script: `import { markup } from 'MARKUP'
import line from './line.json?bloddie&render=raster'
document.body.insertAdjacentHTML('beforeend', markup(line, { id: 'line', style: 'display:block;width:100px' }))
import('./later.js')`,
    modules: { later: `import { markup } from 'MARKUP'
import orbit from './orbit.json?bloddie&render=engine'
document.body.insertAdjacentHTML('beforeend', markup(orbit, { id: 'orbit', style: 'display:block;width:100px' }))` },
  } }, 'linked-chunk')
  const host = await serve((await adapter.build()).folder)
  const { wrong, asked } = watch(page)
  try {
    await page.goto(host.url + adapter.path('pair'))
    await expect.poll(() => kinds(page)).toEqual([['line', 'compiled'], ['orbit', 'engine']])
    expect(page.workers()).toHaveLength(1)
    for (const part of ['engine', 'original', 'lines']) expect(asked.filter(url => url.includes(`/${part}-`) && url.endsWith('.wasm'))).toHaveLength(1)
    expect(wrong).toEqual([])
  } finally {
    host.close()
  }
})

for (const [name, make] of Object.entries(adapters)) test(`${name}: a machine on an imported file and a tag beside a Rive program`, async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium' || name === 'webpack-html')
  test.setTimeout(90_000)
  const adapter = make({ mixed: {
    items: [tag('starts.lottie', 'compiled'), { file: 'door.riv', becomes: 'riv', attributes: { id: 'door', style: 'width:100px;display:block' } }],
    script: `import item from './switch.lottie?bloddie&state-machine=m'
import off from './switch.lottie?bloddie&state-machine=false'
import { markup } from 'MARKUP'
if (item.src === off.src) throw new Error('machine selections share a URL')
document.body.insertAdjacentHTML('beforeend', markup(item, { id: 'imported', style: 'display:block;width:100px' }))`,
  } }, `mixed-${name}`)
  writeFileSync(`${adapter.files}switch.lottie`, archive(machine()))
  writeFileSync(`${adapter.files}starts.lottie`, archive(machine(), { initial: { stateMachine: 'm' } }))
  const { folder } = await adapter.build()
  const host = await serve(folder)
  const { wrong, asked } = watch(page)
  try {
    await page.goto(host.url + adapter.path('mixed'))
    await expect.poll(async () => wrong.length ? wrong : kinds(page), { timeout: 8000, message: name }).toEqual([['switch', 'compiled'], ['door', 'riv'], ['imported', 'compiled']])
    if (!['webpack', 'rspack', 'rsbuild'].includes(name)) await expect.poll(() => asked.some(url => /machine.*\.wasm/.test(url))).toBe(true)
    for (const id of ['switch', 'imported']) {
      await page.locator('#' + id).evaluate((it: any) => {
        it.addEventListener('stateMachineStateEntered', (e: CustomEvent) => it.dataset.state = e.detail.state)
        it.player.stateMachineSetInput('on', true)
      })
      await expect(page.locator('#' + id)).toHaveAttribute('data-state', 'b')
    }
    expect(wrong).toEqual([])
  } finally { host.close() }
})

for (const [name, make] of Object.entries(adapters)) test(`${name}: compiled dotLottie and Rive tags each play their own sound`, async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  test.setTimeout(90_000)
  const adapter = make({ duet: { items: [
    tag('red.lottie', 'compiled', { 'state-machine': 'red', sound: '' }),
    { file: 'bell.riv', becomes: 'riv', attributes: { id: 'bell', sound: '', style: 'width:200px;display:block' } },
  ] } }, `duet-${name}`)
  writeFileSync(`${adapter.files}red.lottie`, readFileSync(new URL('../../site/src/anim/red.lottie', import.meta.url)))
  writeFileSync(`${adapter.files}bell.riv`, bell(chirp(1)))
  const host = await serve((await adapter.build()).folder)
  const { wrong } = watch(page)
  try {
    await page.addInitScript(tape)
    await page.goto(host.url + adapter.path('duet'))
    await expect.poll(() => kinds(page)).toEqual([['switch', 'compiled'], ['bell', 'riv']])
    await page.locator('#bell').click()
    await expect.poll(() => page.evaluate(() => window.given.all)).toBe(1)
    await page.locator('#switch').evaluate((it: any) => {
      it.player.stateMachineSetInput('here', true)
      it.player.stateMachineSetInput('note', 6)
      it.player.stateMachineFireEvent('hit')
    })
    await expect.poll(() => page.evaluate(() => window.given.all)).toBeGreaterThan(1)
    expect(wrong).toEqual([])
  } finally { host.close() }
})

test('a separate script steers the machine from the manifest', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  const adapter = adapters.vite!({ steered: { items: [], script: `import item from './starts.lottie?bloddie'
import { markup } from 'MARKUP'
import { steer } from './steer.js'
document.body.insertAdjacentHTML('beforeend', markup(item, { id: 'switch', style: 'display:block;width:100px' }))
${script}
it.addEventListener('stateMachineStart', () => steer(it.player))` } }, 'steered')
  writeFileSync(`${adapter.files}steer.js`, `export function steer(player) { player.stateMachineSetInput('on', true) }`)
  writeFileSync(`${adapter.files}starts.lottie`, archive(machine(), { initial: { stateMachine: 'm' } }))
  const { folder } = await adapter.build()
  const host = await serve(folder)
  try {
    await page.goto(host.url + adapter.path('steered'))
    await expect.poll(() => kinds(page)).toEqual([['switch', 'compiled']])
    await expect.poll(() => page.evaluate(() => (window as any).said)).toContainEqual(['StateEntered', 'b'])
  } finally { host.close() }
})

test('a script can choose a machine at runtime beside a compiled tag', async ({ page }) => {
  const adapter = adapters.vite!({ choose: { items: [line], script: `import item from './choose.lottie?bloddie'
import { markup } from 'MARKUP'
document.body.insertAdjacentHTML('beforeend', markup(item, { id: 'switch', style: 'display:block;width:100px' }))
${script}
it.addEventListener('ready', () => it.player.stateMachineStart('m'), { once: true })` } }, 'choose-machine')
  writeFileSync(`${adapter.files}choose.lottie`, archive(machine()))
  const { folder, said } = await adapter.build()
  expect(said).toMatch(/choose\.lottie: engine, .*a state machine/)
  const host = await serve(folder)
  try {
    await page.goto(host.url + adapter.path('choose'))
    await expect.poll(() => kinds(page)).toEqual([['line', 'compiled'], ['switch', 'engine']])
    await expect.poll(() => page.evaluate(() => (window as any).said)).toContainEqual(['StateEntered', 'a'])
    expect(page.workers()).toHaveLength(1)
  } finally { host.close() }
})

test('a named import starts its machine when a blend requires the engine', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  const adapter = adapters.vite!({ fallback: { items: [], script: `import item from './blend.lottie?bloddie&state-machine=m'
import { markup } from 'MARKUP'
document.body.insertAdjacentHTML('beforeend', markup(item, { id: 'switch', style: 'display:block;width:100px' }))
${script}` } }, 'named-fallback')
  writeFileSync(`${adapter.files}blend.lottie`, archive(machine({ type: 'Tweened', duration: 0.2, easing: [0, 0, 1, 1] })))
  const { folder } = await adapter.build()
  const host = await serve(folder)
  try {
    await page.goto(host.url + adapter.path('fallback'))
    await expect.poll(() => kinds(page)).toEqual([['switch', 'engine']])
    await expect.poll(() => page.evaluate(() => (window as any).said)).toContainEqual(['StateEntered', 'a'])
  } finally { host.close() }
})

test('the development server serves the rules for a compiled import', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  const adapter = adapters.vite!({ dev: { items: [], script: `import item from './switch.lottie?bloddie&state-machine=m&render=raster'
import { markup } from 'MARKUP'
document.body.innerHTML += markup(item, { id: 'switch', style: 'display:block;width:100px' })
${script}` } }, 'dev-machine')
  writeFileSync(`${adapter.files}switch.lottie`, archive(machine()))
  const host = await adapter.dev()
  try {
    await page.goto(host.url + adapter.path('dev'))
    await expect.poll(() => kinds(page)).toEqual([['switch', 'compiled']])
    await expect.poll(() => page.evaluate(() => (window as any).said)).toContainEqual(['StateEntered', 'a'])
  } finally { await host.close() }
})

test.describe('Vite pages', () => {
// One build for all of them.
test.describe.configure({ mode: 'serial' })

let folder: string
let said: string
let site: Awaited<ReturnType<typeof serve>>
test.beforeAll(async ({ browserName }) => {
  const adapter = adapters.vite!(pages, `acts-${browserName}`)
  writeFileSync(`${adapter.files}red.lottie`, readFileSync(new URL('../../site/src/anim/red.lottie', import.meta.url)))
  const timer = machine()
  Object.assign(timer.states[0]!, { transitions: [{ type: 'Transition', toState: 'b', guards: [{ type: 'Numeric', inputName: '@elapsedTime', conditionType: 'GreaterThan', compareTo: 0.6 }] }] })
  Object.assign(timer.states[1]!, { transitions: [] })
  writeFileSync(`${adapter.files}timer.lottie`, archive(timer))
  const link = machine()
  link.interactions[0]!.actions.unshift(...['example.org', 'example.net'].map(host => ({ type: 'OpenUrl', url: `https://${host}/`, target: '_blank', inputName: '' })))
  writeFileSync(`${adapter.files}link.lottie`, archive(link))
  writeFileSync(`${adapter.files}switch.lottie`, archive(machine()))
  writeFileSync(`${adapter.files}starts.lottie`, archive(machine(), { initial: { stateMachine: 'm' } }))
  writeFileSync(`${adapter.files}blend.lottie`, archive(machine({ type: 'Tweened', duration: 0.2, easing: [0, 0, 1, 1] })))
  ;({ folder, said } = await adapter.build())
  site = await serve(folder)
})
test.afterAll(() => site?.close())

const requests = (page: Page) => {
  const all: string[] = []
  page.on('request', (request) => all.push(new URL(request.url()).pathname.split('/').pop()!))
  return all
}
const saidBy = (page: Page) => page.evaluate(() => (window as any).said as unknown[][])
const frame = (page: Page) => page.evaluate(() => (window as any).at as number)

test('elapsed time stops while the machine is out of view', async ({ page }) => {
  await page.goto(`${site.url}timed.html`)
  await expect.poll(() => saidBy(page)).toContainEqual(['StateEntered', 'a'])
  const it = page.locator('#switch')
  await it.evaluate(el => el.style.marginTop = '5000px')
  await page.waitForTimeout(1000)
  expect(await saidBy(page)).not.toContainEqual(['StateEntered', 'b'])
  await it.scrollIntoViewIfNeeded()
  await expect.poll(() => saidBy(page)).toContainEqual(['StateEntered', 'b'])
})

test('a keyboard control changes state with reduced motion under CSP', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/acted.html', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, headers: { ...response.headers(), 'Content-Security-Policy': "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:" } })
  })
  await page.goto(`${site.url}acted.html`)
  await expect.poll(() => saidBy(page)).toContainEqual(['StateEntered', 'a'])
  await page.evaluate(() => {
    const button = document.body.appendChild(document.createElement('button'))
    button.onclick = () => (document.getElementById('switch') as any).player.stateMachineSetInput('on', true)
    button.focus()
  })
  await page.keyboard.press('Enter')
  await expect.poll(() => saidBy(page)).toContainEqual(['StateEntered', 'b'])
  await expect.poll(() => frame(page)).toBe(60)
})

test('red plays the same random notes on both clocks', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  await page.addInitScript(listen)
  await page.addInitScript(tape)
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    const starts: number[][] = (window as any).starts = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      // The scheduler may also queue the next note, eight seconds away. The next hit cancels it.
      if ((args[0] ?? 0) <= this.context.currentTime + 0.12) {
        const samples = this.buffer?.getChannelData(0)
        // The player can speed up a late attack by 1%. Compare the actual semitone.
        starts.push([Math.round(12 * Math.log2(this.playbackRate.value)), samples?.length ?? 0, samples?.[100] ?? 0])
      }
      return start.apply(this, args)
    }
  })
  let seed = 42
  const notes = Array.from({ length: 10 }, () => (seed = seed * 16807 % 2147483647) % 12)
  const play = async (name: string) => {
    const sizes = new Map<string, number>()
    const read: Promise<void>[] = []
    const collect = (response: import('@playwright/test').Response) => {
      const path = new URL(response.url()).pathname
      if (/\.(js|wasm|bin|score|lottie)$/.test(path)) read.push(response.body().then(bytes => {
        sizes.set(path, Math.min(bytes.length, gzipSync(bytes, { level: 9 }).length))
      }))
    }
    page.on('response', collect)
    await page.goto(`${site.url}${name}.html`)
    await expect.poll(() => saidBy(page)).toContainEqual(['StateEntered', 'away'])
    const cell = page.locator('#switch')
    await page.mouse.click(1, 1)
    const pitches = []
    for (const note of notes) {
      const before = await cell.evaluate((it: any, note) => {
        it.player.stateMachineSetInput('here', true)
        it.player.stateMachineSetInput('note', note)
        it.player.stateMachineFireEvent('hit')
        return (window as any).starts.length
      }, note)
      await expect.poll(() => page.evaluate(() => (window as any).starts.length), { intervals: [10] }).toBe(before + 1)
      await page.waitForTimeout(120)
      pitches.push(await page.evaluate(() => window.heard().pitch))
    }
    await expect.poll(() => page.evaluate(() => window.given.open)).toBe(0)
    page.off('response', collect)
    await Promise.all(read)
    console.log(name, sizes.size, [...sizes.values()].reduce((a, b) => a + b, 0))
    expect([...sizes.keys()].some(path => path.includes('machine-'))).toBe(true)
    expect([...sizes.keys()].some(path => path.includes('original-'))).toBe(name !== 'red')
    expect(pitches.filter(pitch => pitch > 0).length).toBeGreaterThan(7)
    return page.evaluate(() => (window as any).starts as number[][])
  }
  const live = await play('live')
  const compiled = await play('red')
  expect(compiled).toHaveLength(notes.length)
  expect(compiled).toEqual(live)
  expect(await play('duet')).toEqual(live)
})

test('open-urls allows only a listed host after a click', async ({ page }) => {
  await page.addInitScript(() => {
    window.open = url => { ((window as any).opened ??= []).push(url); return null }
  })
  await page.goto(`${site.url}link.html`)
  await expect.poll(() => saidBy(page)).toContainEqual(['StateEntered', 'a'])
  await page.locator('#switch').click({ position: { x: 40, y: 100 } })
  await expect.poll(() => page.evaluate(() => (window as any).opened)).toEqual(['https://example.org/'])
})

test('a tag with a state machine is compiled, and does what the machine says', async ({ page, browserName }) => {
  const all = requests(page)
  await page.goto(`${site.url}acted.html`)
  await expect.poll(() => kinds(page)).toEqual([['switch', 'compiled'], ['line', 'compiled']])
  await expect.poll(() => saidBy(page)).toEqual([['Start'], ['StateEntered', 'a']])
  const box = (await page.locator('#switch').boundingBox())!
  // Next to the box, and then on it.
  await page.mouse.click(box.x + 150, box.y + 100)
  await page.mouse.click(box.x + 40, box.y + 100)
  await expect.poll(() => saidBy(page)).toEqual([['Start'], ['StateEntered', 'a'], ['BooleanInputValueChange', 'on', false, true], ['Transition', 'a', 'b'], ['StateExit', 'a'], ['StateEntered', 'b'], ['CustomEvent', 'there']])
  await expect.poll(() => frame(page)).toBe(60)
  // Where the box is now.
  await page.mouse.click(box.x + 40, box.y + 100)
  await page.mouse.click(box.x + 160, box.y + 100)
  await expect.poll(() => frame(page)).toBe(0)
  await page.evaluate(() => (document.getElementById('switch') as any).player.stateMachineSetInput('on', true))
  await expect.poll(() => frame(page)).toBe(60)
  await page.evaluate(() => (document.getElementById('switch') as any).player.stateMachineFireEvent('back'))
  // Home, and from there to the other side at once, as it is still on.
  await expect.poll(async () => (await saidBy(page)).slice(-8).map((it) => it.join(' '))).toEqual(['InputFired back', 'Transition b a', 'StateExit b', 'StateEntered a', 'Transition a b', 'StateExit a', 'StateEntered b', 'CustomEvent there'])
  await expect.poll(() => frame(page)).toBe(60)
  // Without it, the page has the say again.
  await page.evaluate(() => {
    const { player } = document.getElementById('switch') as any
    player.stateMachineStop()
    player.seek(30)
  })
  await expect.poll(() => frame(page)).toBe(30)
  expect((await saidBy(page)).at(-1)).toEqual(['Stop'])
  const scripts = all.filter((name) => /\.(js|wasm)$/.test(name)).map((name) => name.replace(/-[\w-]{8}\./, '.'))
  // Firefox does not tell of all that a worker asks for.
  if (browserName !== 'firefox') expect(scripts.filter((name) => /acts|machine|zip/.test(name)).sort()).toEqual(['acts.js', 'machine.js', 'machine.wasm', 'zip.wasm'])
  expect(scripts.filter((name) => /original/.test(name))).toEqual([])
  expect(said).toMatch(/switch\.lottie[^\n]*compiled for raster/)
})

test('what the machine takes is loaded when its file comes near', async ({ page, browserName }) => {
  const all = requests(page)
  await page.goto(`${site.url}far.html`)
  await expect.poll(() => kinds(page).then((it) => it[0])).toEqual(['line', 'compiled'])
  await page.waitForTimeout(500)
  expect(all.filter((name) => /^(acts|machine)/.test(name))).toEqual([])
  await page.locator('#switch').scrollIntoViewIfNeeded()
  await expect.poll(() => saidBy(page)).toEqual([['Start'], ['StateEntered', 'a']])
  if (browserName !== 'firefox') expect(all.filter((name) => /^(acts|machine)/.test(name)).length).toBeGreaterThanOrEqual(3)
})


test('one worker plays both machine formats through a change of src', async ({ page }) => {
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  const { wrong, asked } = watch(page)
  await page.goto(`${site.url}both.html`)
  await expect.poll(() => kinds(page)).toEqual([['switch', 'compiled'], ['blend', 'engine']])
  await expect.poll(() => page.evaluate(() => (window as any).said)).toContainEqual(['StateEntered', 'a'])
  await page.locator('#switch').evaluate((it: any) => it.player.stateMachineSetInput('on', true))
  await expect.poll(() => page.evaluate(() => (window as any).said)).toContainEqual(['StateEntered', 'b'])
  const tape = await page.locator('#switch').getAttribute('src')
  await page.locator('#switch').evaluate((it: any) => { it.src = document.querySelector('#blend')!.getAttribute('src') })
  await expect.poll(() => kinds(page)).toEqual([['switch', 'engine'], ['blend', 'engine']])
  await page.locator('#switch').evaluate((it: any, src) => { it.src = src }, tape)
  await expect.poll(() => kinds(page)).toEqual([['switch', 'compiled'], ['blend', 'engine']])
  expect(workers).toHaveLength(1)
  expect(asked.filter(url => /\/rig[-.].*wasm/.test(url))).toEqual([])
  expect(wrong).toEqual([])
})

test('a machine that only the engine can run gets the engine, and the build says why', async ({ page }) => {
  await page.goto(`${site.url}blend.html`)
  await expect.poll(() => kinds(page)).toEqual([['switch', 'engine'], ['line', 'compiled']])
  expect(said).toMatch(/blend\.lottie[^\n]*not compiled: its state machine blends from one state into the next/)
})
})
