import { existsSync, readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { listen, sounding, zip } from './chirp.ts'
import { loud, silent, together, watch } from './ear.ts'
import { expect, test, type Stand } from './helpers.ts'

const archive = (files: Record<string, object>) => zip(Object.fromEntries(Object.entries(files).map(([name, it]) => [name, JSON.stringify(it)]))).toString('base64')

/** A box of 40 that goes from the left to the right in 60 frames, on a canvas of 100. */
const film = (color: string) => ({
  v: '5.7.0', w: 100, h: 100, ip: 0, op: 61, fr: 60,
  markers: [{ cm: 'rest', tm: 0, dr: 10 }, { cm: 'far', tm: 50, dr: 11 }],
  layers: [{
    ty: 1, nm: 'box', ind: 1, ip: 0, op: 61, st: 0, sw: 40, sh: 40, sc: color,
    ks: { a: { a: 0, k: [20, 20] }, p: { a: 1, k: [{ t: 0, s: [20, 50], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 60, s: [80, 50] }] } },
  }],
})

const state = (name: string, segment: string, transitions: object[], more = {}) => ({ type: 'PlaybackState', name, animation: '', segment, transitions, ...more })
const on = (value: boolean) => [{ type: 'Boolean', inputName: 'on', conditionType: 'Equal', compareTo: value }]
const go = (toState: string, guards: object[]) => ({ type: 'Transition', toState, guards })

/** Two states, one at each side, and a flag that says which. */
const pair = (more: object = {}) => ({
  initial: 'left',
  inputs: [{ type: 'Boolean', name: 'on', value: false }, { type: 'Event', name: 'ping' }, { type: 'Numeric', name: 'n', value: 1 }, { type: 'String', name: 's', value: '' }],
  states: [state('left', 'rest', [go('right', on(true))]), state('right', 'far', [go('left', on(false))])],
  ...more,
})
const clicks = (actions: object[], layerName?: string) => ({ interactions: [{ type: 'Click', layerName, actions }] })
const toggle = { type: 'Toggle', inputName: 'on' }

const lottie = (machine: object, manifest = {}) =>
  archive({
    'manifest.json': { version: '2', animations: [{ id: 'one' }, { id: 'two' }], stateMachines: [{ id: 'm' }], ...manifest },
    'a/one.json': film('#ff0000'),
    'a/two.json': film('#0000ff'),
    's/m.json': machine,
  })

/** Adds a player for bytes, and writes down what its machine says. */
async function put(page: Page, file: string, options: object = {}, listens = true) {
  await page.evaluate(
    ([file, options, listens]) => {
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'position:absolute;left:0;top:0;width:100px;height:100px'
      document.body.append(canvas)
      const src = Uint8Array.from(atob(file), (c) => c.charCodeAt(0))
      const index = window.players.length
      const player = new window.bloddie.Player(canvas, { src, ...options })
      window.players.push(player)
      const types = ['ready', 'complete', 'error', ...(listens ? ['Start', 'Stop', 'Transition', 'StateEntered', 'StateExit', 'CustomEvent', 'Error', 'BooleanInputValueChange', 'NumericInputValueChange', 'StringInputValueChange', 'InputFired'].map((it) => `stateMachine${it}`) : [])]
      for (const type of types) player.on(type as 'ready', (detail) => window.events.push([index, type, (detail as any) instanceof Error ? (detail as any).message : detail]))
    },
    [file, options, listens] as const,
  )
}

/** Its events, without `ready`. */
const said = (page: Page) => page.evaluate(() => window.events.filter(([, type]) => type !== 'ready').map(([, type, detail]) => [type.replace('stateMachine', ''), ...Object.values(detail ?? {})]))
const states = async (page: Page) => (await said(page)).filter(([type]) => type === 'StateEntered').map(([, name]) => name)

const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]
const nothing = [0, 0, 0, 0]
const isAt = async (stand: Stand, side: 'left' | 'right', color = red) => {
  await expect.poll(() => stand.pixel(0, side === 'left' ? 0.05 : 0.88, 0.5)).toEqual(color)
  expect(await stand.pixel(0, side === 'left' ? 0.88 : 0.05, 0.5)).toEqual(nothing)
}

