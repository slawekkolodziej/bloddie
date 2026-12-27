/** What controls animations that only CSS moves: it has to do what the player does, see packages/tiny/src/sheet.ts. */
import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'
import { convertHere as convert } from '../src/compiler.ts'
import { write, type Attributes } from '../src/elements.ts'
import { factsOf } from '../src/sheets.ts'
import { base } from '../src/styles.ts'
import { crossing } from '../../vite/test/crossing.ts'
import { middle, watch } from './page.ts'

const slotted = structuredClone(crossing) as any
slotted.slots = { 'main ink': { p: { a: 0, k: [1, 0, 0, 1] } } }
slotted.layers[0].shapes[0].it[1].c = { sid: 'main ink' }
const files = { crossing, slotted }
const elements = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, it]) => [name, (await convert(Buffer.from(JSON.stringify(it)), { elements: [] })).elements!] as const)))
const sheets = Object.entries(elements).map(([name, it]) => ({ src: `/${name}.json`, html: it.html, css: it.css, facts: factsOf({ ...it, size: 0, images: [] }) }))
const dist = (path: string) => readFileSync(new URL(`../../player/dist/${path}`, import.meta.url))

let server: Server
let url: string
test.beforeAll(async () => {
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://x')
    const send = (type: string, data: string | Buffer) => response.setHeader('content-type', type).end(data)
    if (pathname === '/css.js') return send('text/javascript', dist('plugins/compiled/css.js'))
    if (pathname === '/app.js') return send('text/javascript', `import { start } from './css.js'\nstart(${JSON.stringify(sheets)})`)
    if (pathname.startsWith('/dist/')) return send(pathname.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', dist(pathname.slice(6)))
    const file = files[pathname.slice(1, -5) as 'crossing']
    if (file) return send('application/json', JSON.stringify(file))
    response.setHeader('content-type', 'text/html').end('<!doctype html><title>test</title>')
  }).listen(0, '127.0.0.1')
  await new Promise((done) => server.once('listening', done))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
})
test.afterAll(() => void server.close())

const text = (attributes: Attributes) => Object.entries(attributes).map(([name, value]) => ` ${name}="${value}"`).join('')
/** As scripts write it that import the animation. */
const imported = (attributes: Attributes = {}, file = 'crossing') => `<bloddie-player src="/${file}.json" width="200" height="100"${text({ id: 'it', style: 'width:200px', ...attributes })}></bloddie-player>`
/** As a build writes it into a page. */
const tag = (attributes: Attributes = {}, file = 'crossing', waits = false) =>
  `<bloddie-player${text({ id: 'it', style: 'width:200px', 'data-css': factsOf({ ...elements[file]!, size: 0, images: [] }), ...attributes })}><style>${base}${elements[file]!.css}</style>${write(elements[file]!, attributes).replace('style="', `style="${waits ? '--p:paused;' : ''}`)}</bloddie-player>`
const page = (body: string, { head = '', script = `<script type="module" src="/${body.includes('data-css') ? 'css.js" data-bloddie-css' : 'app.js"'}></script>` } = {}) =>
  `<!doctype html><meta charset="utf-8"><style>body{margin:0}bloddie-player{display:block}</style>${head}${script}<body>${body}`

async function show(tab: Page, html: string, headers = {}) {
  await tab.route(url, (route) => route.fulfill({ contentType: 'text/html', body: html, headers }))
  await tab.goto(url)
}
const ready = (tab: Page) => tab.waitForFunction(() => document.querySelector('bloddie-player')!.player?.info)
/** At which frame it is, by where the box is that goes from 20 to 180 in 60 of them. */
const at = (tab: Page) =>
  tab.evaluate(() => {
    const host = document.querySelector('bloddie-player')!
    const stage = (host.shadowRoot!.querySelector<HTMLElement>('div>div>div') ?? host.querySelector<HTMLElement>(':scope>div>div>div'))!
    const part = [...stage.querySelectorAll('div')].find((it) => it.getAnimations()[0])!
    const { progress, currentIteration } = part.getAnimations()[0]!.effect!.getComputedTiming()
    return { frame: progress! * 60, turn: currentIteration, state: part.getAnimations()[0]!.playState }
  })

/** What somebody can do with it, and at which frame it is then. The same goes for the player. */
const commands: [string, number][] = [
  ['it.pause(); it.seek(20)', 20], ['it.seek(-9)', 0], ['it.seek(999)', 59], ['it.stop()', 0], ['it.seek(20); it.set({ direction: -1 })', 20], ['it.stop()', 59], ['it.seek(12.5)', 12.5],
  ['it.set({ speed: 2 })', 12.5], ['it.set({ bounce: true })', 12.5], ['it.seek(40)', 40], ['it.set({ bounce: false, direction: 1, speed: 1 })', 40], ['it.set({ loop: 3 })', 40], ['it.stop()', 0],
]

