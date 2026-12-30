import { expect, test, type ConsoleMessage, type Page } from '@playwright/test'
import vue from '@vitejs/plugin-vue'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { build, createLogger, createServer, preview, type InlineConfig } from 'vite'
import { convert } from '../../core/src/apart.ts'
import { busy } from '../../core/src/busy.ts'
import { asksTooMuch, colorsOf, compile, opens, plan, scriptNeeds, stiffness, type Compiled } from '../../core/src/compiled.ts'
import type {} from '../../core/src/element.ts'
import type { Attributes } from '../../core/src/elements.ts'
import { loader } from '../../core/src/disk.ts'
import { archive, packed } from '../../core/src/images.ts'
import { conflict, follow, type Script } from '../../core/src/scripts.ts'
import { isOurs, served } from '../../core/src/vite.ts'
import { chirp, listen, sounding } from '../../player/test/chirp.ts'
import { font, sign } from '../../core/test/font.ts'
import { kinds, watch } from '../../core/test/page.ts'
import { serve } from '../../core/test/serve.ts'
import { apart } from './pixels.ts'
import { PLAYERS } from './players.ts'

const url = (player: string, page: string) => `http://localhost:${process.env.SERVER_PORT}/site/${player}/${page}.html`
const ready = (page: Page) => page.waitForFunction(() => [...document.querySelectorAll('bloddie-player')].every((each) => each.player?.info))

test('a large canvas gets as many pixels as its player can do with, unless the page says how many', async ({ page }) => {
  // The browser's canvas cannot draw fewer where the device is too slow, so it has the lower limit.
  for (const [player, most] of [['raster', 8_294_400], ['canvas', 2_073_600]] as const) {
    await page.goto(url(player, 'api'))
    await ready(page)
    const pixels = () => page.evaluate(() => {
      const { canvas } = document.querySelector('bloddie-player')!.player!
      return canvas.width * canvas.height
    })
    await page.evaluate(() => {
      const element = document.querySelector('bloddie-player')!
      // Whoever stands still is sharp. In Safari a canvas that was small before is only with this.
      element.setAttribute('adaptive-resolution', 'false')
      element.pause()
      element.style.cssText = 'width:3200px;height:3200px'
    })
    await expect.poll(async () => Math.abs((await pixels()) / most - 1), player).toBeLessThan(0.01)
    await page.evaluate(() => document.querySelector('bloddie-player')!.setAttribute('max-pixels', '4000000'))
    await expect.poll(async () => Math.abs((await pixels()) / 4e6 - 1), player).toBeLessThan(0.01)
    await page.evaluate(() => document.querySelector('bloddie-player')!.removeAttribute('max-pixels'))
    await expect.poll(async () => Math.abs((await pixels()) / most - 1), player).toBeLessThan(0.01)
  }
})

for (const player of PLAYERS) {
  test(`${player}: what breaks off or is refused is tried again, and the first picture stays if that does not help`, async ({ browser }) => {
    let [bad, fault, times, asked] = [/^/, '', 0, 0]
    const host = await serve(new URL('.site/standalone/dist', import.meta.url).pathname, (file, response) => {
      if (!bad.test(file) || ++asked > times) return false
      const data = readFileSync(file)
      if (fault === 'refused') response.writeHead(503, { 'cache-control': 'no-store' }).end()
      else response.write(data.subarray(0, data.length >> 1), () => setTimeout(() => response.destroy(), 20))
      return true
    })
    for (const file of [/\/(worker|raster|canvas)-(?!images)[^/]*\.js$/, /\.wasm$/, /\/marked-[^/]*$/]) {
      for (const [how, often, end, picture] of [['cut', 1, 'ready', 'hidden'], ['cut', 99, 'error', 'visible'], ['refused', 1, 'ready', 'hidden'], ['refused', 99, 'error', 'visible']] as const) {
        const says = `${file} ${how} ${often} times`
        ;[bad, fault, times, asked] = [file, how, often, 0]
        // With a cache of its own.
        const page = await browser.newPage()
        await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
          for (const type of ['ready', 'error']) document.querySelector('bloddie-player')!.addEventListener(type, () => (document.title = type))
        }))
        await page.goto(`${host.url}${player}/api.html`)
        await expect(page, says).toHaveTitle(end)
        await expect(page.locator('bloddie-player img[data-still]'), says).toHaveCSS('visibility', picture)
        expect(asked, says).toBeGreaterThan(1)
        await page.close()
      }
    }
    host.close()
  })
}

test('scripts find the same in every player', async ({ page }) => {
  test.setTimeout(60_000)
  const all: Record<string, unknown> = {}
  for (const player of PLAYERS) {
    // Listeners are there before the element is.
    await page.addInitScript(() => {
      const log: unknown[] = ((window as any).log = [])
      const own = customElements.define
      customElements.define = function (name, type, ...rest) {
        const element = document.querySelector('#api')
        for (const event of ['ready', 'loop', 'complete', 'error']) element?.addEventListener(event, (e: any) => log.push([event, e.detail]))
        own.call(this, name, type as any, ...rest)
      }
    })
    await page.goto(url(player, 'api'))
    // 60 frames at 60 a second, twice as fast, twice.
    await page.waitForFunction(() => (window as any).log.some(([event]: string[]) => event === 'complete'))
    all[player] = await page.evaluate(async () => {
      const element = document.querySelector('bloddie-player')!
      const player = element.player!
      const said: unknown[] = [...(window as any).log]
      let frame = -1
      player.on('frame', (at) => (frame = at))
      const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
      /** Where it stands, once it does. */
      const stands = async () => {
        for (let last = -2; last !== frame; await wait(150)) last = frame
        return Math.round(frame * 100) / 100
      }
      const plays = async () => {
        const before = frame
        await wait(200)
        return frame !== before
      }
      player.set({ loop: true })
      player.stop()
      element.play()
      said.push(['plays', await plays()])
      element.pause()
      await wait(100)
      const at = frame
      said.push(['pauses', !(await plays()) && frame === at])
      // Seeking tells of a frame only while it plays, so it plays without moving.
      player.setSpeed(0)
      element.play()
      for (const to of [17.5, 1000, -5]) {
        player.seek(to)
        said.push(['seek', to, await stands()])
      }
      player.setSegment('middle "part"')
      player.seek(0)
      said.push(['marker', await stands()])
      player.setSegment([10, 14])
      player.seek(100)
      said.push(['segment', await stands()])
      player.setSegment(null)
      element.setAttribute('loop', '1')
      element.setAttribute('direction', '-1')
      const end = new Promise((done) => element.addEventListener('complete', done, { once: true }))
      element.setAttribute('speed', '4')
      await end
      said.push(['backwards', await stands()])
      player.setSlot('none', { k: 1 })
      player.setSegment('nowhere')
      await wait(100)
      said.push(...(window as any).log.slice(-2).map(([event, error]: [string, Error]) => [event, error.message]))
      return said
    })
  }
  expect((all.engine as unknown[]).length).toBeGreaterThan(12)
  expect(all.engine).toContainEqual(['marker', 20])
  // The one before the last is about a slot, which compiled files do not have.
  const rest = (said: unknown) => (said as unknown[]).toSpliced(-2, 1)
  expect(rest(all.raster)).toEqual(rest(all.engine))
  expect(rest(all.canvas)).toEqual(rest(all.engine))
})

test('what only the engine can do is said once, with what to write', async ({ page }) => {
  for (const player of ['raster', 'canvas']) {
    const said: string[] = []
    // Firefox does not put the text of an error into that of the message.
    const hear = async (message: ConsoleMessage) => {
      if (/^bloddie:/.test(message.text())) said.push(await message.args()[1]!.evaluate((error: Error) => error.message))
    }
    page.on('console', hear)
    await page.goto(url(player, 'fits'))
    await ready(page)
    await page.evaluate(() => {
      const [one, other] = document.querySelectorAll('bloddie-player')
      // Taking off what is not there is no mistake.
      one!.player!.setSlot('color', null)
      one!.setAttribute('theme', '')
      for (const name of ['color', 'size', 'color']) one!.player!.setSlot(name, { k: 1 })
      for (const theme of ['dark', 'light']) one!.setAttribute('theme', theme)
      other!.src = { v: '5.9.0', fr: 60, ip: 0, op: 60, w: 9, h: 9, layers: [] }
    })
    await expect.poll(() => said.length).toBe(3)
    await page.waitForTimeout(300)
    expect(said.map((text) => /no setSlot|no themes|a new src/.exec(text)?.[0]).sort()).toEqual(['a new src', 'no setSlot', 'no themes'])
    for (const text of said) expect(text).toMatch(/add render="engine" to the tag, or import the file with "\?bloddie&render=engine"/)
    page.off('console', hear)
  }
})