test.beforeEach(({ stand }) => stand.open({ real: true }))

test('a file with a state machine that nobody asks for costs nothing', async ({ stand, page }) => {
  await put(page, lottie(pair(clicks([toggle]))), { autoplay: true })
  await stand.waitFor('ready')
  await stand.waitFor('complete')
  expect(stand.requests.filter((url) => /machine|interact/.test(url))).toEqual([])
  expect((await page.evaluate(() => window.players[0]!.info!.settings)).stateMachine).toBe(false)
})

test('inputs lead from state to state, and events tell', async ({ stand, page }) => {
  await put(page, lottie(pair()), { stateMachine: 'm', autoplay: true })
  await isAt(stand, 'left')
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await isAt(stand, 'right')
  await page.evaluate(() => {
    const [player] = window.players
    player!.stateMachineSetInput('n', 2.5)
    player!.stateMachineSetInput('s', 'żółw')
    player!.stateMachineFireEvent('ping')
    player!.stateMachineSetInput('on', 3)
    player!.stateMachineStop()
  })
  await expect.poll(async () => (await said(page)).at(-1)).toEqual(['Stop'])
  expect(await said(page)).toEqual([
    ['Start'], ['StateEntered', 'left'],
    ['BooleanInputValueChange', 'on', false, true], ['Transition', 'left', 'right'], ['StateExit', 'left'], ['StateEntered', 'right'],
    ['NumericInputValueChange', 'n', 1, 2.5], ['StringInputValueChange', 's', '', 'żółw'], ['InputFired', 'ping'],
    ['Error', 'There is no input "on" of that type'], ['Stop'],
  ])
  // Nobody listens to the pointer here, so the page has loaded nothing for that.
  expect(stand.requests.filter((url) => /machine/.test(url)).length).toBeGreaterThan(0)
  expect(stand.requests.filter((url) => /interact/.test(url))).toEqual([])
  // From here on the player is as it would be without it.
  await page.evaluate(() => window.players[0]!.seek(0))
  await isAt(stand, 'left')
})

test('a machine that is stopped while it still loads never starts', async ({ stand, page }) => {
  await put(page, lottie(pair()), { stateMachine: 'm' })
  await page.evaluate(() => window.players[0]!.on('ready', () => window.players[0]!.stateMachineStop()))
  await stand.waitFor('ready')
  await expect.poll(() => stand.requests.filter((url) => /machine/.test(url)).length).toBeGreaterThan(0)
  await page.waitForTimeout(400)
  expect(await said(page)).toEqual([])
  await page.evaluate(() => window.players[0]!.seek(60))
  await isAt(stand, 'right')
})

test('an animation can be gone before the page is ready to listen to the pointer', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', ({ message }) => errors.push(message))
  let go = () => {}
  const asked = new Promise<void>((done) => void page.route(/interact/, async (route) => {
    done()
    await new Promise<void>((later) => (go = later))
    await route.continue()
  }))
  await put(page, lottie(pair(clicks([toggle]))), { stateMachine: 'm' })
  await asked
  await page.evaluate(() => window.players[0]!.destroy())
  const there = page.waitForResponse(/interact/)
  go()
  await there
  await page.waitForTimeout(200)
  expect(errors).toEqual([])
})

test('inputs that are set at once wait for the machine', async ({ stand, page }) => {
  await put(page, lottie(pair()), { stateMachine: true })
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await isAt(stand, 'right')
  expect(await states(page)).toEqual(['left', 'right'])
})