for (const [how, make] of [['an import', imported], ['a tag', tag]] as const) {
  test(`${how}: commands bring it where they bring the player`, async ({ page: tab }) => {
    const { wrong } = watch(tab)
    await show(tab, page(make({ autoplay: '', loop: '' })))
    await ready(tab)
    const steps = async (read: () => Promise<number>) => {
      const all: number[] = []
      for (const [command] of commands) {
        await tab.evaluate((command) => new Function('it', command)(document.querySelector('bloddie-player')!.player), command)
        await tab.waitForTimeout(60)
        all.push(Math.round((await read()) * 10) / 10)
      }
      return all
    }
    const expected = commands.map(([, frame]) => frame)
    expect(await steps(async () => Math.min((await at(tab)).frame, 59))).toEqual(expected)
    await show(tab, page(imported({ autoplay: '', loop: '' }), { script: '<script type="module" src="/dist/element.js"></script>' }))
    await ready(tab)
    await tab.evaluate(() => document.querySelector('bloddie-player')!.player!.on('frame', (frame) => ((window as any).frame = frame)))
    expect(await steps(() => tab.evaluate(() => (window as any).frame))).toEqual(expected)
    expect(wrong).toEqual([])
  })

  test(`${how}: changes while it plays do not move it, and all parts stay in step`, async ({ page: tab }) => {
    await show(tab, page(make({ autoplay: '', loop: '' })))
    await ready(tab)
    await expect.poll(async () => (await at(tab)).frame).toBeGreaterThan(1)
    const jumps = await tab.evaluate(async () => {
      const host = document.querySelector('bloddie-player')!
      const player = host.player!
      const stage = (host.shadowRoot!.querySelector<HTMLElement>('div>div>div') ?? host.querySelector<HTMLElement>(':scope>div>div>div'))!
      const all = () => stage.getAnimations({ subtree: true }).map((it) => it.effect!.getComputedTiming().progress!)
      const jumps: number[] = []
      for (const change of [{ speed: 3 }, { direction: -1 }, { speed: 0.5 }, { direction: 1 }, { loop: 9 }, { bounce: true }, { direction: -1 }, { fit: 'cover' }] as const) {
        await new Promise((done) => setTimeout(done, 60))
        const [before] = all()
        player.set(change)
        const now = all()
        jumps.push(Math.abs(now[0]! - before!), Math.max(...now) - Math.min(...now))
      }
      return jumps
    })
    expect(Math.max(...jumps)).toBeLessThan(0.002)
  })

  test(`${how}: it tells what the player tells`, async ({ page: tab }) => {
    const told = async (options: Attributes, script?: string) => {
      await show(tab, page(make({ speed: '8', ...options }), script ? { script } : {}))
      await ready(tab)
      await tab.evaluate(() => {
        const it = document.querySelector('bloddie-player')!
        const all: unknown[] = ((window as any).all = [])
        for (const type of ['ready', 'loop', 'complete']) it.addEventListener(type, ({ detail }: any) => all.push(type === 'loop' ? detail : type))
        it.play()
      })
      await tab.waitForFunction(() => (window as any).all.includes('complete'))
      await tab.waitForTimeout(150)
      return (await tab.evaluate(() => (window as any).all as unknown[])).filter((it) => it !== 'ready')
    }
    const live = '<script type="module" src="/dist/element.js"></script>'
    for (const [options, expected] of [[{ loop: 'false' }, ['complete']], [{ loop: '3' }, [1, 2, 'complete']], [{ loop: '2', bounce: '' }, [1, 'complete']], [{ loop: '2', direction: '-1' }, [1, 'complete']]] as const) {
      expect(await told(options)).toEqual(expected)
      if (how === 'an import') expect(await told(options, live)).toEqual(expected)
    }
  })

  test(`${how}: after the end it starts over, and in between it goes on`, async ({ page: tab }) => {
    await show(tab, page(make({ autoplay: '', loop: 'false', speed: '8' })))
    await ready(tab)
    await expect.poll(async () => (await at(tab)).frame).toBeCloseTo(60)
    await tab.waitForTimeout(50)
    await tab.evaluate(() => (document.querySelector('bloddie-player')!.player!.set({ speed: 1 }), document.querySelector('bloddie-player')!.play()))
    await tab.waitForTimeout(200)
    const { frame } = await at(tab)
    expect(frame).toBeGreaterThan(1)
    expect(frame).toBeLessThan(30)
    await tab.evaluate(() => document.querySelector('bloddie-player')!.pause())
    await tab.waitForTimeout(50)
    const paused = (await at(tab)).frame
    await tab.waitForTimeout(100)
    expect((await at(tab)).frame).toBe(paused)
    await tab.evaluate(() => document.querySelector('bloddie-player')!.play())
    await tab.waitForTimeout(100)
    expect((await at(tab)).frame).toBeGreaterThan(paused)
  })

  test(`${how}: what plays once waits until somebody sees it, and what loops pauses out of sight`, async ({ page: tab }) => {
    await tab.setViewportSize({ width: 400, height: 400 })
    await show(tab, page(`<div style="height:2000px"></div>${make === tag ? tag({ autoplay: '', loop: 'false' }, 'crossing', true) : make({ autoplay: '', loop: 'false' })}<div style="height:2000px"></div>`))
    await ready(tab)
    await tab.waitForTimeout(2300)
    // WebKit counts a hundredth before it stops.
    expect((await at(tab)).frame).toBeCloseTo(0, 0)
    const scroll = (y: number) => tab.evaluate((y) => scrollTo(0, y), y)
    await scroll(1900)
    await expect.poll(async () => (await at(tab)).frame).toBeGreaterThan(3)
    await scroll(0)
    await tab.waitForTimeout(150)
    const { frame } = await at(tab)
    expect(frame).toBeLessThan(59)
    await tab.waitForTimeout(300)
    expect((await at(tab)).frame).toBe(frame)
    await scroll(1900)
    await expect.poll(async () => (await at(tab)).frame).toBeCloseTo(60)
  })

  test(`${how}: who wants less motion sees it stand still until somebody plays it`, async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' })
    const tab = await context.newPage()
    await show(tab, page(make({ autoplay: '', loop: '' })))
    await ready(tab)
    await tab.waitForTimeout(200)
    expect((await at(tab)).frame).toBeCloseTo(30, 0)
    await tab.evaluate(() => document.querySelector('bloddie-player')!.play())
    await tab.waitForTimeout(200)
    // From the beginning, as the player.
    expect((await at(tab)).frame).toBeLessThan(25)
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await tab.waitForTimeout(100)
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(async () => (await at(tab)).frame).toBeCloseTo(30, 0)
    await show(tab, page(make({ autoplay: '', loop: '', 'reduced-motion': 'ignore' })))
    await ready(tab)
    await expect.poll(async () => (await at(tab)).frame).toBeGreaterThan(1)
    await context.close()
  })

  test(`${how}: it can leave the page and come back`, async ({ page: tab }) => {
    const { wrong } = watch(tab)
    await show(tab, page(make({ autoplay: '', loop: '' })))
    await ready(tab)
    await tab.evaluate(async () => {
      const it = document.querySelector('bloddie-player')!
      const before = it.player
      it.remove()
      await new Promise((done) => setTimeout(done, 100))
      if (it.player || !before) throw new Error('it still has a player')
      document.body.append(it)
    })
    await ready(tab)
    await expect.poll(async () => (await at(tab)).frame).toBeGreaterThan(1)
    expect(await tab.locator('#it').evaluate(({ clientWidth, clientHeight }) => [clientWidth, clientHeight])).toEqual([200, 100])
    expect(await tab.evaluate(() => document.querySelectorAll('canvas').length)).toBe(0)
    expect(wrong).toEqual([])
  })

  test(`${how}: a script and a stylesheet can change a color that has a slot`, async ({ page: tab }) => {
    await show(tab, page(`<main>${make({}, 'slotted')}</main>`, { head: '<style>.dark{--bloddie-main-ink:#0000ff}</style>' }))
    await ready(tab)
    const color = async () => {
      await tab.evaluate(() => document.querySelector('bloddie-player')!.player!.seek(30))
      return middle(tab, '#it')
    }
    expect(await color()).toEqual([255, 0, 0])
    await tab.evaluate(() => (document.querySelector('main')!.className = 'dark'))
    expect(await color()).toEqual([0, 0, 255])
    await tab.evaluate(() => document.querySelector('bloddie-player')!.player!.setSlot('main ink', { a: 0, k: [0, 1, 0, 1] }))
    expect(await color()).toEqual([0, 255, 0])
    await tab.evaluate(() => document.querySelector('bloddie-player')!.player!.setSlot('main ink', null))
    expect(await color()).toEqual([0, 0, 255])
  })

  test(`${how}: names that the page has set for everything change nothing`, async ({ page: tab }) => {
    const names = [...new Set([...base.matchAll(/--[\w-]+/g)].map(([name]) => name))]
    expect(names).toEqual(expect.arrayContaining(['--w', '--x', '--y', '--r', '--t', '--n', '--d', '--p', '--s', '--bloddie-seen']))
    const picture = async (head: string, script?: string) => {
      await show(tab, page(make({ autoplay: '', loop: '' }), { head, ...(script !== undefined && { script }) }))
      if (script === undefined) await ready(tab)
      await tab.waitForFunction(() => {
        const host = document.querySelector('bloddie-player')!
        return [host.shadowRoot, host].some((it) => [...(it?.querySelectorAll('div') ?? [])].some((it) => it.getAnimations().some((it) => it.playState === 'running' && Number(it.currentTime) > 0 && (it as CSSAnimation).animationName !== 'bloddie-seen')))
      })
      await tab.evaluate(() => [document, document.querySelector('bloddie-player')!.shadowRoot].forEach((root) => root?.getAnimations().forEach((it) => (it as CSSAnimation).animationName !== 'bloddie-seen' && (it.pause(), (it.currentTime = 700 + it.effect!.getComputedTiming().delay!)))))
      return tab.locator('#it').screenshot()
    }
    const wild = names.map((name) => `${name}:${/^--[ts]$/.test(name) ? '9s' : name === '--p' ? 'paused' : name === '--d' ? 'reverse' : '0'}`).join(';')
    // The second is what the page is without any script.
    for (const script of how === 'a tag' ? [undefined, ''] : [undefined]) {
      const plain = await picture('', script)
      expect((await picture(`<style>:root{${wild}}</style>`, script)).equals(plain)).toBe(true)
      expect((await picture(`<style>*{${wild}}</style>`, script)).equals(plain)).toBe(true)
    }
  })
}