test('state machines and sound are not there without the engine, and asking for them breaks nothing', async ({ page }) => {
  for (const player of ['raster', 'canvas']) {
    const said: string[] = []
    const hear = async (message: ConsoleMessage) => {
      if (message.type() === 'warning') said.push(await message.args()[0]!.evaluate((error) => `${error?.message ?? error}`))
    }
    const failed: Error[] = []
    page.on('console', hear)
    page.on('pageerror', (error) => failed.push(error))
    await page.goto(url(player, 'fits'))
    await ready(page)
    await page.evaluate(() => {
      const { player } = document.querySelector('bloddie-player')!
      player!.stateMachineSetInput('on', true)
      player!.stateMachineFireEvent('ping')
    })
    await expect.poll(() => said.length).toBeGreaterThan(0)
    await page.evaluate(async () => {
      const element = document.querySelector('bloddie-player')!
      const player = element.player!
      element.addEventListener('stateMachineStart', () => {})
      for (const [name, value] of [['sound', ''], ['volume', '0.5'], ['state-machine', ''], ['open-urls', '']] as const) element.setAttribute(name, value)
      player.set({ sound: true, volume: 0.5, loop: true })
      player.stateMachineStart('any')
      player.stateMachineStop()
      player.play()
      const frames = new Set<number>()
      // It goes on playing.
      await new Promise<void>((done) => player.on('frame', (frame) => frames.add(frame).size > 2 && done()))
    })
    expect(said).toEqual([expect.stringMatching(/^This player has no state machines.*add render="engine"/)])
    expect(failed).toEqual([])
    page.off('console', hear)
  }
})

test('Vue shows a compiled import with v-html, and leaves it alone when it renders again', async ({ page }, info) => {
  const root = info.outputPath('vue') + '/'
  mkdirSync(root, { recursive: true })
  writeFileSync(root + 'hero.json', readFileSync(new URL('../example/orbit.json', import.meta.url)))
  writeFileSync(root + 'index.html', '<div id="app"></div><script type="module" src="./main.js"></script>')
  writeFileSync(root + 'main.js', `import { createApp } from 'vue'\nimport App from './App.vue'\ncreateApp(App).mount('#app')`)
  writeFileSync(root + 'App.vue', `<script setup>
import { ref } from 'vue'
import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie&render=raster'
const html = markup(hero, { id: 'hero', autoplay: true, loop: true })
const count = ref(0)
</script>
<template><button @click="count++">{{ count }}</button><div v-html="html" :title="count" style="width:200px" /></template>`)
  const { default: bloddie } = await import('bloddie/vite')
  const config = { root, configFile: false, base: './', logLevel: 'error', cacheDir: root + 'cache', plugins: [vue(), bloddie()] } satisfies InlineConfig
  await build(config)
  const host = await serve(root + 'dist')
  const server = await createServer({ ...config, base: '/', server: { host: '127.0.0.1', port: 0, watch: null, ws: false, hmr: false } })
  try {
    await server.listen()
    for (const url of [`${host.url}index.html`, server.resolvedUrls!.local[0]!]) {
      const { wrong } = watch(page)
      await page.goto(url)
      await expect.poll(() => kinds(page)).toEqual([['hero', 'compiled']])
      await expect(page.locator('#hero>img')).toHaveCSS('visibility', 'hidden')
      await page.evaluate(() => ((window as any).before = document.querySelector('#hero')))
      await page.getByRole('button').click()
      await expect(page.getByTitle('1')).toBeVisible()
      expect(await page.evaluate(() => (window as any).before === document.querySelector('#hero'))).toBe(true)
      expect(wrong).toEqual([])
    }
  } finally {
    host.close()
    await server.close()
  }
  rmSync(root, { recursive: true })
})

test('every player shows the same frame in the same place', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 2600 })
  const shots: Buffer[] = []
  for (const player of PLAYERS) {
    await page.goto(url(player, 'fits'))
    await ready(page)
    await page.evaluate(() => document.querySelectorAll('bloddie-player').forEach((each) => each.player!.seek(73.5)))
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('bloddie-player>img')].every((still) => still.style.visibility === 'hidden'))
    await page.evaluate(() => document.querySelectorAll('bloddie-player').forEach((each) => each.player!.seek(73.5)))
    await page.waitForTimeout(400)
    shots.push(await page.screenshot())
  }
  for (const shot of shots.slice(1)) expect((await apart(page, shots[0]!, shot)).visible).toBeLessThan(0.002)
})

test('a page has one wasm file, and none of the engine', async ({ page }) => {
  const all = new Set<string>()
  page.context().on('request', (request) => all.add(request.url().replace(/.*\/|-[\w-]+(?=\.\w+$)/g, '')))
  await page.goto(url('raster', 'moving'))
  await ready(page)
  await page.waitForTimeout(300)
  expect([...all].filter((name) => /wasm|bin|json|raster|canvas|worker/.test(name)).sort()).toEqual(['drawings.wasm', 'hero.bin', 'raster.js'])
})

const film = (facts: Record<string, number> = {}): Compiled => ({ film: { data: new Uint8Array(1), facts } })
const page = (all: [Attributes, Compiled?][], render: 'raster' | 'canvas' | 'engine' = 'raster', needs?: string) =>
  plan(all.map(([attributes, it = film()], i) => ({ name: `${i}.json`, attributes, compile: async () => it })), { render, needs })

test('one player for a whole page: the smallest that can play all of it', async () => {
  expect(await page([[{}], [{}, film({ stroke: 1 })]])).toMatchObject({ backend: 'raster', build: 'lines' })
  expect(await page([[{}, film({ image: 1 })], [{}, film({ blur: 1 })]])).toMatchObject({ build: 'all' })
  expect(await page([[{}], [{}]], 'canvas')).toMatchObject({ backend: 'canvas', build: 'clock' })
  // The rasterizer has to be there anyway.
  const both = await page([[{ render: 'canvas' }], [{ render: 'raster' }]])
  expect(both).toMatchObject({ backend: 'raster', notes: [expect.stringMatching(/another/), undefined] })
  expect(await page([[{ render: 'canvas' }], [{}]], 'engine')).toMatchObject({ backend: 'engine' })
  // What browsers would show differently, or too slowly.
  for (const [name, much] of Object.entries({ blur: 1, cut: 1, layers: 40, area: 9, draw: 3000 })) expect(await page([[{}, film({ [name]: much })], [{}]], 'canvas')).toMatchObject({ backend: 'raster', notes: [expect.stringMatching(/^it /), expect.stringMatching(/another/)] })
  expect(await page([[{}, film({ draw: 300, clip: 9, area: 2 })]], 'canvas')).toMatchObject({ backend: 'canvas' })
  // Where one needs the engine, all get it, and nothing is compiled for nothing.
  for (const other of [{ render: 'engine' }, { onclick: `this.src = 'b.json'` }] satisfies Attributes[]) {
    const never = { name: 'a.json', attributes: {}, compile: () => Promise.reject(new Error('this is slow')) }
    expect(await plan([never, { name: 'b.json', attributes: other, compile: async () => film() }], { render: 'raster', needs: undefined })).toMatchObject({ backend: 'engine', reasons: [expect.stringMatching(/^b\.json on the same page/), expect.not.stringMatching(/^b\.json/)] })
  }
  expect(await page([[{}], [{}, { problem: 'it is odd' }]])).toMatchObject({ backend: 'engine', reasons: [expect.stringMatching(/1\.json.*odd/), 'it is odd'] })
  expect(await page([[{ onclick: 'this.pause()' }]])).toMatchObject({ backend: 'raster' })
})

test('scripts that need the live player are found', async () => {
  const hero = [{ id: 'hero', class: 'big' }]
  const needs = (code: string) => scriptNeeds({ scripts: [script('a.js', code)], engine: [] }, hero)
  for (const code of [
    `x.innerHTML = '<bloddie-player src="a.json">'`, `document.createElement("bloddie-player")`, `/*#__PURE__*/ _jsx("bloddie-player", { src })`, `(0, r.jsxs)('bloddie-player', {})`, `_createElementBlock("bloddie-player", _hoisted_1)`,
    `const h = q('.big'); h.src = other`, `q('bloddie-player').setAttribute('src', x)`, `q('#hero').player.info.warnings`,
  ]) expect(needs(code), code).toBeTruthy()
  for (const code of [`q('#hero').play()`, `q('bloddie-player').player.seek(3)`, `image.src = 'a.png'`, `q('#heroes').src = 1`, `q('#hero').src === 'x'`]) expect(needs(code), code).toBeUndefined()

  // What they import, however far away.
  const folder = '/site/node_modules/bloddie/dist/'
  const modules: Record<string, string[]> = {
    '/site/a.js': ['/site/b.js'], '/site/b.js': [`${folder}index.js`, '/site/x.json?bloddie&loop&render=raster', '/site/y.json?bloddie&render=css'],
    '/site/c.js': ['/site/z.json?bloddie&loop', '/site/a.css'], '/site/d.js': ['/site/node_modules/bloddie/dist/plugins/element.js'],
    // As Rspack has them on Windows.
    'C:\\site\\w.js': ['C:\\site\\node_modules\\bloddie\\dist\\index.js'],
  }
  const said = (...ids: string[]) => follow(ids, { at: (id) => id, isOurs: (id) => isOurs(id, ['/site/node_modules/bloddie/dist/plugins/']), name: (path) => path.replace('/site/', ''), read: async (id) => ({ code: id, imports: modules[id] ?? [] }) })
  expect(await said('/site/a.js')).toMatchObject({ scripts: [{ name: 'a.js', imports: [{ name: 'b.js' }] }, { name: 'b.js', imports: [] }], element: false, engine: ['b.js imports the player'], compiled: [{ path: '/site/x.json', backend: 'raster', colors: {}, who: 'b.js imports x.json with "render=raster"' }] })
  expect(await said('/site/c.js')).toMatchObject({ element: true, engine: ['c.js imports z.json'], compiled: [] })
  expect(await said('/site/d.js')).toMatchObject({ element: true, engine: ['d.js imports the player'] })
  expect(await said('C:\\site\\w.js')).toMatchObject({ element: false, engine: [expect.stringMatching(/w\.js imports the player$/)] })
  expect([isOurs('C:/x/dist/a.js', ['C:\\x\\dist\\']), isOurs('C:\\x\\dist\\a.js', ['C:/x/dist/']), served('C:/x/a.js'), served('/x/a.js')]).toEqual([true, true, '@fs/C:/x/a.js', '@fs/x/a.js'])
  expect(conflict(await said('/site/a.js'))).toMatch(/x\.json with "render=raster", but b\.js imports the player/)
  expect([conflict(await said('/site/c.js')), scriptNeeds(await said('/site/c.js'), hero)]).toEqual([undefined, 'a script needs the engine: c.js imports z.json'])
})