test('it starts by itself if the file says so, unless the page says no', async ({ stand, page }) => {
  const file = lottie(pair(), { initial: { stateMachine: 'm' } })
  await put(page, file)
  await expect.poll(() => states(page)).toEqual(['left'])
  expect((await page.evaluate(() => window.players[0]!.info!.settings)).stateMachine).toBe(true)
  await page.evaluate(() => (window.players[0]!.destroy(), (window.events = [])))
  await put(page, file, { stateMachine: null })
  await stand.waitFor('ready', 1)
  await page.evaluate(() => window.players[1]!.stateMachineStart())
  await expect.poll(() => states(page)).toEqual(['left'])
})

test('a click on a layer counts, and one next to it does not', async ({ stand, page }) => {
  await put(page, lottie(pair(clicks([toggle], 'box'))), { stateMachine: 'm' })
  await isAt(stand, 'left')
  await expect.poll(() => stand.requests.filter((url) => /interact/.test(url)).length).toBe(1)
  await page.waitForTimeout(100)
  await page.mouse.click(80, 50)
  await page.mouse.click(20, 10)
  await page.mouse.click(20, 50)
  await isAt(stand, 'right')
  await page.mouse.click(20, 50)
  await page.mouse.click(80, 50)
  await isAt(stand, 'left')
  expect(await states(page)).toEqual(['left', 'right', 'left'])
})

test('the pointer comes and goes', async ({ stand, page }) => {
  const set = (type: string, value: boolean) => ({ type, layerName: 'box', actions: [{ type: 'SetBoolean', inputName: 'on', value }] })
  const machine = pair({ interactions: [set('PointerEnter', true), set('PointerExit', false)] })
  // Both states show the box where it was, or it would run away from the pointer.
  machine.states = [state('left', 'rest', [go('right', on(true))]), state('right', 'rest', [go('left', on(false))])]
  await put(page, lottie(machine), { stateMachine: 'm' })
  await expect.poll(() => stand.requests.filter((url) => /interact/.test(url)).length).toBe(1)
  await page.waitForTimeout(100)
  await page.mouse.move(90, 50)
  await page.mouse.move(30, 50)
  await expect.poll(() => states(page)).toEqual(['left', 'right'])
  await page.mouse.move(25, 55)
  await page.mouse.move(90, 50)
  await expect.poll(() => states(page)).toEqual(['left', 'right', 'left'])
  await page.mouse.move(30, 50)
  await page.mouse.move(300, 300)
  await expect.poll(() => states(page)).toEqual(['left', 'right', 'left', 'right', 'left'])
})

test('a blend goes from where it is to where the state begins, without frame events of its own', async ({ stand, page }) => {
  const machine = pair()
  machine.states[0]!.transitions = [{ ...go('right', on(true)), type: 'Tweened', duration: 0.6, easing: [0, 0, 1, 1] } as any]
  await put(page, lottie(machine), { stateMachine: 'm' })
  await isAt(stand, 'left')
  await page.evaluate(() => {
    const frames: number[] = ((window as any).frames = [])
    window.players[0]!.on('frame', (frame) => frames.push(frame))
    window.players[0]!.stateMachineSetInput('on', true)
  })
  // Between the two, where neither state ever is.
  await expect.poll(() => stand.pixel(0, 0.45, 0.5), { intervals: [20] }).toEqual(red)
  // Another listener changes nothing about that.
  await page.evaluate(() => window.players[0]!.on('loop', () => {}))
  expect(await states(page)).toEqual(['left'])
  await expect.poll(() => states(page)).toEqual(['left', 'right'])
  await isAt(stand, 'right')
  // It stands still there, and says so once.
  await expect.poll(() => page.evaluate(() => (window as any).frames)).toEqual([50])
})

