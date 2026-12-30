import { copyFileSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { hear, mounted } from '../src/component.ts'
import { kinds, middle, watch } from '../../core/test/page.ts'
import { optimize } from '../../core/src/optimize.ts'
import { door, GREEN } from '../../rive/test/make.ts'
import { sounding } from '../../player/test/chirp.ts'
import { build } from 'vite'
import { serve } from '../../core/test/serve.ts'
import { cases, frameworks, needy } from './apps.ts'
import { configOf, page as pageOf, write, type Made } from './setup.ts'

type Window = typeof globalThis & {
  heard: [type: string, detail: unknown][]
  before: HTMLElementTagNameMap['bloddie-player']
  player: HTMLElementTagNameMap['bloddie-player']['player']
  set(props: Record<string, unknown>): void
  hero(): { player?: import('bloddie').Player } | null | undefined
  stats(): Promise<import('bloddie').Stats>
  held: Promise<void>
  go(): void
  others: string[]
  changes: unknown[]
}

const made = (name: string) => (JSON.parse(process.env.BLODDIE_MADE!) as Record<string, Made>)[name]!
const set = (page: Page, props: Record<string, unknown>) => page.evaluate((props) => (window as unknown as Window).set(props), props)
const heard = (page: Page, type: string) => page.evaluate((type) => (window as unknown as Window).heard.filter(([it]) => it === type).map(([, detail]) => detail), type)
const engine = readFileSync(new URL('../../player/dist/engine.wasm', import.meta.url))
const box = async (page: Page) => [await page.locator('#hero').boundingBox(), await page.locator('p').boundingBox()]

/** Also what frameworks only warn about. */
function listen(page: Page) {
  const all = watch(page)
  page.on('console', (message) => message.type() === 'warning' && /hydrat|mismatch|\[Vue|svelte|react/i.test(message.text()) && all.wrong.push(message.text()))
  return all
}

for (const name of Object.keys(frameworks)) {
  test(`${name}: a page without a plugin can switch to an optimized .riv program`, async ({ page }) => {
    const { wrong, wasm } = listen(page)
    await page.goto(made(`${name} url server`).url)
    await expect.poll(() => heard(page, 'ready')).toEqual([200])
    expect(wasm().some((url) => url.includes('acts-'))).toBe(false)
    await set(page, { src: await optimize(door()) })
    await expect(page.locator('#hero>img')).toHaveCSS('visibility', 'hidden')
    await page.locator('#hero').click()
    await expect.poll(() => middle(page, '#hero')).toEqual(GREEN)
    expect(wrong).toEqual([])
  })

  for (const [which, { becomes, controlled }] of Object.entries(cases)) {
    const still = becomes === 'css' && !controlled
    for (const from of ['scripts', 'server']) {
      test(`${name}, ${which}, from ${from}: plays, changes, and leaves nothing behind`, async ({ page }) => {
        const { wrong, wasm } = listen(page)
        const { url, folder } = made(`${name} ${which} ${from}`)
        await page.goto(url)
        await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
        const hero = page.locator('#hero')
        await expect(hero).toHaveClass('big')
        expect((await hero.boundingBox())!.width).toBe(200)
        await hero.click()
        expect(await heard(page, 'click')).toEqual([1])

        if (becomes === 'css') expect(wasm()).toEqual([])
        if (still) {
          expect(await page.evaluate(() => !!customElements.get('bloddie-player'))).toBe(false)
        } else {
          await expect.poll(() => heard(page, 'ready')).toEqual([200])
          if (controlled) await expect(page.locator('#hero>img')).not.toBeVisible()
          else if (which !== 'url') await expect(page.locator('#hero>img')).toHaveCSS('visibility', 'hidden')
        }
        const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.wasm'))
        expect(files.some((file) => readFileSync(folder + file).equals(engine))).toBe(becomes === 'engine')
        if (becomes === 'compiled' || becomes === 'riv') expect(files).toHaveLength(1)

        // Another render with the same options changes nothing.
        const picture = await page.evaluate(() => {
          const it = window as unknown as Window
          it.before = document.querySelector('bloddie-player')!
          it.changes = []
          const { player } = it.before
          if (player) {
            const { set } = player
            player.set = (options) => (it.changes.push(options), set.call(player, options))
          }
          it.player = player
          return it.before.innerHTML
        })
        await set(page, { title: '1' })
        await expect(page.getByTitle('1')).toHaveId('hero')
        const same = () => page.evaluate(() => {
          const { before, player } = window as unknown as Window
          return before === document.querySelector('bloddie-player') && before.player === player
        })
        expect(await same()).toBe(true)
        expect(await page.evaluate(() => (window as unknown as Window).before.innerHTML)).toBe(picture)
        expect(await page.evaluate(() => (window as unknown as Window).changes)).toEqual([])

        // Other options reach the player that is there.
        const next = controlled ? { speed: 4, align: [0, 1] } : { speed: 4, segment: [0, 30], align: [0, 1], frameRate: 'file' }
        await set(page, next)
        if (still) await expect.poll(() => page.locator('#hero>div>div>div').getAttribute('style')).toContain('--x:0;--y:1')
        else {
          await expect.poll(() => page.evaluate(() => Object.assign({}, ...(window as unknown as Window).changes))).toEqual(next)
          expect(await same()).toBe(true)
          await expect.poll(() => heard(page, 'loop').then((all) => all.length)).toBeGreaterThan(1)
          expect(await heard(page, 'frame')).toEqual([])
          await set(page, { frames: true })
          await expect.poll(() => heard(page, 'frame').then((all) => all.length)).toBeGreaterThan(2)
          await set(page, { frames: false })
          await page.waitForTimeout(100)
          const before = (await heard(page, 'frame')).length
          await page.waitForTimeout(200)
          expect((await heard(page, 'frame')).length).toBe(before)
          await set(page, { loop: false })
          await expect.poll(() => heard(page, 'complete').then((all) => all.length)).toBe(1)
          if (becomes === 'engine') {
            // Its name has more than one word, which frameworks write in their own ways.
            await set(page, { stateMachine: 'none here' })
            await expect.poll(() => heard(page, 'machine')).toEqual([{ error: 'There is no state machine "none here"' }])
            await set(page, { stateMachine: false })
          }
          // Whoever has the ref has the player.
          expect(await page.evaluate(() => (window as unknown as Window).hero()!.player === (window as unknown as Window).before.player)).toBe(true)
        }

        await set(page, { name: 'second', segment: undefined, loop: true })
        await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
        expect(await page.evaluate(() => (window as unknown as Window).before.isConnected || !!(window as unknown as Window).before.player)).toBe(false)
        if (!still) await expect.poll(() => heard(page, 'ready').then((all) => all.at(-1))).toBe(400)
        const loaded = () => page.evaluate(async () => (await (window as unknown as Window).stats()).loaded)
        if (becomes === 'engine') await expect.poll(loaded).toBe(1)

        await set(page, { shown: false })
        await expect(hero).toHaveCount(0)
        if (becomes === 'engine') await expect.poll(loaded).toBe(0)
        await set(page, { shown: true })
        await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
        expect(wrong).toEqual([])
      })
    }

    test(`${name}, ${which}: a server writes the first picture, and nothing moves when scripts come`, async ({ browser, page }) => {
      const context = await browser.newContext({ javaScriptEnabled: false })
      const plain = await context.newPage()
      const { url } = made(`${name} ${which} server`)
      await plain.goto(url)
      const before = await box(plain)
      expect(before[0]).toMatchObject({ width: 200, height: 200 })
      expect(await plain.locator(still ? '#hero>div>div' : which === 'url' ? '#hero>svg' : '#hero>img[data-still]').count()).toBe(1)
      await context.close()
      await page.goto(url)
      await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
      expect(await box(page)).toEqual(before)
    })

    if (still) {
      test(`${name}: CSS without autoplay stands still, until it has it`, async ({ page }) => {
        await page.goto(made(`${name} css server`).url)
        const moves = () => page.evaluate(() => [...new Set(document.querySelector('bloddie-player')!.getAnimations({ subtree: true }).filter((it) => (it as CSSAnimation).animationName !== 'bloddie-seen').map((it) => it.playState))])
        await expect.poll(moves).toEqual(['running'])
        await expect.poll(() => page.evaluate(() => 'set' in window)).toBe(true)
        await set(page, { autoplay: false })
        await expect.poll(moves).toEqual(['paused'])
        expect(await page.evaluate(() => document.querySelector('bloddie-player')!.getAnimations({ subtree: true }).every((it) => !it.currentTime || (it as CSSAnimation).animationName === 'bloddie-seen'))).toBe(true)
        await set(page, { autoplay: true })
        await expect.poll(moves).toEqual(['running'])
      })
      continue
    }

    /** The page of a server, which plays, and has a listener that is not of the framework. */
    const early = async (page: Page) => {
      await page.addInitScript(() => {
        const it = window as unknown as Window
        it.held = new Promise((done) => (it.go = done))
        it.others = []
        new MutationObserver((_, observer) => {
          const hero = document.querySelector('#hero')
          if (!hero) return
          observer.disconnect()
          for (const type of ['ready', 'complete', 'error']) hero.addEventListener(type, () => it.others.push(type))
        }).observe(document, { childList: true, subtree: true })
      })
      await page.goto(made(`${name} ${which} server`).url)
    }
    const others = (page: Page) => page.evaluate(() => (window as unknown as Window).others)
    const all = (page: Page) => page.evaluate(() => (window as unknown as Window).heard)

    test(`${name}, ${which}: what is over before the framework comes is told then, once`, async ({ page }) => {
      const { wrong } = listen(page)
      await early(page)
      await expect.poll(() => others(page)).toEqual(['ready'])
      // The picture has to be gone, which sets the speed.
      await page.waitForTimeout(700)
      await page.evaluate(() => document.querySelector('bloddie-player')!.player!.set({ loop: false, speed: 20 }))
      await expect.poll(() => others(page)).toEqual(['ready', 'complete'])
      expect(await all(page)).toEqual([])
      await page.evaluate(() => (window as unknown as Window).go())
      await expect.poll(() => all(page)).toEqual([['ready', 200], ['complete', undefined]])
      // Afterwards they come as usual.
      await page.evaluate(() => document.querySelector('bloddie-player')!.play())
      await expect.poll(() => heard(page, 'complete').then((all) => all.length)).toBe(2)
      expect(await heard(page, 'ready')).toEqual([200])
      expect(wrong).toEqual([])
    })

    test(`${name}, ${which}: a file that failed before the framework comes is told then, once`, async ({ page }) => {
      test.skip(!!controlled, 'its script brings all there is')
      await page.route(/(line|slide)[^/]*\.(json|bin|rivb)$/, (route) => route.fulfill({ status: 404 }))
      await early(page)
      await expect.poll(() => others(page)).toEqual(['error'])
      expect(await all(page)).toEqual([])
      await page.evaluate(() => (window as unknown as Window).go())
      await expect.poll(() => all(page)).toEqual([['error', expect.stringContaining('404')]])
      // Another file is another animation, with nothing behind it.
      await set(page, { name: 'second' })
      await expect.poll(() => heard(page, 'ready')).toEqual([400])
      expect(await heard(page, 'error')).toHaveLength(1)
    })
  }
}

for (const [name, { file, app, client }] of Object.entries(frameworks)) {
  test(`${name}: a compiled machine receives an input through the component player`, async ({ page, browserName }) => {
    const root = fileURLToPath(new URL(`.site/${name}-machine-${browserName}/`, import.meta.url))
    const sources = `import first from './red.lottie?bloddie&state-machine=red&sound'\nexport const sources = { first }, size = {}`
    write(root, { 'index.html': pageOf(''), [file]: app, 'client.js': client, 'sources.js': sources })
    copyFileSync(new URL('../../site/src/anim/red.lottie', import.meta.url), root + 'red.lottie')
    await build(await configOf(name, 'free', root))
    const host = await serve(`${root}dist/`)
    try {
      await page.goto(host.url)
      await expect.poll(() => kinds(page)).toEqual([['hero', 'compiled']])
      const hero = page.locator('#hero')
      await hero.evaluate((it: any) => {
        it.addEventListener('stateMachineCustomEvent', (e: CustomEvent) => it.dataset.action = e.detail.eventName)
        it.player.stateMachineSetInput('here', true)
        it.player.stateMachineFireEvent('tap')
      })
      await expect(hero).toHaveAttribute('data-action', 'tapped')
    } finally { host.close() }
  })

  test(`${name}: a sound prop enables a compiled import after its first frame`, async ({ page }) => {
    const root = fileURLToPath(new URL(`.site/${name}-sound/`, import.meta.url))
    const picture = JSON.parse(readFileSync(new URL('../../vite/example/check.json', import.meta.url), 'utf8'))
    const song = sounding()
    const sources = `import first from './song.json?bloddie&sound'\nexport const sources = { first }, size = {}`
    write(root, { 'index.html': pageOf(''), [file]: app, 'client.js': client, 'sources.js': sources,
      'song.json': JSON.stringify({ ...picture, assets: [...(picture.assets ?? []), ...song.assets], layers: [...picture.layers, ...song.layers] }) })
    await build(await configOf(name, 'free', root))
    const host = await serve(`${root}dist/`)
    try {
      const { wrong, asked } = listen(page)
      const scores = () => asked.filter((url) => url.endsWith('.score'))
      await page.goto(`${host.url}index.html`)
      await expect.poll(() => kinds(page)).toEqual([['hero', 'compiled']])
      expect(scores()).toHaveLength(0)
      await set(page, { sound: true, volume: 0.4 })
      await expect.poll(scores).toHaveLength(1)
      await expect(page.locator('#hero')).toHaveAttribute('volume', '0.4')
      expect(wrong).toEqual([])
    } finally {
      host.close()
    }
  })

  for (const [i, [what, { sources }]] of Object.entries(needy).entries()) {
    test(`${name}: an app with ${what} keeps compiled imports when the source changes`, async ({ page }) => {
      const { wrong, asked } = listen(page)
      const root = fileURLToPath(new URL(`.site/${name}-needy-${i}/`, import.meta.url))
      write(root, { 'index.html': pageOf(''), [file]: app, 'client.js': client, 'sources.js': sources })
      const said: string[] = []
      const hear = (text: string) => void said.push(text)
      const customLogger = { info: hear, warn: hear, warnOnce: hear, error: hear, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
      const before = process.env.NODE_ENV
      await build({ ...(await configOf(name, 'free', root)), logLevel: 'info', customLogger })
      if (before === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = before
      expect(said.join('\n')).toContain('line.json: compiled for raster')
      const host = await serve(`${root}dist/`)
      await page.goto(`${host.url}index.html`)
      await expect.poll(() => kinds(page)).toEqual([['hero', 'engine']])
      await expect.poll(() => heard(page, 'ready')).toEqual([200])
      expect(asked.some(url => /line-.*\.bin/.test(url))).toBe(true)
      await set(page, { name: 'second' })
      await expect.poll(() => heard(page, 'ready')).toEqual([200, 400])
      expect(asked.some(url => what === 'a URL' ? url.endsWith('/orbit.json') : /orbit-.*\.bin/.test(url))).toBe(true)
      expect(page.workers()).toHaveLength(1)
      expect(wrong).toEqual([])
      host.close()
    })
  }
}

test('an event between listening and mounting is told once, and mounting again tells nothing', () => {
  const scope = globalThis as { customElements?: unknown; document?: unknown }
  scope.customElements = { get: () => true }
  scope.document = { readyState: 'complete' }
  try {
    const past = new Map<string, unknown>()
    const element = Object.assign(new EventTarget(), { past, hasAttribute: () => false })
    const fire = (type: string, detail: unknown) => (past.set(type, detail), element.dispatchEvent(new CustomEvent(type, { detail })))
    const said: unknown[] = []
    const say = (what: string) => (detail: unknown) => said.push([what, detail])
    const handlers = { onError: say('error'), onReady: [say('one'), say('two')], onReadyOnce: say('three') }
    fire('ready', 1)
    element.addEventListener('error', hear(handlers.onError))
    fire('error', 2)
    expect(said).toEqual([['error', 2]])
    for (let i = 0; i < 2; i++) mounted(element as any, handlers)
    expect(said).toEqual([['error', 2], ['one', 1], ['two', 1], ['three', 1]])
  } finally {
    delete scope.customElements
    delete scope.document
  }
})