const script = (name: string, code: string, imports: Script[] = []): Script => ({ name, code, imports, library: name.startsWith('node_modules/') })

test('only what may be an animation counts, and the report has the line', async () => {
  const needs = (scripts: Script[], attributes: Attributes = { id: 'hero', class: 'big box' }) => scriptNeeds({ scripts, engine: [] }, [attributes])
  const hero = `const hero = q('#hero')\n`
  // Something else, by how the script gets it.
  for (const code of [
    `const i = new Image(); i.src = a`, `let i; i = document.createElement('img'); i.src = a`, `new Audio().src = a`, `const i = document.querySelector('#photo'); i.src = a`,
    `document.querySelector('.box img').src = a`, `document.getElementById('photo').setAttribute('src', a)`, `document.querySelectorAll('img[data-src]').forEach((i) => { i.src = i.dataset.src })`,
    `for (const i of document.querySelectorAll('.photo')) i.src = a`, `class A { constructor(src) { this.src = src } }`, `this.i = new Image; if (a) { this.i.src = a }`,
    `let i = null\ni = this.root.querySelector('iframe')\ni.src = a`,
  ]) expect(needs([script('a.js', hero + code)]), code).toBeUndefined()
  for (const code of [
    `hero.src = a`, `hero?.setAttribute('src', a)`, `document.querySelector('.big').src = a`, `document.querySelector('.photo, .box').src = a`, `document.querySelector('main > :first-child').src = a`,
    `document.getElementById('hero').src = a`, `let i = new Image(); i = hero; i.src = a`, `const i = new Image(); const f = (i) => { i.src = a }`, `const i = document.querySelector('#frame').firstChild; i.src = a`,
    `hero.onclick = function () { this.src = a }`, `for (const i of [hero]) i.src = a`, `const i = document.querySelector('#photo') ?? hero; i.src = a`, `document.querySelectorAll('.box').forEach((i) => { i.src = a })`,
  ]) expect(needs([script('a.js', hero + code)]), code).toMatch(/^a\.js needs the engine for a new src \(a\.js:2\)$/)

  // Elements go to what a module imports, and to what imports it, but not to a package that does not know them.
  const swap = script('swap.js', '\n\nexport default (it) => { it.src = a }')
  const library = script('node_modules/x/x.js', 'x.hero.src = x.box; it.src = a; "type"; q(".svg"); d.getElementById("own")')
  const main = script('main.js', hero, [script('all.js', '', [swap]), library])
  expect(needs([main, ...main.imports, swap])).toBe('main.js needs the engine for a new src (swap.js:3)')
  expect(needs([main, library])).toBeUndefined()
  expect(needs([main, library], { class: 'type' })).toBeUndefined()
  for (const it of [{ class: 'svg' }, { id: 'own' }]) expect(needs([main, library], it)).toBe('node_modules/x/x.js needs the engine for a new src (node_modules/x/x.js:1)')
  const shown = script('shown.js', `export const hero = q('#hero')`)
  const user = script('user.js', 'hero.src = a', [shown])
  expect(needs([user, shown])).toBe('shown.js needs the engine for a new src (user.js:1)')
  const photos = script('photos.js', 'it.src = a')
  expect(needs([script('main.js', '', [shown, photos]), shown, photos])).toBeUndefined()

  // Nor do comments, which bundlers may leave in the code.
  const quiet = await follow(['a.js'], { at: (id) => id, isOurs: () => false, name: (path) => path, read: async () => ({ code: `/** hero.src = a */\n${hero}  // hero.src = a\nhero.play()`, imports: [] }) })
  expect([quiet.scripts[0]!.code.split('\n').length, needs(quiet.scripts)]).toEqual([4, undefined])

  // As it was written, not as it was printed for browsers, and with the column where a line is long.
  const written = { ...script('a.ts', `const hero = q("#hero");\nhero.src = "a";\nhero.src = "b";`), source: () => `// One\ntype A = 1\nconst hero = q('#hero')\n\nif (0) hero!.src='a'` }
  expect(needs([written])).toBe('a.ts needs the engine for a new src (a.ts:5)')
  expect(needs([script('a.js', `${hero.trim()};${' '.repeat(300)}hero.src = a`)])).toBe('a.js needs the engine for a new src (a.js:1:325)')
})

test('a build takes what an earlier one has compiled, unless something is new', async ({}, info) => {
  const cache = info.outputPath('cache')
  const file = new URL('../example/hero.json', import.meta.url).pathname
  const source = readFileSync(file)
  const load = loader(file, async (image) => image)
  const first = await compile(source, cache, { load })
  const [name] = readdirSync(cache)
  expect(readdirSync(cache).length).toBe(1)
  expect(await compile(source, cache, { load })).toEqual(first)
  // It is the kept file that was read.
  const kept = JSON.parse(readFileSync(`${cache}/${name}`, 'utf8'))
  writeFileSync(`${cache}/${name}`, JSON.stringify({ ...kept, facts: { kept: 1 } }))
  expect((await compile(source, cache, { load })).film!.facts).toEqual({ kept: 1 })
  // An image next to it has changed.
  writeFileSync(`${cache}/${name}`, JSON.stringify({ ...kept, facts: { kept: 1 }, images: { 'example/hero.json': 'other' } }))
  expect((await compile(source, cache, { load })).film!.facts).toEqual(first.film!.facts)
  await compile(Buffer.concat([source, Buffer.from('\n')]), cache, { load })
  expect(readdirSync(cache).length).toBe(2)
  expect((await compile(Buffer.from('{'), cache, { load })).problem).toBeTruthy()
})

/** Pictures of 100 by 100, 10 frames at 30 per second, each of which was once compiled into something else. The compiler compares what it made. */
const square = (x: number, k: number[], bm = 0) => ({
  ty: 'gr',
  it: [
    { ty: 'rc', p: { a: 0, k: [x, 50] }, s: { a: 0, k: [40, 70] }, r: { a: 0, k: 0 } },
    { ty: 'fl', bm, c: { a: 0, k }, o: { a: 0, k: 100 } },
    { ty: 'tr' },
  ],
})
const shape = (ks: object, shapes: object[], more = {}) => ({ ty: 4, ind: 1, ip: 0, op: 10, st: 0, ks, shapes, ...more })
const corners = (t: number, ...v: number[][]) => ({ t, h: 1, s: [{ c: true, v, i: v.map(() => [0, 0]), o: v.map(() => [0, 0]) }] })
const HARD: Record<string, { layers: object[]; assets?: object[] }> = {
  'a layer in a turned composition has a place of its own': {
    layers: [{ ty: 0, ind: 1, refId: 'a', w: 100, h: 100, ip: 0, op: 10, st: 0, ks: { r: { a: 0, k: 20 }, p: { a: 0, k: [60, 40] }, a: { a: 0, k: [50, 50] } } }],
    assets: [{ id: 'a', layers: [shape({ p: { a: 0, k: [20, 10] } }, [square(25, [1, 0, 0])])] }],
  },
  'what jumps between two frames jumps there': {
    layers: [shape({ p: { a: 1, k: [{ t: 0, s: [-20, 0], h: 1 }, { t: 3.4, s: [20, 0], h: 1 }, { t: 6.7, s: [0, 0] }] } }, [square(50, [1, 0, 0])])],
  },
  'a mask gets other corners': {
    layers: [
      shape({}, [square(50, [1, 0, 0])], {
        hasMask: true,
        masksProperties: [{ mode: 'a', inv: false, o: { a: 0, k: 100 }, pt: { a: 1, k: [corners(0, [0, 0], [90, 0], [90, 90], [0, 90]), corners(5, [0, 0], [90, 0], [0, 90])] } }],
      }),
    ],
  },
  'a color that is mixed sees what is in its own layer only': {
    layers: [shape({ o: { a: 0, k: 40 } }, [square(60, [0, 1, 0], 1)]), shape({}, [square(40, [1, 0, 0])])],
  },
  'a line grows from nothing, and is nothing again': {
    layers: [
      shape({}, [
        {
          ty: 'gr',
          it: [
            { ty: 'sh', ks: { a: 0, k: { c: false, v: [[20, 20], [80, 80]], i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]] } } },
            { ty: 'tm', m: 1, o: { a: 0, k: 0 }, s: { a: 1, k: [{ t: 5, s: [0], i: { x: [0.6], y: [1] }, o: { x: [0.3], y: [0] } }, { t: 9, s: [100] }] }, e: { a: 1, k: [{ t: 1, s: [0], i: { x: [0.6], y: [1] }, o: { x: [0.3], y: [0] } }, { t: 5, s: [100] }] } },
            { ty: 'st', lc: 2, lj: 2, w: { a: 0, k: 12 }, c: { a: 0, k: [0, 0, 1] }, o: { a: 0, k: 100 } },
            { ty: 'tr' },
          ],
        },
      ]),
    ],
  },
}