test('a state that stands still says on which frame, also of another animation', async ({ stand, page }) => {
  const machine = pair()
  machine.states[1]!.animation = 'two'
  machine.states[0]!.animation = 'one'
  await put(page, lottie(machine), { stateMachine: 'm' })
  await page.evaluate(() => {
    const frames: number[] = ((window as any).frames = [])
    window.players[0]!.on('frame', (frame) => frames.push(frame))
  })
  await isAt(stand, 'left')
  for (const [value, color] of [[true, blue], [false, red], [true, blue]] as const) {
    await page.evaluate((value) => window.players[0]!.stateMachineSetInput('on', value), value)
    await isAt(stand, value ? 'right' : 'left', color)
  }
  await expect.poll(() => page.evaluate(() => (window as any).frames)).toEqual([50, 0, 50])
})

test('a machine that listens to more layers than it can says so', async ({ stand, page }) => {
  const many = Array.from({ length: 300 }, (_, i) => ({ type: 'Click', layerName: `layer ${i}`, actions: [toggle] }))
  await put(page, lottie(pair({ interactions: many })), { stateMachine: 'm' })
  await isAt(stand, 'left')
  await expect.poll(() => page.evaluate(() => window.players[0]!.info!.warnings)).toEqual(['The state machine listens to too many layers: some were left out'])
})

test('the end of a state leads to the next', async ({ stand, page }) => {
  const machine = pair({ interactions: [{ type: 'OnComplete', stateName: 'left', actions: [{ type: 'SetBoolean', inputName: 'on', value: true }] }] })
  Object.assign(machine.states[0]!, { autoplay: true })
  await put(page, lottie(machine), { stateMachine: 'm' })
  await isAt(stand, 'right')
  expect(await states(page)).toEqual(['left', 'right'])
})

test('a state can show another animation of the file, and go back', async ({ stand, page }) => {
  const machine = pair()
  Object.assign(machine.states[0]!, { animation: 'one' })
  Object.assign(machine.states[1]!, { animation: 'two' })
  await put(page, lottie(machine), { stateMachine: 'm' })
  await isAt(stand, 'left')
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
    await isAt(stand, 'right', blue)
    await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', false))
    await isAt(stand, 'left')
  }
  // The one that is shown answers the page.
  await page.evaluate(() => (window.players[0]!.stateMachineSetInput('on', true), window.players[0]!.stateMachineStop(), window.players[0]!.seek(0)))
  await isAt(stand, 'left', blue)
  await page.evaluate(() => window.players[0]!.stateMachineStart('m'))
  await isAt(stand, 'left')
  await page.evaluate(() => window.players[0]!.destroy())
  await expect.poll(() => page.evaluate(() => window.bloddie.stats().then((it) => [it!.loaded, it!.framebuffers]))).toEqual([0, 0])
})

test('each animation has its own sounds, and none while states blend', async ({ stand, page }) => {
  await page.addInitScript(listen)
  await stand.open({ real: true })
  const machine = pair()
  Object.assign(machine.states[0]!, { animation: 'one', segment: '', autoplay: true, loop: true })
  Object.assign(machine.states[1]!, { animation: 'two', segment: '', autoplay: true, loop: true })
  const blend = { ...go('again', [{ type: 'Event', inputName: 'ping' }]), type: 'Tweened', duration: 1.5, easing: [0, 0, 1, 1] }
  machine.states[1]!.transitions.push(blend)
  machine.states.push(state('again', '', [], { animation: 'two', autoplay: true, loop: true }))
  const file = archive({
    'manifest.json': { version: '2', animations: [{ id: 'one' }, { id: 'two' }], stateMachines: [{ id: 'm' }] },
    'a/one.json': film('#ff0000'), 'a/two.json': sounding(), 's/m.json': machine,
  })
  await put(page, file, { stateMachine: 'm', sound: true })
  await watch(page)
  await expect.poll(() => states(page)).toEqual(['left'])
  await page.mouse.click(300, 300)
  await page.waitForTimeout(300)
  await silent(page)
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await loud(page)
  await together(page)
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', false))
  await silent(page)
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await loud(page)
  await page.evaluate(() => window.players[0]!.stateMachineFireEvent('ping'))
  await silent(page)
  expect((await states(page)).at(-1)).toBe('right')
  await expect.poll(async () => (await states(page)).at(-1)).toBe('again')
  await loud(page)
  await together(page)
})