test('a tag that loops goes on where it is when the script comes', async ({ page: tab }) => {
  await show(tab, page(tag({ autoplay: '', loop: '' }), { script: '' }))
  const part = () => tab.evaluate(() => [...document.querySelectorAll('bloddie-player>div>div>div div')].map((it) => it.getAnimations()[0]?.effect!.getComputedTiming().progress).find((it) => it != null)! * 60)
  await expect.poll(part).toBeGreaterThan(15)
  const before = await part()
  await tab.evaluate(async () => {
    document.head.append(Object.assign(document.createElement('script'), { type: 'text/plain' }))
    document.querySelector('script')!.setAttribute('data-bloddie-css', '')
    await import('/css.js' as string)
  })
  const after = await part()
  expect(after).toBeGreaterThan(before - 0.01)
  expect(after).toBeLessThan(before + 30)
})

test('frames are only told while somebody listens', async ({ page: tab }) => {
  await show(tab, page(imported({ autoplay: '', loop: '' })))
  await ready(tab)
  const asks = () => tab.evaluate(async () => {
    let asks = 0
    const real = window.requestAnimationFrame
    window.requestAnimationFrame = (call) => (asks++, real(call))
    await new Promise((done) => setTimeout(done, 200))
    window.requestAnimationFrame = real
    return asks
  })
  expect(await asks()).toBe(0)
  await tab.evaluate(() => ((window as any).frames = [], ((window as any).off = document.querySelector('bloddie-player')!.player!.on('frame', (frame) => (window as any).frames.push(frame)))))
  expect(await asks()).toBeGreaterThan(3)
  const frames = await tab.evaluate(() => ((window as any).off(), (window as any).frames as number[]))
  expect(new Set(frames).size).toBe(frames.length)
  expect(Math.max(...frames)).toBeLessThanOrEqual(59)
  await tab.waitForTimeout(50)
  expect(await asks()).toBe(0)
})