/** Styles on a layer that turns and grows from half its size, and on what is in it a layer of `shapes`. */
const styled = (shapes: object[], sy: object[], more: object = {}) => ({
  assets: [{ id: 'a', layers: [shape({}, shapes)] }],
  layers: [
    { ty: 0, refId: 'a', w: 100, h: 100, ip: 0, op: 10, st: 0, sy, ...more, ks: { a: { a: 0, k: [50, 50] }, p: { a: 0, k: [50, 50] }, r: { a: 0, k: 30 }, s: { a: 1, k: [{ t: 0, s: [50, 50], i: { x: [0.7], y: [1] }, o: { x: [0.3], y: [0] } }, { t: 9, s: [70, 70] }] } } },
    { ty: 1, ip: 0, op: 10, st: 0, ks: {}, sw: 100, sh: 100, sc: '#ffcc88' },
  ],
})
const box = (x: number, wide: number, color: number[], o = 100) => ({ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [x, 50] }, s: { a: 0, k: [wide, 80] }, r: { a: 0, k: 9 } }, { ty: 'fl', c: { a: 0, k: color }, o: { a: 0, k: o } }, { ty: 'tr' }] })
const values = (all: Record<string, unknown>) => Object.fromEntries(Object.entries(all).map(([name, k]) => [name, { a: 0, k }]))
const line = { ty: 0, ...values({ c: [1, 0, 0], s: 6 }) }
/** 1 is a shadow and 2 one inside, 4 a glow inside. `bm` 6 multiplies, 12 is the opposite. */
const shade = (ty: number, bm: number) => ({ ty, ...values({ c: [0, 0.3, 0.6], o: 80, a: 120, s: 8, d: 9, ch: 0, bm, sr: 1 }) })
const two = [box(35, 40, [0.2, 1, 0.4]), box(65, 40, [0, 0, 0.4])]
Object.assign(HARD, {
  'a line around a layer': styled(two, [line]),
  'a line around what is translucent': styled([box(50, 60, [0, 1, 0], 40)], [line]),
  'a line around what masks leave': {
    layers: [{ ty: 1, ip: 0, op: 10, st: 0, ks: {}, sw: 100, sh: 100, sc: '#00ff00', sy: [line], hasMask: true, masksProperties: ['a', 'a', 's'].map((mode, i) => ({ mode, inv: false, o: { a: 0, k: 100 }, pt: { a: 0, k: { c: true, i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]], v: [[[20, 20], [80, 20], [20, 80]], [[80, 80], [40, 80], [80, 40]], [[28, 28], [48, 28], [28, 48]]][i] } } })) }],
  },
  'a shadow that multiplies': styled(two, [shade(1, 6)]),
  'a shadow inside': styled(two, [shade(2, 1)]),
  'a shadow inside that brightens': styled(two, [shade(2, 12)]),
  'a glow inside': styled(two, [shade(4, 1)]),
  'several styles': styled(two, [line, shade(1, 6), shade(2, 1)]),
  'an edge that moves inward': styled([box(50, 60, [0, 1, 0])], [], { ef: [{ ty: 5, mn: 'ADBE Simple Choker', ef: [{ v: { a: 0, k: 1 } }, { v: { a: 0, k: 7 } }] }] }),
})

Object.assign(HARD, {
  'what a matte hides stays hidden when the matte has faded out': {
    assets: [
      {
        id: 'a',
        layers: [
          { ...shape({ o: { a: 1, k: [{ t: 2, s: [100], i: { x: [0.8], y: [0.8] }, o: { x: [0.2], y: [0.2] } }, { t: 4, s: [0] }] } }, [square(70, [0, 0, 0])]), td: 1 },
          { ...shape({}, [square(40, [1, 0, 0])]), tt: 1 },
          shape({}, [square(10, [0, 0, 1])]),
        ],
      },
    ],
    // From frame 5 on everything is in a picture of its own, in which there never was a matte.
    layers: [{ ty: 0, refId: 'a', w: 100, h: 100, ip: 0, op: 10, st: 0, ks: {}, ef: [{ ty: 29, mn: 'ADBE Gaussian Blur 2', ef: [{ v: { a: 1, k: [{ t: 5, s: [0], i: { x: [0.8], y: [0.8] }, o: { x: [0.2], y: [0.2] } }, { t: 9, s: [20] }] } }, { v: { a: 0, k: 1 } }, { v: { a: 0, k: 0 } }] }] }],
  },
  'what comes just before the end is there at the end': { layers: [shape({}, [square(80, [1, 0, 0])], { op: 9.99 }), shape({}, [square(50, [0, 1, 0])])] },
  'edges that are cut twice are as soft as in the engine': {
    assets: [{ id: 'a', layers: [shape({}, [{ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [50, 2.5] }, s: { a: 0, k: [100, 5] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }, { ty: 'tr' }] }])] }],
    layers: Array.from({ length: 14 }, (_, i) => ({ ty: 0, refId: 'a', w: 100, h: 5, ip: 0, op: 10, st: 0, ks: { p: { a: 0, k: [0, i * 5.53 + 7.15] }, s: { a: 0, k: [100, 110.6] } } })),
  },
  'something tiny that is made large is in its place': {
    layers: [shape({ p: { a: 0, k: [50, 50] }, s: { a: 1, k: [{ t: 0, s: [10000, 10000], i: { x: [0.8], y: [0.8] }, o: { x: [0.2], y: [0.2] } }, { t: 9, s: [20000, 20000] }] } }, [{ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [0.027, 0.018] }, s: { a: 0, k: [0.3, 0.3] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }, { ty: 'tr', p: { a: 0, k: [0.012, -0.041] } }] }])],
  },
  'effects of the module for rare ones are there, as far as they are blurs and copies': {
    layers: [
      shape({ p: { a: 1, k: [{ t: 0, s: [0, 0], i: { x: [0.8], y: [0.8] }, o: { x: [0.2], y: [0.2] } }, { t: 9, s: [40, 0] }] } }, [square(30, [1, 0, 0])], { ef: [{ ty: 5, mn: 'ADBE Echo', ef: [-0.06, 3, 1, 0.6, 5].map((k) => ({ v: { a: 0, k } })) }] }),
      shape({}, [square(60, [0, 0, 1])], { ef: [{ ty: 5, mn: 'ADBE Box Blur2', ef: [6, 2, 1, 0].map((k) => ({ v: { a: 0, k } })) }] }),
    ],
  },
  'a rare effect that nobody can see does not matter': { layers: [shape({}, [square(50, [1, 0, 0])], { ef: [{ ty: 5, mn: 'ADBE Sharpen', ef: [{ v: { a: 0, k: 40 } }] }] })] },
  'a wide line that goes a little over the start of its path is round there': {
    layers: [
      shape({}, [
        {
          ty: 'gr',
          it: [
            { ty: 'sh', ks: { a: 0, k: { c: false, v: [[10, 80], [10, 20], [90, 20], [90, 80]], i: [[0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0]] } } },
            { ty: 'tm', m: 1, o: { a: 0, k: 181 }, s: { a: 0, k: 0 }, e: { a: 0, k: 50 } },
            { ty: 'st', lc: 2, lj: 2, w: { a: 0, k: 16 }, c: { a: 0, k: [0, 0, 1] }, o: { a: 0, k: 100 } },
            { ty: 'tr' },
          ],
        },
      ]),
    ],
  },
})