test('`ready` comes before all that a machine says, also when its module is there already', async ({ stand, page }) => {
  await stand.open({ real: true })
  for (const index of [0, 1]) {
    await put(page, lottie(pair()), { stateMachine: true })
    await expect.poll(() => page.evaluate((index) => window.events.filter(([from]) => from === index).map(([, type]) => type), index)).toEqual(['ready', 'stateMachineStart', 'stateMachineStateEntered'])
  }
})

test('time alone can lead on, and only while it is seen', async ({ stand, page }) => {
  const machine = pair()
  machine.states[0]!.transitions = [go('right', [{ type: 'Numeric', inputName: '@elapsedTime', conditionType: 'GreaterThan', compareTo: 0.5 }])]
  machine.states[1]!.transitions = []
  await put(page, lottie(machine), { stateMachine: 'm' })
  await expect.poll(() => states(page), { intervals: [10] }).toEqual(['left'])
  await page.evaluate(() => (window.players[0]!.canvas.style.top = '5000px'))
  await page.waitForTimeout(1200)
  expect(await states(page)).toEqual(['left'])
  await page.evaluate(() => (window.players[0]!.canvas.style.top = '0'))
  await expect.poll(() => states(page)).toEqual(['left', 'right'])
  // Then nothing is left to do.
  await page.waitForTimeout(100)
  const { wakeups } = (await page.evaluate(() => window.bloddie.stats()))!
  await page.waitForTimeout(300)
  expect((await page.evaluate(() => window.bloddie.stats()))!.wakeups).toBe(wakeups)
})

test('a state has its background, and the canvas gets its own back', async ({ page }) => {
  const machine = pair()
  Object.assign(machine.states[1]!, { backgroundColor: 0x00ff00ff })
  await put(page, lottie(machine), { stateMachine: 'm' })
  const background = () => page.evaluate(() => getComputedStyle(window.players[0]!.canvas).backgroundColor)
  await page.evaluate(() => (window.players[0]!.canvas.style.background = 'rgb(1, 2, 3)'))
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await expect.poll(background).toBe('rgb(0, 255, 0)')
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', false))
  await expect.poll(background).toBe('rgb(1, 2, 3)')
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await expect.poll(background).toBe('rgb(0, 255, 0)')
  await page.evaluate(() => window.players[0]!.stateMachineStop())
  await expect.poll(background).toBe('rgb(1, 2, 3)')
})

for (const [name, url, openUrls, opens] of [
  ['stay closed unless the page allows them', 'https://example.com/a', undefined, false],
  ['open where the page allows it', 'https://example.com/a', ['example.com'], true],
  ['of other hosts stay closed', 'https://example.org/a', ['example.com'], false],
  ['with code are none', 'javascript:document.title="broken"', true, false],
] as const) {
  test(`links ${name}`, async ({ stand, page }) => {
    await page.context().route(/example\.(com|org)/, (route) => route.fulfill({ body: 'there' }))
    await put(page, lottie(pair(clicks([{ type: 'OpenUrl', url, target: '_blank' }, toggle]))), { stateMachine: 'm', openUrls })
    await isAt(stand, 'left')
    await expect.poll(() => stand.requests.filter((it) => /interact/.test(it)).length).toBe(1)
    await page.waitForTimeout(100)
    const popup = page.context().waitForEvent('page', { timeout: opens ? 10_000 : 700 }).catch(() => undefined)
    await page.mouse.click(50, 50)
    await isAt(stand, 'right')
    const opened = await popup
    expect(!!opened).toBe(opens)
    if (opened) {
      await opened.waitForURL(url)
      expect(await opened.evaluate(() => window.opener)).toBe(null)
    }
    expect(await page.title()).not.toBe('broken')
  })
}