test('what CSS cannot do is said, and a file that is not known, too', async ({ page: tab }) => {
  const { wrong } = watch(tab)
  await show(tab, page(imported()))
  await ready(tab)
  await tab.evaluate(() => {
    const { player } = document.querySelector('bloddie-player')!
    player!.setSegment([10, 20])
    player!.set({ fit: 'fill' })
    player!.stateMachineSetInput('on', true)
    player!.set({ frameRate: 'display', segment: null, loop: true })
  })
  expect(wrong.map((it) => /can't change "(\w+)"\. Add "&render=raster"/.exec(it)?.[1])).toEqual(['segment', 'fit', 'stateMachine'])
  wrong.length = 0
  await show(tab, page(imported({}, 'other')))
  await expect.poll(() => wrong.length).toBe(1)
  // Firefox does not tell what is in the error.
  expect(await tab.evaluate(() => String(document.querySelector('bloddie-player')!.past.get('error')))).toContain("This player only plays imported files, so it can't play a new src")
})

test('it plays with a strict Content-Security-Policy', async ({ page: tab }) => {
  const { wrong } = watch(tab)
  await show(tab, `<!doctype html><link rel="icon" href="data:,"><script type="module" src="/app.js"></script><body>${imported({ autoplay: '', loop: '' }).replace(/ style="[^"]*"/, '')}`, { 'content-security-policy': "default-src 'none'; script-src 'self'; img-src data:" })
  await ready(tab)
  await expect.poll(async () => (await at(tab)).frame).toBeGreaterThan(1)
  expect(wrong).toEqual([])
})
