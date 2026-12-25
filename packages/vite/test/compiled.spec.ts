import { expect, test, type ConsoleMessage, type Page } from '@playwright/test'
import vue from '@vitejs/plugin-vue'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { build, createServer, type InlineConfig } from 'vite'
import { compile, plan, scriptNeeds, type Compiled } from '../../core/src/compiled.ts'
import type {} from '../../core/src/element.ts'
import type { Attributes } from '../../core/src/elements.ts'
import { loader } from '../../core/src/images.ts'
import { conflict, follow } from '../../core/src/scripts.ts'
import { kinds, watch } from '../../core/test/page.ts'
import { serve } from '../../core/test/serve.ts'
import { apart } from './pixels.ts'
import { PLAYERS } from './players.ts'

const url = (player: string, page: string) => `http://localhost:${process.env.PORT ?? 4318}/site/${player}/${page}.html`
const ready = (page: Page) => page.waitForFunction(() => [...document.querySelectorAll('bloddie-player')].every((each) => each.player?.info))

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
    expect(said.map((text) => /no setSlot|no themes|another src/.exec(text)?.[0]).sort()).toEqual(['another src', 'no setSlot', 'no themes'])
    for (const text of said) expect(text).toMatch(/write render="engine" on the tag, or import the file with "\?bloddie" and without "render"/)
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
import { markup } from '@bloddie/vite/markup'
import hero from './hero.json?bloddie&render=raster'
const html = markup(hero, { id: 'hero', autoplay: true, loop: true })
const count = ref(0)
</script>
<template><button @click="count++">{{ count }}</button><div v-html="html" :title="count" style="width:200px" /></template>`)
  const { default: bloddie } = (await import('../dist/index.js' as string)) as typeof import('../src/index.ts')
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
  for (const other of [{ render: 'engine' }, { theme: 'dark' }, { onclick: `this.src = 'b.json'` }] satisfies Attributes[]) {
    const never = { name: 'a.json', attributes: {}, compile: () => Promise.reject(new Error('this is slow')) }
    expect(await plan([never, { name: 'b.json', attributes: other, compile: async () => film() }], { render: 'raster', needs: undefined })).toMatchObject({ backend: 'engine', reasons: [expect.stringMatching(/^b\.json on the same page/), expect.not.stringMatching(/^b\.json/)] })
  }
  expect(await page([[{}], [{}, { problem: 'it is odd' }]])).toMatchObject({ backend: 'engine', reasons: [expect.stringMatching(/1\.json.*odd/), 'it is odd'] })
  expect(await page([[{ onclick: 'this.pause()' }]])).toMatchObject({ backend: 'raster' })
})

test('scripts that need the live player are found', async () => {
  const hero = [{ id: 'hero', class: 'big' }]
  const needs = (code: string) => scriptNeeds({ code, engine: [] }, hero)
  for (const code of [
    `x.innerHTML = '<bloddie-player src="a.json">'`, `document.createElement("bloddie-player")`,
    `$('#hero').player.setSlot('a', b)`, `const h = q('.big'); h.src = other`, `q('bloddie-player').setAttribute('src', x)`, `q('#hero').player.info.themes`,
  ]) expect(needs(code), code).toBeTruthy()
  for (const code of [`q('#hero').play()`, `q('bloddie-player').player.seek(3)`, `image.src = 'a.png'`, `q('#heroes').src = 1`, `q('#hero').src === 'x'`]) expect(needs(code), code).toBeUndefined()

  // What they import, however far away.
  const folder = '/site/node_modules/bloddie/dist/'
  const modules: Record<string, string[]> = {
    '/site/a.js': ['/site/b.js'], '/site/b.js': [`${folder}index.js`, '/site/x.json?bloddie&loop&render=raster', '/site/y.json?bloddie&render=css'],
    '/site/c.js': ['/site/z.json?bloddie&loop', '/site/a.css'], '/site/d.js': ['/site/node_modules/@bloddie/vite/dist/element.js'],
  }
  const said = (...ids: string[]) => follow(ids, { at: (id) => id, isOurs: (id) => id.includes('@bloddie/vite/'), name: (path) => path.replace('/site/', ''), read: async (id) => ({ code: id, imports: modules[id] ?? [] }) })
  expect(await said('/site/a.js')).toEqual({ code: '/site/a.js\n/site/b.js\n', element: false, engine: ['b.js imports the player'], compiled: [{ path: '/site/x.json', backend: 'raster', who: 'b.js imports x.json with "render=raster"' }] })
  expect(await said('/site/c.js')).toMatchObject({ element: false, engine: ['c.js imports z.json'], compiled: [] })
  expect(await said('/site/d.js')).toMatchObject({ element: true, engine: ['d.js imports the player'] })
  expect(conflict(await said('/site/a.js'))).toMatch(/x\.json with "render=raster", but b\.js imports the player/)
  expect([conflict(await said('/site/c.js')), scriptNeeds(await said('/site/c.js'), hero)]).toEqual([undefined, 'a script needs it: c.js imports z.json'])
})

test('a build takes what an earlier one has compiled, unless something is new', async ({}, info) => {
  const cache = info.outputPath('cache')
  const file = new URL('../example/hero.json', import.meta.url).pathname
  const source = readFileSync(file)
  const load = loader(file, async (image) => image)
  const first = await compile(source, cache, load)
  const [name] = readdirSync(cache)
  expect(readdirSync(cache).length).toBe(1)
  expect(await compile(source, cache, load)).toEqual(first)
  // It is the kept file that was read.
  const kept = JSON.parse(readFileSync(`${cache}/${name}`, 'utf8'))
  writeFileSync(`${cache}/${name}`, JSON.stringify({ ...kept, facts: { kept: 1 } }))
  expect((await compile(source, cache, load)).film!.facts).toEqual({ kept: 1 })
  // An image next to it has changed.
  writeFileSync(`${cache}/${name}`, JSON.stringify({ ...kept, facts: { kept: 1 }, images: { 'example/hero.json': 'other' } }))
  expect((await compile(source, cache, load)).film!.facts).toEqual(first.film!.facts)
  await compile(Buffer.concat([source, Buffer.from('\n')]), cache, load)
  expect(readdirSync(cache).length).toBe(2)
  expect((await compile(Buffer.from('{'), cache, load)).problem).toBeTruthy()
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
  writeFileSync(root + 'script.js', `document.querySelector('#hero').player.setSlot('a', {})`)
  writeFileSync(root + 'theme.html', tag('render="canvas" theme="dark"'))
  const { default: bloddie } = (await import('../dist/index.js' as string)) as typeof import('../src/index.ts')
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
  expect(text).toMatch(/hero\.json: compiled for raster, [\d.]+ KB -> [\d.]+ KB, picture/)
  expect(text).toMatch(/hero\.json: compiled for canvas/)
  expect(text).toMatch(/hero\.json is not compiled: it has a theme/)
  rmSync(root, { recursive: true })
})