test('a link opens only after a click, and not by a machine alone', async ({ stand, page }) => {
  const machine = pair()
  Object.assign(machine.states[1]!, { entryActions: [{ type: 'OpenUrl', url: 'https://example.com/', target: '_blank' }] })
  const warnings: string[] = []
  page.on('console', (message) => warnings.push(message.text()))
  // To the browser everything a test does is a gesture.
  await page.evaluate(() => Object.defineProperty(navigator, 'userActivation', { value: { isActive: false } }))
  await put(page, lottie(machine), { stateMachine: 'm', openUrls: true })
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await isAt(stand, 'right')
  await expect.poll(() => warnings.filter((it) => /nobody clicked/.test(it)).length).toBe(1)
  expect(page.context().pages().length).toBe(1)
})

test('a machine that goes in circles is stopped, and the animation goes on', async ({ stand, page }) => {
  const machine = pair()
  machine.states = [state('left', 'rest', [go('right', [])]), state('right', 'far', [go('left', [])])]
  await put(page, lottie(machine), { stateMachine: 'm' })
  await expect.poll(async () => (await said(page)).filter(([type]) => /Error|Stop/.test(type))).not.toEqual([])
  await page.evaluate(() => window.players[0]!.seek(0))
  await isAt(stand, 'left')
})

test('one that is not there is an error of its own, and the animation plays', async ({ stand, page }) => {
  await put(page, lottie(pair()), { stateMachine: 'nobody' })
  await expect.poll(() => said(page)).toEqual([['Error', 'There is no state machine "nobody"']])
  await page.evaluate(() => window.players[0]!.play())
  await stand.waitFor('complete')
})