const ease = { i: { x: [0.7], y: [1] }, o: { x: [0.3], y: [0] } }
const grows = (from: number, to: number) => ({ a: 1, k: [{ t: 0, s: [from], ...ease }, { t: 9, s: [to] }] })
const way = (c: boolean, ...v: number[][]) => ({ ty: 'sh', ks: { a: 0, k: { c, v, i: v.map(() => [0, 0]), o: v.map(() => [0, 0]) } } })
const trim = (s: object, e: object) => ({ ty: 'tm', m: 1, o: { a: 0, k: 0 }, s, e })
const pen = (w: number, lc = 1, lj = 1) => ({ ty: 'st', lc, lj, ml: 10, w: { a: 0, k: w }, c: { a: 0, k: [0, 0, 1] }, o: { a: 0, k: 100 } })
const still = (k: unknown) => ({ a: 0, k })
const inside = (it: object[], tr: object = {}) => ({ ty: 'gr', it: [...it, { ty: 'tr', ...tr }] })
const effect = (ty: number, mn: string, all: unknown[]) => ({ ef: [{ ty, mn, ef: all.map((k) => ({ v: typeof k === 'object' && 'a' in k! ? k : { a: 0, k } })) }] })
const moves = { p: { a: 1, k: [{ t: 0, s: [-30, 0], ...ease }, { t: 9, s: [30, 0] }] } }
const brush = (end: object) => ({
  ...effect(22, 'ADBE Stroke', [1, 0, 1, [1, 1, 1, 1], 9, 0.75, 1, 0, end, 15, 3]),
  hasMask: true,
  masksProperties: [{ mode: 'n', inv: false, o: still(100), pt: { a: 0, k: { c: false, v: [[10, 80], [50, 10], [90, 80]], i: [[0, 0], [-30, 0], [0, 0]], o: [[0, 0], [30, 0], [0, 0]] } } }],
})
Object.assign(HARD, {
  'a matte plays the composition of what it cuts at another time': {
    assets: [{ id: 'a', layers: [shape(moves, [square(40, [1, 0, 0])], { op: 99 })] }],
    layers: [
      { ty: 0, refId: 'a', w: 100, h: 100, ip: 0, op: 10, st: -4, ks: {}, td: 1 },
      { ty: 0, refId: 'a', w: 100, h: 100, ip: 0, op: 10, st: 0, ks: {}, tt: 1 },
    ],
  },
  'a path that is flat is trimmed too': { layers: [shape({}, [inside([inside([way(false, [10, 10], [90, 90])], { p: still([0, 50]), s: still([100, 0]) }), trim(still(0), grows(10, 60)), pen(12)])])] },
  'a path swings back before it moves': {
    layers: [shape({}, [inside([{ ty: 'sh', ks: { a: 1, k: [0, 9].map((t, i) => ({ t, s: [{ c: true, v: [[30, 30], [50 + i * 30, 30], [50 + i * 30, 70], [30, 70]], i: Array(4).fill([0, 0]), o: Array(4).fill([0, 0]) }], i: { x: 0.7, y: 1 }, o: { x: 0.3, y: -0.9 } })) } }, { ty: 'fl', c: still([1, 0, 0]), o: still(100) }])])],
  },
  'a trim that leaves everything is around one that does not': {
    layers: [
      shape({}, [
        inside([
          inside([
            way(true, [50, 40], [56, 60], [44, 60]),
            { ty: 'tm', m: 1, o: { a: 1, k: [{ t: 0, s: [-113], ...ease }, { t: 3, s: [247], ...ease }, { t: 5, s: [1156], ...ease }, { t: 9, s: [900] }] }, s: { a: 1, k: [{ t: 1, s: [0], ...ease }, { t: 4, s: [50] }] }, e: { a: 1, k: [{ t: 0, s: [14], ...ease }, { t: 4, s: [66] }] } },
          ]),
          trim(still(0), still(100)),
          pen(3, 2, 2),
        ]),
      ]),
    ],
  },
  'a closed path that a trim leaves whole has all its corners': { layers: [shape({}, [inside([way(true, [30, 20], [42, 75], [18, 75]), way(true, [70, 20], [82, 75], [58, 75]), { ...trim(grows(0, 45), still(100)), m: 2 }, pen(20)])])] },
  'a dot is at the very end of a line': { layers: [shape({}, [inside([{ ty: 'sh', ks: still({ c: false, v: [[43.25, 29.25], [56.013, 34.2]], i: [[0, 0], [-4.86, 8.418]], o: [[0, 5.4], [0, 0]] }) }, trim(still(99.99), still(100)), pen(11.839, 2)])])] },
  'corners that are next to each other stay two': { layers: [shape(moves, [inside([way(false, [42, 80], [50, 20], [50.001, 20.001], [58, 80]), pen(6)])])] },
  'a blur repeats the edge': { layers: [{ ty: 1, ip: 0, op: 10, st: 0, ks: moves, sw: 60, sh: 60, sc: '#00ff00', ...effect(29, 'ADBE Gaussian Blur 2', [20, 1, 1]) }] },
  'a blur repeats the edge of what a matte leaves': {
    assets: [{ id: 'a', layers: [{ ...shape({ o: still(60) }, [square(40, [0, 0, 0])]), td: 1 }, { ...shape({}, [square(55, [1, 0, 0])]), tt: 1 }] }],
    layers: [{ ty: 0, refId: 'a', w: 100, h: 100, ip: 0, op: 10, st: 0, ks: moves, ...effect(29, 'ADBE Gaussian Blur 2', [20, 1, 1]) }],
  },
  'a blur goes one way': { layers: [shape(moves, [square(40, [1, 0, 0])], effect(29, 'ADBE Gaussian Blur 2', [30, 2, 0]))] },
  'a color is mixed with what is below its layer': { layers: [shape(moves, [square(60, [0, 1, 0], 1), square(20, [1, 1, 0])]), shape({}, [square(40, [1, 0, 0])])] },
  'a color is mixed with what is below its layer once that has faded in': {
    layers: [shape({ o: { a: 1, k: [{ t: 0, s: [0], ...ease }, { t: 4, s: [100] }] } }, [square(60, [0, 1, 0], 1), square(20, [1, 1, 0])]), shape({}, [square(40, [1, 0, 0])])],
  },
  'edges that are cut twice are as soft as in the engine, if they are there for a moment only': {
    assets: [{ id: 'a', layers: [shape({}, [inside([{ ty: 'rc', p: still([50, 2.5]), s: still([100, 5]), r: still(0) }, { ty: 'fl', c: still([1, 0, 0]), o: still(100) }])])] }],
    layers: Array.from({ length: 14 }, (_, i) => ({ ty: 0, refId: 'a', w: 100, h: 5, ip: 0, op: 2, st: 0, ks: { p: still([0, i * 5.53 + 7.15]), s: still([100, 110.6]) } })),
  },
  'a brush shows more and more, and nothing before it begins': { layers: [shape({}, [square(90, [1, 0, 0])], brush({ a: 1, k: [{ t: 0.003, s: [0], ...ease }, { t: 9, s: [100] }] })), shape({}, [square(10, [0, 0, 1])])] },
})

test('what is hard to compile looks as in the engine', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'no browser takes part')
  // Each draws a hundred moments twice, which takes about a second.
  test.slow()
  const all = await Promise.all(Object.entries(HARD).map(async ([name, it]) => ({ name, made: await convert(Buffer.from(JSON.stringify({ w: 100, h: 100, fr: 30, ip: 0, op: 10, ...it })), { film: true }) })))
  for (const { name, made } of all) {
    expect.soft(made.filmProblem, name).toBeUndefined()
    expect.soft(made.film?.facts.off, name).toBeLessThanOrEqual(1)
  }
  // Others needed so many moments that they were looked at up to 8 times, and most did not fit even then.
  for (const name of ['a path swings back before it moves', 'a dot is at the very end of a line']) expect(all.find((it) => it.name === name)!.made.film?.facts.rounds, name).toBe(1)
  // A line that grows, and not the outline of it at every moment.
  expect(all.find(({ name }) => name.startsWith('a brush'))!.made.film!.data.length).toBeLessThan(700)
  const noise = shape({}, [square(50, [1, 0, 0])], { ef: [{ ty: 5, mn: 'ADBE Fractal Noise', ef: [{ v: { a: 0, k: 1 } }] }] })
  const { filmProblem } = await convert(Buffer.from(JSON.stringify({ w: 100, h: 100, fr: 30, ip: 0, op: 10, layers: [noise] })), { film: true })
  expect(filmProblem).toBe('it has a rare effect')
})

test('no file holds up a build: what takes too long is given up, and others go on', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'no browser takes part')
  const hero = readFileSync(new URL('../example/hero.json', import.meta.url))
  let turns = 0
  const beat = setInterval(() => turns++, 5)
  const all = await Promise.allSettled([
    convert(hero, { film: true }, 1),
    ...Array.from({ length: 6 }, () => convert(hero, { film: true })),
    convert(Buffer.from('{}'), { film: true }),
    convert(hero, { film: true }),
  ])
  clearInterval(beat)
  expect(all.map((it) => (it.status === 'rejected' ? it.reason.message : !!it.value.film))).toEqual(['it takes more than 0.001 s to compile', ...Array(6).fill(true), 'it is not a Lottie file', true])
  expect(turns, 'the process does other things meanwhile').toBeGreaterThan(5)
})

test('a script that writes a text for a while does not stop who looks at the file again', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'no browser takes part')
  const words = { ty: 5, ind: 1, ip: 0, op: 5, st: 0, ks: { p: { a: 0, k: [10, 50] } }, t: { d: { k: [{ t: 0, s: { s: 20, f: 'A', t: 'ab', j: 0, lh: 24, fc: [0, 0, 0] } }], x: 'var $bm_rt; $bm_rt = text.sourceText.slice(0, 1);' }, p: {}, m: { g: 1, a: { a: 0, k: [0, 0] } }, a: [] } }
  const line = shape({}, [{ ty: 'gr', it: [square(50, [1, 0, 0]).it[0], { ty: 'st', lc: 1, lj: 1, w: { a: 1, k: [{ t: 0, s: [1], i: { x: [0.7], y: [1] }, o: { x: [0.3], y: [0] } }, { t: 9, s: [9] }] }, c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }, { ty: 'tr' }] }])
  const file = { w: 100, h: 100, fr: 30, ip: 0, op: 10, fonts: { list: [{ fName: 'A', fFamily: 'A', fStyle: 'Regular' }] }, chars: ['a', 'b'].map((ch) => ({ ch, fFamily: 'A', style: 'Regular', size: 50, w: 60, data: { shapes: [square(20, [0, 0, 0])] } })), layers: [words, line] }
  const made = await convert(Buffer.from(JSON.stringify(file)), { still: { frame: 'first' }, elements: [] })
  expect(made.still?.svg).toBeTruthy()
  expect(made.elementsProblem).toBe('a line changes')
})

