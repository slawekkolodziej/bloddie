/** Compiled files with a state machine: a page of a build plays them as the engine does, and loads what that takes when they come near. */
import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { zip } from '../../player/test/chirp.ts'
import { adapters } from './adapters.ts'
import type { Case } from './cases.ts'
import { kinds } from './page.ts'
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
// Whole names: the build reads this, and takes the option \`stateMachine\` for a wish that only the engine can grant.
for (const type of ['stateMachineStart', 'stateMachineStop', 'stateMachineTransition', 'stateMachineStateEntered', 'stateMachineStateExit', 'stateMachineCustomEvent', 'stateMachineInputFired', 'stateMachineBooleanInputValueChange', 'stateMachineError']) it.addEventListener(type, ({ detail }) => said.push([type.slice(12), ...Object.values(detail ?? {})]))
it.addEventListener('frame', ({ detail }) => (window.at = detail))`
const tag = (file: string, becomes: 'compiled' | 'engine', attributes = {}) => ({ file, becomes, attributes: { id: 'switch', style: 'width:200px;display:block', ...attributes } })
const line = { file: 'line', becomes: 'compiled' as const, attributes: { id: 'line', autoplay: '', loop: '', style: 'width:200px' } }
const pages: Record<string, Case> = {
  acted: { script, items: [tag('switch.lottie', 'compiled', { 'state-machine': 'm' }), line] },
  // The file says that it has one, and it is a long way down.
  far: { script, items: [line, tag('starts.lottie', 'compiled', { style: 'width:200px;display:block;margin-top:5000px' })] },
  // Only the engine blends.
  blend: { script, items: [tag('blend.lottie', 'engine', { 'state-machine': 'm' }), { ...line, becomes: 'engine' }] },
}

// One build for all of them.
test.describe.configure({ mode: 'serial' })

let folder: string
let said: string
let site: Awaited<ReturnType<typeof serve>>
test.beforeAll(async ({ browserName }) => {
  const adapter = adapters.vite!(pages, `acts-${browserName}`)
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
  if (browserName !== 'firefox') expect(scripts.filter((name) => /acts|rig/.test(name)).sort()).toEqual(['acts.js', 'page-acts.js', 'raster-acts.js', 'rig.wasm'])
  expect(scripts.filter((name) => /engine|machine|worker|element/.test(name))).toEqual([])
  expect(said).toMatch(/switch\.lottie[^\n]*compiled for raster/)
})

test('what the machine takes is loaded when its file comes near', async ({ page, browserName }) => {
  const all = requests(page)
  await page.goto(`${site.url}far.html`)
  await expect.poll(() => kinds(page).then((it) => it[0])).toEqual(['line', 'compiled'])
  await page.waitForTimeout(500)
  expect(all.filter((name) => /^(acts|rig)/.test(name))).toEqual([])
  await page.locator('#switch').scrollIntoViewIfNeeded()
  await expect.poll(() => saidBy(page)).toEqual([['Start'], ['StateEntered', 'a']])
  if (browserName !== 'firefox') expect(all.filter((name) => /^(acts|rig)/.test(name)).length).toBe(2)
})

test('a machine that only the engine can run gets the engine, and the build says why', async ({ page }) => {
  await page.goto(`${site.url}blend.html`)
  await expect.poll(() => kinds(page)).toEqual([['switch', 'engine'], ['line', 'engine']])
  expect(said).toMatch(/blend\.lottie[^\n]*not compiled: its state machine blends from one state into the next/)
})