test('whoever wants less motion gets the states without their loops', async ({ stand, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const machine = pair()
  Object.assign(machine.states[0]!, { autoplay: true, loop: true })
  await put(page, lottie(machine), { stateMachine: 'm' })
  await isAt(stand, 'left')
  await expect.poll(async () => (await page.evaluate(() => window.bloddie.stats()))!.playing).toBe(0)
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await isAt(stand, 'right')
})

test('nobody listens to a machine, so the page hears nothing', async ({ stand, page }) => {
  await put(page, lottie(pair()), { stateMachine: 'm' }, false)
  await isAt(stand, 'left')
  await page.evaluate(() => window.players[0]!.stateMachineSetInput('on', true))
  await isAt(stand, 'right')
  expect(await said(page)).toEqual([])
})

test('the element has it as an attribute', async ({ page }) => {
  await page.evaluate(async (file) => {
    const url = '/dist/element.js'
    await import(url)
    const element = document.createElement('bloddie-player')
    element.setAttribute('state-machine', 'm')
    element.style.cssText = 'width:100px;height:100px'
    element.addEventListener('stateMachineStateEntered', (event) => window.events.push([0, 'stateMachineStateEntered', (event as CustomEvent).detail]))
    element.src = Uint8Array.from(atob(file), (c) => c.charCodeAt(0))
    document.body.append(element)
    ;(window as any).element = element
  }, lottie(pair()))
  await expect.poll(() => states(page)).toEqual(['left'])
  await page.evaluate(() => (window as any).element.player.stateMachineSetInput('on', true))
  await expect.poll(() => states(page)).toEqual(['left', 'right'])
  await page.evaluate(() => (window as any).element.removeAttribute('state-machine'))
  await page.evaluate(() => (window as any).element.player.stateMachineSetInput('on', false))
  await page.waitForTimeout(100)
  expect(await states(page)).toEqual(['left', 'right'])
})

/** Files that people have made, and what dotlottie-web 0.85 does with them after the same input. */
const real: Record<string, [machine: string, input: (page: Page) => Promise<unknown>, states: string[], timeout?: number]> = {
  'real/illustration-app/movistrato-faro-Toogle.lottie': ['StateMachine1', async (page) => {
    // The sun is in the left half, and nothing is in the corner.
    await page.mouse.click(2, 2)
    await page.mouse.click(35, 50)
    await expect.poll(async () => (await states(page)).at(-1)).toBe('Night Idle')
    await page.mouse.click(65, 50)
  }, ['Day Idle', 'Day to Night', 'Night Idle', 'Night to Day', 'Day Idle']],
  'suites/LottieFiles-dotlottie-ios-adding-guests.lottie': ['StateMachine1', (page) => page.evaluate(() => {
    const [player] = window.players
    for (const [event, count] of [['increased', 1], ['increased', 2], ['decreased', 1]] as const) {
      player!.stateMachineSetInput('counter', count)
      player!.stateMachineFireEvent(event)
    }
  }), ['GLOBAL STATE', '1', '2', '2_1']],
  'suites/LottieFiles-dotlottie-rs-elapsed_time.lottie': ['timer', async () => {}, ['1', '2', '3', '4']],
  'suites/LottieFiles-dotlottie-rs-set_random.lottie': ['random', async () => {}, ['dice', 'countdown', 'timer']],
  'suites/LottieFiles-dotlottie-rs-sm-tween.lottie': ['StateMachine1', (page) => page.evaluate(() => window.players[0]!.stateMachineSetInput('seg', true)), ['GLOBAL STATE', 'Fwd', 'A-Fwd'], 12_000],
  'suites/afromero-kin3o-mascot.lottie': ['mascot-sm', async (page) => {
    await page.mouse.move(50, 50)
    await page.mouse.move(300, 300)
  }, ['idle_state', 'hover_state', 'idle_state']],
}

for (const [name, [machine, input, expected, timeout = 8000]] of Object.entries(real)) {
  test(`${name.replace(/.*\//, '')} goes through its states`, async ({ stand, page }) => {
    const file = new URL(`../../../corpus/${name}`, import.meta.url)
    test.skip(!existsSync(file), 'the corpus is not here')
    test.slow()
    await put(page, readFileSync(file).toString('base64'), { stateMachine: machine })
    await expect.poll(async () => (await states(page)).length).toBeGreaterThan(0)
    if (/Toogle|mascot/.test(name)) {
      await expect.poll(() => stand.requests.filter((url) => /interact/.test(url)).length).toBe(1)
      await page.waitForTimeout(300)
    }
    await input(page)
    await expect.poll(async () => (await states(page)).slice(0, expected.length), { timeout }).toEqual(expected)
    expect((await page.evaluate(() => window.events)).filter(([, type]) => /error/i.test(type))).toEqual([])
  })
}

test('what an event begins has begun when it was fired, however long the way to the worker takes', async ({ stand, page }) => {
  // The first state stands still. The second one counts frames, and what is late in them was lost on the way.
  const machine = { initial: 'left', inputs: [{ type: 'Event', name: 'go' }], states: [
    { type: 'PlaybackState', name: 'left', animation: '', autoplay: false, transitions: [{ type: 'Transition', toState: 'right', guards: [{ type: 'Event', inputName: 'go' }] }] },
    { type: 'PlaybackState', name: 'right', animation: '', autoplay: true, transitions: [] },
  ] }
  await page.evaluate(() => {
    const { postMessage } = Worker.prototype
    Worker.prototype.postMessage = function (this: Worker, ...args: any[]) {
      const send = () => (postMessage as any).apply(this, args)
      if (JSON.stringify(args[0]).includes('"go"')) setTimeout(send, 150)
      else send()
    } as any
  })
  await put(page, lottie(machine), { stateMachine: 'm' })
  await isAt(stand, 'left')
  const lost = await page.evaluate(() => new Promise<number>((done) => {
    const player = window.players[0]!
    let least = Infinity, count = 0
    const began = performance.now()
    player.on('frame', (frame) => {
      least = Math.min(least, performance.now() - began - (frame * 1000) / 60)
      if (++count === 20) done(least)
    })
    player.stateMachineFireEvent('go')
  }))
  expect(lost).toBeLessThan(60)
})