test('a slow build reports the latest progress and a fast build stays quiet', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'no browser takes part')
  const said: string[] = []
  const during = busy(text => said.push(text), 20)
  await during('compiling quick.json', async progress => progress(0.5, '50%'))
  expect(said).toEqual([])
  await during('compiling vessel.lottie', async progress => {
    progress(0.2, '20%')
    progress(0.45, '45%')
    await new Promise(done => setTimeout(done, 35))
  })
  expect(said).toEqual(['Still compiling vessel.lottie, 45%'])
})

test('what takes long says what it is doing, less and less often, and what is quick says nothing', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'no browser takes part')
  const said: string[] = []
  const during = busy((text) => said.push(text), 40)
  const work = (name: string, ms: number) => during(name, new Promise((done) => setTimeout(done, ms)))
  await work('compiling quick.json', 1)
  await work('compiling quick.json', 1)
  expect(said).toEqual([])
  await Promise.all(['a', 'b', 'c', 'd', 'e'].map((name) => work(`compiling ${name}.json`, 400)))
  expect(said[0]).toBe('Still compiling a.json, compiling b.json, compiling c.json, and 2 more')
  // At 40, 120 and 280 ms.
  expect(said.length).toBeLessThanOrEqual(3)
  const count = said.length
  await new Promise((done) => setTimeout(done, 400))
  expect(said).toHaveLength(count)
})

test('development shows what a build will, and a build says what became of each', async ({ page }, info) => {
  const root = info.outputPath('site') + '/'
  mkdirSync(root, { recursive: true })
  writeFileSync(root + 'hero.json', readFileSync(new URL('../example/hero.json', import.meta.url)))
  const tag = (more: string) => `<bloddie-player src="./hero.json" autoplay loop ${more}></bloddie-player>`
  writeFileSync(root + 'asked.html', tag('render="raster"'))
  writeFileSync(root + 'other.html', tag(''))
  // What a script does counts here, too.
  writeFileSync(root + 'script.html', tag('id="hero"') + `<script type="module" src="./script.js"></script>`)
  writeFileSync(root + 'script.js', `document.querySelector('#hero').player.info?.warnings`)
  writeFileSync(root + 'theme.html', tag('render="canvas" theme="dark"'))
  const { default: bloddie } = await import('bloddie/vite')
  const server = await createServer({ root, configFile: false, logLevel: 'error', cacheDir: root + 'cache', server: { host: '127.0.0.1', port: 0, watch: null, ws: false, hmr: false }, plugins: [bloddie({ css: false })] })
  try {
    await server.listen()
    const [url] = server.resolvedUrls!.local
    const wasm: string[] = []
    page.context().on('request', (request) => /wasm$/.test(request.url()) && wasm.push(request.url().replace(/.*\//, '')))
    for (const name of ['asked', 'other', 'script']) {
      await page.goto(`${url}${name}.html`)
      await ready(page)
    }
    expect(wasm.filter((name, i) => wasm.indexOf(name) === i)).toEqual(['drawings.wasm', 'engine.wasm'])
  } finally {
    await server.close()
  }
  const said: string[] = []
  const say = (text: string) => void said.push(text)
  const logger = { info: say, warn: say, warnOnce: say, error: () => {}, clearScreen: () => {}, hasErrorLogged: () => false, hasWarned: false }
  await build({ root, configFile: false, customLogger: logger, cacheDir: root + 'cache', build: { rollupOptions: { input: ['asked', 'other', 'theme'].map((name) => `${root}${name}.html`) } }, plugins: [bloddie({ css: false, render: 'canvas' })] })
  const text = said.join('\n')
  expect(text).toMatch(/hero\.json: compiled for raster, [\d.]+ KB -> [\d.]+ KB, still/)
  expect(text).toMatch(/hero\.json: compiled for canvas/)
  expect(text).toMatch(/hero\.json is not compiled: it has no theme "dark"/)
  rmSync(root, { recursive: true })
})

test('a compiled file can play sound, and a silent build says so', async ({ page }, info) => {
  const root = info.outputPath('site') + '/'
  mkdirSync(root, { recursive: true })
  const [line] = JSON.parse(readFileSync(new URL('../example/orbit.json', import.meta.url), 'utf8')).layers
  const file = sounding()
  writeFileSync(root + 'loud.json', JSON.stringify({ ...file, layers: [...file.layers, { ...line, ip: 0, op: 240 }] }))
  writeFileSync(root + 'still.json', JSON.stringify({ ...file, layers: [{ ...line, ip: 0, op: 240 }] }))
  writeFileSync(root + 'near.json', JSON.stringify(sounding('near.wav')))
  writeFileSync(root + 'near.wav', chirp())
  const tag = (src: string, more: string) => `<bloddie-player src="./${src}.json" autoplay loop style="width:100px" ${more}></bloddie-player>`
  const pages: Record<string, string> = {
    heard: tag('loud', 'sound volume="0.5"'), css: tag('loud', 'sound render="css"'), silent: tag('loud', ''), off: tag('loud', 'sound="false" render="raster"'), none: tag('still', 'sound'), near: tag('near', 'sound'),
    script: tag('loud', 'id="it" render="raster"') + `<script type="module" src="./script.js"></script>`,
  }
  writeFileSync(root + 'script.js', `addEventListener('click', () => document.querySelector('#it').setAttribute('sound', ''))`)
  for (const name in pages) writeFileSync(`${root}${name}.html`, pages[name]!)
  const { default: bloddie } = await import('bloddie/vite')
  const said: string[] = []
  const say = (text: string) => void said.push(text)
  const customLogger = { ...createLogger('silent'), info: say, warn: say, warnOnce: say }
  await build({ root, base: './', configFile: false, customLogger, cacheDir: root + 'cache', build: { rollupOptions: { input: Object.keys(pages).map((name) => `${root}${name}.html`) } }, plugins: [bloddie()] })
  const text = said.join('\n')
  expect(text).toMatch(/loud\.json: compiled for raster, .*sound .* separately; not CSS: CSS cannot play sound/)
  expect(text).toMatch(/loud\.json can't become CSS: CSS cannot play sound/)
  expect(text).toMatch(/loud\.json: CSS, .*, without sound/)
  expect(text).toMatch(/loud\.json: compiled for raster, .*, without sound/)
  expect(text).not.toMatch(/still\.json.*(sound|heard)/)
  await page.addInitScript(listen)
  const host = await serve(root + 'dist')
  const level = () => page.evaluate(() => Math.round(window.heard().level * 20) / 20)
  for (const [name, much] of [['heard', 0.25], ['css', 0.5], ['script', 0.5], ['near', 0.5]] as const) {
    await page.goto(`${host.url}${name}.html`)
    await page.locator('bloddie-player').click()
    await expect.poll(level, name).toBe(much)
  }
  host.close()
})

test('text in fonts of the project goes where the engine puts it, and slots keep their values', async ({ page }, info) => {
  const root = info.outputPath('site') + '/'
  mkdirSync(root + 'fonts', { recursive: true })
  writeFileSync(root + 'fonts/sample.woff2', font({}, 'woff2'))
  const slotted = { slots: { ink: { p: { a: 0, k: [0, 0.4, 1] } }, size: { p: { a: 0, k: [60, 20] } } } }
  const text = { ...sign('AV xA VAV AxxA', { doc: { sz: [180, 150], ps: [0, -60], j: 2, lh: 45, s: 40 } }), ...slotted }
  text.layers.push({ ...text.layers[0], ty: 4, shapes: [{ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [90, -70] }, s: { sid: 'size' }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { sid: 'ink' }, o: { a: 0, k: 100 } }, { ty: 'tr' }] }] } as any)
  // The engine only knows what is in the animation or on the machine.
  const live = structuredClone(text)
  Object.assign(live.fonts.list[0]!, { origin: 3, fPath: `data:font/ttf;base64,${font().toString('base64')}` })
  const tag = (name: string, more = '') => `<!doctype html><body style="margin:0"><bloddie-player src="./${name}.json" style="width:400px;height:400px" ${more}></bloddie-player>`
  for (const [name, it] of Object.entries({ text, live })) writeFileSync(`${root}${name}.json`, JSON.stringify(it))
  writeFileSync(root + 'text.html', tag('text'))
  writeFileSync(root + 'live.html', tag('live', 'render="engine"'))
  writeFileSync(root + 'change.html', tag('text', 'id="it"') + `<script type="module">document.querySelector('#it').player.setSlot('size', { k: [1, 0] })</script>`)
  const { default: bloddie } = await import('bloddie/vite')
  const said: string[] = []
  const say = (text: string) => void said.push(text)
  const logger = { info: say, warn: say, warnOnce: say, error: () => {}, clearScreen: () => {}, hasErrorLogged: () => false, hasWarned: false }
  const plugins = [bloddie({ css: false, fonts: './fonts' })]
  await build({ root, configFile: false, customLogger: logger, cacheDir: root + 'cache', build: { rollupOptions: { input: ['text', 'live', 'change'].map((name) => `${root}${name}.html`) } }, plugins })
  const lines = said.join('\n')
  expect(lines).toMatch(/text\.json: compiled for raster, .*, text from sample\.woff2, slots can't change/)
  expect(lines).toMatch(/text\.json: engine, .* not compiled: \S+ needs the engine for setSlot\(\)/)
  // Its first picture would have a font that the engine does not have.
  expect(readFileSync(root + 'dist/change.html', 'utf8')).not.toMatch(/<img[^>]*data-still/)
  expect(readFileSync(root + 'dist/live.html', 'utf8')).toMatch(/<img[^>]*data-still/)
  const server = await preview({ root, configFile: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } })
  try {
    const shots: Buffer[] = []
    for (const name of ['text', 'live']) {
      await page.goto(`${server.resolvedUrls!.local[0]}${name}.html`)
      await ready(page)
      await page.evaluate(() => document.querySelector('bloddie-player')!.player!.seek(30))
      // The picture goes half a second after something that does not play is there.
      await page.waitForTimeout(900)
      shots.push(await page.screenshot())
    }
    const { mean, visible } = await apart(page, shots[0]!, shots[1]!)
    expect(mean).toBeLessThan(0.5)
    expect(visible).toBeLessThan(0.003)
  } finally {
    await server.close()
  }
  rmSync(root, { recursive: true })
})

/** A .lottie with a color and a line width in slots, and three themes: one for the color, one for both, and one that changes nothing. */
function dressed() {
  const size = { a: 0, k: [80, 80] }
  const stroke = { ty: 'st', c: { a: 0, k: [0, 0, 0] }, o: { a: 0, k: 100 }, w: { a: 0, k: 4, sid: 'width' }, lc: 1, lj: 1 }
  const shape = (x: number, c: object, o: number) => ({ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [x, 100] }, s: size, r: { a: 0, k: 8 } }, stroke, { ty: 'fl', c, o: { a: 0, k: o } }, { ty: 'tr', p: { a: 0, k: [0, 0] }, r: { a: 1, k: [{ t: 0, s: [0], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 60, s: [20] }] } }] })
  const json = {
    v: '5.9.0', fr: 60, ip: 0, op: 60, w: 200, h: 200, slots: { ink: { p: { a: 0, k: [0.7, 0.2, 0.2] } }, width: { p: { a: 0, k: 4 } } },
    layers: [{ ty: 4, ind: 1, ip: 0, op: 60, st: 0, ks: {}, shapes: [shape(60, { sid: 'ink' }, 100), shape(110, { sid: 'ink' }, 60), shape(150, { a: 0, k: [0.7, 0.2, 0.2] }, 100)] }],
  }
  const color = (value: number[]) => ({ id: 'ink', type: 'Color', value })
  const files = {
    'manifest.json': { version: '2', animations: [{ id: 'one', initialTheme: 'sea' }] },
    'a/one.json': json,
    't/sea.json': { rules: [color([0, 0.4, 0.8]), { id: 'width', type: 'Scalar', value: 4 }] },
    't/sun.json': { rules: [color([1, 0.7, 0])] },
    't/fat.json': { rules: [color([0, 0, 0]), { id: 'width', type: 'Scalar', value: 20 }] },
  }
  return archive(Object.entries(files).map(([name, it]) => ({ name, flags: 0, time: 0, ...packed(Buffer.from(JSON.stringify(it))) })))
}

test('themes and slots for colors need no engine, and look as with it', async ({ page }, info) => {
  test.setTimeout(90_000)
  const root = info.outputPath('site') + '/'
  mkdirSync(root, { recursive: true })
  writeFileSync(root + 'it.lottie', dressed())
  const script = (code: string) => `<script type="module">const it = document.querySelector('#it'); const go = () => { const p = it.player; p.pause(); p.seek(20); ${code} }; it.player.info ? go() : it.addEventListener('ready', go)</script>`
  const pages: Record<string, [attributes: string, after: string, player: RegExp]> = {
    plain: ['', '', /^shapes|^lines/],
    // Nobody changes it, so the file has it.
    fixed: ['theme="sun"', '', /^lines\.wasm/],
    switched: ['id="it"', script(`it.setAttribute('theme', 'sun')`), /^lines-slots/],
    off: ['id="it" theme="sun"', script(`it.removeAttribute('theme')`), /^lines-slots/],
    set: ['id="it"', script(`p.setSlot('ink', { k: [0, 0.6, 0.3] })`), /^lines-slots/],
    both: ['id="it"', script(`p.setSlot('ink', { a: 0, k: [0, 0.6, 0.3, 1] }); it.setAttribute('theme', 'sun'); p.setSlot('ink', { k: [0.2, 0.2, 0.2] }); p.setSlot('ink', null)`), /^lines-slots/],
    // These change more than a color.
    width: ['id="it"', script(`p.setSlot('width', { k: 20 })`), /^engine/],
    fat: ['theme="fat"', '', /^lines\.wasm/],
  }
  const input: string[] = []
  for (const [name, [attributes, after]] of Object.entries(pages)) {
    for (const [kind, more] of Object.entries({ raster: '', canvas: 'render="canvas"', engine: 'render="engine"' })) {
      const file = `${root}${name}-${kind}.html`
      input.push(file)
      writeFileSync(file, `<!doctype html><body style="margin:0"><bloddie-player src="./it.lottie" style="width:300px;height:300px" ${attributes} ${more}></bloddie-player>${after}`)
    }
  }
  const { default: bloddie } = await import('bloddie/vite')
  await build({ root, configFile: false, logLevel: 'silent', cacheDir: root + 'cache', build: { rollupOptions: { input } }, plugins: [bloddie({ css: false })] })
  const server = await preview({ root, configFile: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } })
  try {
    let wasm: string[] = []
    page.on('request', (request) => /wasm$/.test(request.url()) && wasm.push(request.url().replace(/.*\//, '').replace(/-[\w-]{8}\.wasm$/, '.wasm')))
    page.on('console', (message) => expect(message.text()).not.toMatch(/bloddie:/))
    const seen: Buffer[] = []
    for (const [name, [, , player]] of Object.entries(pages)) {
      const shots: Buffer[] = []
      for (const kind of ['engine', 'raster', 'canvas']) {
        wasm = []
        await page.goto(`${server.resolvedUrls!.local[0]}${name}-${kind}.html`)
        await ready(page)
        // The picture goes half a second after something that does not play is there.
        await page.waitForTimeout(700)
        await page.evaluate(() => document.querySelector('bloddie-player')!.player!.seek(30))
        await page.waitForTimeout(250)
        shots.push(await page.screenshot())
        if (kind === 'raster') expect(wasm[0], name).toMatch(player)
        if (kind === 'canvas' && !`${player}`.includes('engine')) expect(wasm, name).toEqual(['clock.wasm'])
      }
      for (const shot of shots.slice(1)) expect((await apart(page, shots[0]!, shot)).visible, name).toBeLessThan(0.002)
      seen.push(shots[0]!)
    }
    // Each is something else, but for the two that wear the sun.
    const same = (a: number, b: number) => seen[a]!.equals(seen[b]!)
    expect([same(0, 1), same(1, 2), same(0, 3), same(3, 4), same(2, 5), same(0, 6), same(6, 7)]).toEqual([false, true, false, false, true, false, false])
  } finally {
    await server.close()
  }
  rmSync(root, { recursive: true })
})

test('imports can change colors where the code of the app says so, and nobody has to ask for it', async ({ page }, info) => {
  test.setTimeout(60_000)
  const { default: bloddie } = await import('bloddie/vite')
  const app = (query: string, attributes: string, after = '') => `import { markup } from 'bloddie/markup'\nimport it from './it.lottie?bloddie${query}'\n${query ? '' : `import 'bloddie/element'\n`}document.body.innerHTML = markup(it, { id: 'it', style: 'width:300px;height:300px'${attributes} })\n${after}`
  const ready = `document.querySelector('#it').addEventListener('ready', ({ target }) => target.player`
  const all: Record<string, [script: string, player: RegExp, same: string, html?: string]> = {
    sea: [app('', ''), /^engine/, 'sea'],
    sun: [app('', `, theme: 'sun'`), /^engine/, 'sun'],
    green: [app('', '', `${ready}.setSlot('ink', { k: [0, 0.6, 0.3] }))`), /^engine/, 'green'],
    plain: [app('&render=raster', ''), /^lines\.wasm/, 'sea'],
    given: [app('&render=raster', `, theme: 'sun'`), /^lines-slots/, 'sun'],
    baked: [app('&render=raster&theme=sun', ''), /^lines\.wasm/, 'sun'],
    set: [app('&render=canvas', '', `${ready}.setSlot('ink', { k: [0, 0.6, 0.3] }))`), /^clock/, 'green'],
    // A script that no bundler sees, in the page's own HTML and in public/.
    inline: [app('&render=raster', ''), /^lines-slots/, 'green', `<script>document.addEventListener('ready', ({ target }) => target.player.setSlot('ink', { k: [0, 0.6, 0.3] }), true)</script>`],
    public: [app('&render=raster', ''), /^lines-slots/, 'green', `<script src="/paint.js"></script>`],
    insisted: [app('&render=raster&slots', ''), /^lines-slots/, 'sea'],
  }
  const seen: Record<string, Buffer> = {}
  for (const [name, [script, player, same, html = '']] of Object.entries(all)) {
    const root = `${info.outputPath(name)}/`
    mkdirSync(`${root}public`, { recursive: true })
    writeFileSync(root + 'it.lottie', dressed())
    writeFileSync(root + 'public/paint.js', /<script>([^]*)<\/script>/.exec(all.inline![3]!)![1]!)
    writeFileSync(root + 'app.js', script)
    writeFileSync(root + 'index.html', `<!doctype html>${html}<body style="margin:0"><script type="module" src="./app.js"></script>`)
    const said: string[] = []
    const customLogger = { ...createLogger('silent'), info: (text: string) => void said.push(text) }
    await build({ root, base: './', configFile: false, customLogger, cacheDir: root + 'cache', plugins: [bloddie({ css: false })] })
    const host = await serve(root + 'dist')
    const { wrong, wasm } = watch(page)
    await page.goto(`${host.url}index.html`)
    await page.waitForFunction(() => document.querySelector('bloddie-player')?.player?.info)
    await page.waitForTimeout(700)
    await page.evaluate(() => document.querySelector('bloddie-player')!.player!.seek(30))
    await page.waitForTimeout(250)
    seen[name] = await page.screenshot()
    expect(wasm()[0]!.replace(/.*\/|-[\w-]{8}(?=\.wasm$)/g, ''), name).toMatch(player)
    expect((await apart(page, seen[same]!, seen[name]!)).visible, name).toBeLessThan(0.002)
    expect(said.join('\n').includes('colors in slots can change'), name).toBe(/slots/.test(`${player}`) || name === 'set')
    expect(wrong).toEqual([])
    host.close()
  }
  expect([seen.sea!.equals(seen.sun!), seen.sun!.equals(seen.green!)]).toEqual([false, false])
})

/** A box that moves, in an archive with a state machine. */
function acting(initial?: string) {
  const json = { v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, layers: [{ ty: 1, nm: 'box', ind: 1, ip: 0, op: 60, st: 0, sw: 40, sh: 40, sc: '#ff0000', ks: { p: { a: 1, k: [{ t: 0, s: [20, 50], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 59, s: [80, 50] }] }, a: { a: 0, k: [20, 20] } } }] }
  const machine = { initial: 'one', states: [{ type: 'PlaybackState', name: 'one', animation: '', autoplay: true, transitions: [] }], inputs: [] }
  const manifest = { version: '2', animations: [{ id: 'one' }], stateMachines: [{ id: 'm' }], ...(initial && { initial: { stateMachine: initial } }) }
  const files = { 'manifest.json': manifest, 'a/one.json': json, 's/m.json': machine }
  return archive(Object.entries(files).map(([name, it]) => ({ name, flags: 0, time: 0, ...packed(Buffer.from(JSON.stringify(it))) })))
}

test('a file is compiled with its state machine where that plays, and gets the engine where a script chooses one', async ({ page }, info) => {
  const root = info.outputPath('acts') + '/'
  mkdirSync(root, { recursive: true })
  writeFileSync(root + 'quiet.lottie', acting())
  writeFileSync(root + 'eager.lottie', acting('m'))
  const pages: Record<string, [file: string, attributes: string, after: string, says: RegExp]> = {
    unused: ['quiet', 'autoplay loop', '', /^quiet\.lottie: CSS/],
    compiled: ['quiet', 'autoplay loop render="raster"', '', /^quiet\.lottie: compiled for raster/],
    asked: ['quiet', 'state-machine="m" render="raster"', '', /^quiet\.lottie: compiled for raster/],
    // What a script does to a machine that the tag names is in the compiled file, too.
    fed: ['quiet', 'id="it" state-machine="m"', `<script type="module">document.querySelector('#it').player?.stateMachineFireEvent('go')</script>`, /^quiet\.lottie: compiled for raster/],
    unnamed: ['quiet', 'id="it" autoplay', `<script type="module">document.querySelector('#it').player?.stateMachineFireEvent('go')</script>`, /^quiet\.lottie: engine.*needs the engine for a state machine/],
    script: ['quiet', 'id="it" autoplay render="raster"', `<script type="module">document.querySelector('#it').player?.stateMachineStart('m')</script>`, /^quiet\.lottie: engine.*not compiled: index\.html needs the engine for a state machine \(index\.html:1:\d+\)/],
    itself: ['eager', 'autoplay loop', `<script type="module">const heard = (window.heard = []); document.querySelector('bloddie-player').addEventListener('stateMachineStateEntered', (event) => heard.push(event.detail.state))</script>`, /^eager\.lottie: compiled for raster.*not CSS: the file starts with a state machine/],
    refused: ['eager', 'autoplay loop state-machine="false"', '', /^eager\.lottie: CSS/],
  }
  const { default: bloddie } = await import('bloddie/vite')
  for (const [name, [file, attributes, after, says]] of Object.entries(pages)) {
    writeFileSync(root + 'index.html', `<!doctype html><body><bloddie-player src="./${file}.lottie" style="width:300px;height:300px" ${attributes}></bloddie-player>${after}`)
    const said: string[] = []
    const logger = createLogger()
    logger.info = logger.warn = (text) => void said.push(...text.replace(/\x1b\[\d+m/g, '').split('\n').map((line) => line.trim()))
    await build({ root, configFile: false, customLogger: logger, cacheDir: root + 'cache', plugins: [bloddie()] })
    expect(said.filter((line) => line.startsWith(`${file}.lottie: `)), name).toEqual([expect.stringMatching(says)])
    if (name !== 'itself') continue
    const server = await preview({ root, configFile: false, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } })
    await page.goto(server.resolvedUrls!.local[0]!)
    await expect.poll(() => page.evaluate(() => (window as any).heard)).toEqual(['one'])
    await server.close()
  }
  rmSync(root, { recursive: true })
})

test('what an app may do to the colors of its imports', () => {
  const film = (slots: string[], colors: string[]) => ({ data: new Uint8Array(), facts: {}, stiff: { slots, colors, themes: [] } })
  expect([opens('a.play()', {}), opens(`{ theme: 'dark' }`, {}), opens('x.setSlot(a)', {}), opens('', { slots: true })]).toEqual([false, true, true, true])
  // Who puts a theme into the import says that it stays.
  expect([opens(`{ theme: 'dark' }`, { theme: 'sun' }), opens('x.setSlot(a)', { theme: 'sun' })]).toEqual([false, true])
  const one = film(['width'], ['ink'])
  expect(asksTooMuch([one], `x.setSlot('ink', a)`)).toEqual([{}])
  expect(asksTooMuch([{ ...one, facts: { acts: 1, acted: 1 } }], '')).toEqual([{}])
  expect(asksTooMuch([one], `x.setSlot('width', a)`)).toEqual([{ problem: expect.stringMatching(/"width"/) }])
  // It may be about the other one, or about nothing that is not a color.
  expect(asksTooMuch([one, film([], ['width'])], `x.setSlot('width', a)`)).toEqual([{ warning: expect.stringMatching(/"width"/) }, {}])
  expect(asksTooMuch([one, film([], ['ink'])], `x.setSlot(name, a)`)).toEqual([{ warning: expect.stringMatching(/"width"/) }, {}])
})

test('scripts get the engine only if they change more than a compiled file can', async () => {
  const hero = { id: 'hero' }
  const says = (code: string) => ({ scripts: [script('a.js', code)] })
  expect(colorsOf(says(`$('#hero').play(); setSlot('a')`), hero).colors).toEqual({ slots: true })
  expect(colorsOf(says(`$('#other').setSlot('a')`), hero).colors).toEqual({})
  expect(colorsOf(says(''), { ...hero, theme: 'sun' }).colors).toEqual({ theme: 'sun' })
  expect(colorsOf(says(''), { onclick: `this.setAttribute('theme', 'sun')` }).colors).toEqual({ slots: true })
  const it = { data: new Uint8Array(), facts: {}, stiff: { slots: ['width'], themes: ['fat'], colors: ['ink'] } }
  const about = (code: string) => says(code).scripts.map((it) => ({ ...it, who: it.name }))
  const stiff = (code: string) => stiffness(it, about(code))
  for (const code of [`p.setSlot('ink', x)`, `p.setSlot( "ink" , x); q('#width')`]) expect(stiff(code), code).toBeUndefined()
  for (const code of [`p.setSlot('width', x)`, `p.setSlot(name, x)`, 'p.setSlot(`${a}`, x)', `p.setSlot('ink', x); const f = p.setSlot; f('width')`]) expect(stiff(code), code).toMatch(/for setSlot\(\): the slot "width"/)
  expect(stiff(`p.set({ theme })`)).toMatch(/theme "fat"/)
  for (const code of [`it.setAttribute('theme', 'sun'); it.removeAttribute('theme')`, `p.set({ theme: "sun" })`, `it.theme = ''`]) expect(stiff(code), code).toBeUndefined()
  for (const code of [`it.setAttribute('theme', 'fat')`, `it.setAttribute('theme', name)`, `it.theme = 'sun'; it.theme = name`]) expect(stiff(code), code).toMatch(/theme "fat"/)
  expect(stiffness({ ...it, stiff: { ...it.stiff, themes: [] } }, about(`p.set({ theme })`))).toBeUndefined()
})
