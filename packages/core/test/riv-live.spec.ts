/** `bloddie/riv`: files that no build has seen, alone and next to the players for Lottie files. */
import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { build } from 'vite'
import { bell, bent, curtain, door, glow, GREEN, marked, markedBell, gate, inside, lamp, letter, photo, RED, row, slide, stillSquare, words } from '../../rive/test/make.ts'
import { colorAt, middle, watch } from './page.ts'
import { serve } from './serve.ts'
import { chirp, tape } from '../../player/test/chirp.ts'

const root = fileURLToPath(new URL('./.site/live/', import.meta.url))
const tag = (id: string, src: string, more = '') => `<bloddie-player id="${id}" src="${src}" style="width:200px" autoplay loop ${more}></bloddie-player>`
const pages: Record<string, [script: string, body: string]> = {
  ringing: [`import 'bloddie/riv'`, tag('bell', './files/ringing.riv', 'sound')],
  duet: [`import 'bloddie/riv'`, tag('bell', './files/duet.riv', 'sound')],
  'ringing-built': ['', tag('bell', './ringing.riv', 'sound')],
  audio: [`import 'bloddie/riv'`, tag('bell', './files/bell.riv', 'sound')],
  silent: [`import 'bloddie/riv'`, tag('bell', './files/bell.riv')],
  'audio-built': ['', tag('bell', './bell.riv', 'sound')],
  'audio-import': [`import it from './bell.riv?bloddie&sound'
document.querySelector('#bell').src = it.src`, '<bloddie-player id="bell" sound style="width:200px"></bloddie-player>'],
  'nested-built': ['', tag('bell', './nested.riv', 'sound')],
  alone: [`import 'bloddie/riv'`, tag('door', './files/door.riv')],
  marked: [`import 'bloddie/riv'`, tag('mark', './files/marked.riv')],
  skipped: [`import 'bloddie/riv'`, tag('bare', './files/bare.riv') + tag('missing', './files/missing.riv')],
  'marked-built': ['', tag('mark', './marked.riv', 'state-machine="false"')],
  preview: [`import 'bloddie/riv'`, tag('still', './files/still.riv') + tag('door', './files/door.riv')],
  // In a bundle, both run before the page is looked at once more.
  before: [`import 'bloddie/riv'\nimport 'bloddie/element'`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  after: [`import 'bloddie/element'\nimport 'bloddie/riv'`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  inside: [`import 'bloddie/riv'\nwindow.heard = []\nfor (const name of ['CustomEvent', 'Transition', 'StateEntered', 'Error']) document.querySelector('bloddie-player').addEventListener('stateMachine' + name, ({ detail }) => heard.push(name))`, tag('inside', './files/inside.riv')],
  late: [`import 'bloddie/element'\nsetTimeout(() => import('bloddie/riv'), 700)`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  lottie: [`import 'bloddie/riv'\nsetTimeout(() => import('bloddie/element'), 700)`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  images: [`import 'bloddie/riv'`, tag('photo', './files/photo.riv') + tag('bent', './files/bent.riv') + tag('curtain', './files/curtain.riv')],
  data: [`import 'bloddie/riv'\nwindow.heard = []\ndocument.querySelector('bloddie-player').addEventListener('stateMachineError', ({ detail }) => heard.push(detail.error))`, tag('lamp', './files/lamp.riv')],
  'data-built': [`window.heard = []\ndocument.querySelector('bloddie-player').addEventListener('stateMachineError', ({ detail }) => heard.push(detail.error))`, tag('lamp', './lamp.riv')],
  text: [`import 'bloddie/riv'`, tag('letter', './files/letter.riv') + tag('again', './files/letter.riv') + tag('door', './files/door.riv')],
  'text-built': ['', tag('letter', './letter.riv')],
  soft: [`import 'bloddie/riv'`, tag('glow', './files/glow.riv')],
  'soft-built': ['', tag('glow', './glow.riv')],
  row: [`import 'bloddie/riv'`, tag('row', './files/row.riv')],
  'row-built': ['', tag('row', './row.riv')],
  photo: ['', tag('photo', './photo.riv')],
  pictures: ['', tag('photo', './photo.riv', 'render="raster"') + tag('bent', './bent.riv') + tag('curtain', './curtain.riv')],
  // The page of a build, with a file that it could not know.
  compiled: [`import 'bloddie/riv'`, tag('door', './door.riv') + tag('other', './files/door.riv') + tag('inside', './inside.riv')],
  odd: [`import 'bloddie/riv'`, tag('words', './files/words.riv') + tag('damaged', './files/damaged.riv') + tag('json', './files/line.json')],
  bytes: [
    `import { Player } from 'bloddie/riv'
const data = await (await fetch('./files/door.riv')).arrayBuffer()
document.querySelector('#bytes').src = data
window.player = new Player(document.querySelector('canvas'), { src: './files/slide.riv', autoplay: true })
window.other = new Player(document.createElement('canvas'), { src: './files/gate.riv', offscreen: 'render', sound: true })
document.body.append(window.other.canvas)`,
    '<bloddie-player id="bytes" style="width:200px"></bloddie-player><canvas width="200" height="200" style="width:200px;height:200px"></canvas>',
  ],
}

const BUILT = ['compiled', 'data-built', 'text-built', 'soft-built', 'row-built', 'photo', 'pictures', 'marked-built', 'audio-built', 'nested-built', 'audio-import', 'ringing-built']

let host: Awaited<ReturnType<typeof serve>>
test.describe.configure({ mode: 'serial' })
test.beforeAll(async ({ browserName }) => {
  const at = `${root}${browserName}/`
  rmSync(at, { recursive: true, force: true })
  mkdirSync(`${at}public/files`, { recursive: true })
  writeFileSync(`${at}public/files/still.riv`, stillSquare())
  writeFileSync(`${at}public/files/marked.riv`, marked())
  writeFileSync(`${at}public/files/bare.riv`, marked(false))
  writeFileSync(`${at}public/files/missing.riv`, marked(true, 4))
  writeFileSync(`${at}marked.riv`, marked())
  writeFileSync(`${at}public/files/ringing.riv`, markedBell(chirp(0.1), false, false))
  writeFileSync(`${at}public/files/duet.riv`, markedBell(chirp(0.1), true, false))
  writeFileSync(`${at}ringing.riv`, markedBell(chirp(0.1), true, true))
  for (const [name, data] of Object.entries({ photo: photo(), row: row(), bent: bent(), curtain: curtain(), door: door(), gate: gate(), glow: glow(), inside: inside(), lamp: lamp(), letter: letter(), slide: slide(), words: words(), damaged: door().subarray(0, 90) })) writeFileSync(`${at}public/files/${name}.riv`, data)
  writeFileSync(`${at}door.riv`, door())
  writeFileSync(`${at}bell.riv`, bell(chirp(1)))
  writeFileSync(`${at}nested.riv`, bell(chirp(1), true))
  writeFileSync(`${at}public/files/bell.riv`, bell(chirp(1)))
  for (const [name, data] of Object.entries({ row: row(), glow: glow(), inside: inside(), lamp: lamp(), letter: letter(), photo: photo(), bent: bent(), curtain: curtain() })) writeFileSync(`${at}${name}.riv`, data)
  cpSync(new URL('../../vite/example/check.json', import.meta.url), `${at}public/files/line.json`)
  for (const [name, [script, body]] of Object.entries(pages)) {
    writeFileSync(`${at}${name}.js`, script)
    writeFileSync(`${at}${name}.html`, `<!doctype html><html><head><meta charset="utf-8"><title>test</title></head><body>${body}<script type="module" src="./${name}.js"></script></body></html>`)
  }
  const { default: bloddie } = await import('bloddie/vite')
  for (const [plugins, names, outDir] of [[[], Object.keys(pages).filter((name) => !BUILT.includes(name)), 'dist'], [[bloddie()], BUILT, 'dist/built']] as const)
    await build({ root: at, base: './', configFile: false, logLevel: 'error', plugins: [...plugins], build: { target: 'es2022', outDir, emptyOutDir: false, rollupOptions: { input: names.map((name) => `${at}${name}.html`) } } })
  host = await serve(`${at}dist`)
})
test.afterAll(() => host?.close())

const is = (page: Page, what: string, color: number[]) => expect.poll(async () => (await middle(page, what)).every((x, i) => Math.abs(x - color[i]!) < 4), { message: `${what} is ${color}`, timeout: 10_000 }).toBe(true)
const plays = (page: Page, id: string) => expect.poll(() => page.evaluate((id) => document.querySelector<HTMLElementTagNameMap['bloddie-player']>(id)?.player?.info?.width, id), { message: `${id} plays`, timeout: 10_000 }).toBe(200)

for (const name of ['alone', 'before', 'after', 'late', 'lottie', 'built/compiled']) {
  test(`${name}: a file as it is plays, and a click opens it`, async ({ page }) => {
    const { wrong, wasm } = watch(page)
    await page.goto(`${host.url}${name}.html`)
    for (const id of name === 'built/compiled' ? ['#door', '#other', '#inside'] : ['#door']) {
      await is(page, id, RED)
      await page.locator(id).click()
      await is(page, id, GREEN)
    }
    if (/before|after|late|lottie/.test(name)) await plays(page, '#line')
    if (name === 'alone') {
      expect(wasm()).toHaveLength(5)
      expect(wasm().some(url => /engine/.test(url))).toBe(true)
      expect(wasm().some(url => /lines/.test(url))).toBe(true)
      expect(wasm().some(url => /reel/.test(url))).toBe(true)
      expect(wasm().some(url => /acts/.test(url))).toBe(true)
    }
    // Until both are there, one cannot know the files of the other.
    expect(wrong.filter((text) => !/late|lottie/.test(name) || !/^bloddie:/.test(text))).toEqual([])
  })
}

test('a missing watermark board or a host without a machine needs no watermark download', async ({ page }) => {
  const { wrong, wasm } = watch(page)
  await page.goto(`${host.url}skipped.html`)
  for (const id of ['#bare', '#missing']) await expect.poll(() => colorAt(page, id, 0.25)).toEqual(RED)
  expect(wasm().some(url => /watermark|-mark/.test(url))).toBe(false)
  expect(wrong).toEqual([])
})

test('reduced motion keeps the host still until play starts the watermark', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { wasm } = watch(page)
  await page.goto(`${host.url}built/marked-built.html`)
  await expect.poll(() => colorAt(page, '#mark', 0.25)).toEqual(RED)
  expect(wasm()).toEqual([])
  await page.locator('#mark').evaluate((it: any) => it.play())
  await is(page, '#mark', GREEN)
})

for (const name of ['marked', 'built/marked-built']) {
  test(`${name}: the watermark covers the host and both margins before the loop`, async ({ page }) => {
    const { wrong } = watch(page)
    await page.goto(`${host.url}${name}.html`)
    await is(page, '#mark', GREEN)
    expect(await colorAt(page, '#mark', 0.1)).toEqual([0, 0, 0])
    expect(await colorAt(page, '#mark', 0.9)).toEqual([0, 0, 0])
    await expect.poll(() => colorAt(page, '#mark', 0.25), { timeout: 8000 }).toEqual(RED)
    expect(wrong).toEqual([])
  })
}

for (const [name, during] of [['ringing', 0], ['duet', 1], ['built/ringing-built', 1]] as const) test(`${name}: only watermark audio plays before the host starts`, async ({ page }) => {
  await page.addInitScript(tape)
  await page.goto(`${host.url}${name}.html`)
  await is(page, '#bell', GREEN)
  await page.locator('#bell').click()
  await page.waitForTimeout(600)
  await is(page, '#bell', GREEN)
  expect(await page.evaluate(() => window.given.all)).toBe(during)
  await is(page, '#bell', RED)
  await expect.poll(() => page.evaluate(() => window.given.all)).toBeGreaterThan(during)
})

for (const name of ['audio', 'built/audio-built', 'built/nested-built', 'built/audio-import']) test(`${name}: opening the door starts one recording`, async ({ page }) => {
  await page.addInitScript(tape)
  await page.goto(`${host.url}${name}.html`)
  await is(page, '#bell', RED)
  expect(await page.evaluate(() => window.given.all)).toBe(0)
  await page.locator('#bell').click()
  await is(page, '#bell', GREEN)
  await expect.poll(() => page.evaluate(() => window.given.all)).toBe(1)
})

test('live playback skips audio downloads and past triggers until sound is on', async ({ page }) => {
  const { wasm } = watch(page)
  await page.addInitScript(tape)
  await page.goto(`${host.url}silent.html`)
  await is(page, '#bell', RED)
  const bell = page.locator('#bell')
  await bell.click()
  await is(page, '#bell', GREEN)
  expect(wasm().some(url => url.includes('riv-sound'))).toBe(false)
  await bell.evaluate((it: any) => it.player.set({ sound: true }))
  await expect.poll(() => wasm().some(url => url.includes('riv-sound'))).toBe(true)
  await bell.click()
  await is(page, '#bell', RED)
  await bell.click()
  await expect.poll(() => page.evaluate(() => window.given.all)).toBe(1)
})

test('a still artboard next to a machine shows one build hint', async ({ page }) => {
  const hints: string[] = []
  page.on('console', message => { if (message.text().includes('optimize()')) hints.push(message.text()) })
  await page.goto(`${host.url}preview.html`)
  await is(page, '#still', RED)
  await is(page, '#door', RED)
  expect(hints).toHaveLength(1)
})

for (const name of ['data', 'built/data-built']) {
  test(`${name}: a page and a click set values of the file`, async ({ page }) => {
    const { wrong } = watch(page)
    await page.goto(`${host.url}${name}.html`)
    const set = (input: string, value: string | number) => page.evaluate(([input, value]) => document.querySelector('bloddie-player')!.player!.stateMachineSetInput(input as string, value!), [input, value] as const)
    await is(page, '#lamp', RED)
    await page.waitForFunction(() => document.querySelector('bloddie-player')!.player)
    await set('ink', '#1a1acc')
    await is(page, '#lamp', [26, 26, 204])
    await set('door', 'open')
    await is(page, '#lamp', GREEN)
    await set('door', 'closed')
    await is(page, '#lamp', [26, 26, 204])
    await page.locator('#lamp').click()
    await is(page, '#lamp', GREEN)
    // What does not fit is told, and changes nothing.
    for (const [input, value] of [['ink', 'blue'], ['door', 3], ['nothing', 'open']] as const) await set(input, value)
    await expect.poll(() => page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual(['"ink" is a color, such as "#ff8800" or "#ff880080", and not "blue"', 'There is no input "door" of that type', 'There is no input "nothing" of that type'])
    await is(page, '#lamp', GREEN)
    expect(wrong).toEqual([])
  })
}

for (const name of ['text', 'built/text-built']) test(`${name}: a text is there in its own font, and a click changes what it says`, async ({ page }) => {
  const { wrong, wasm } = watch(page)
  await page.goto(`${host.url}${name}.html`)
  for (const id of name === 'text' ? ['#letter', '#again', '#door'] : ['#letter']) {
    await is(page, id, RED)
    await page.locator(id).click()
    await is(page, id, GREEN)
  }
  // What fonts take is a file of its own, and comes once. A build has made shapes of them.
  expect(wasm().filter((url) => /riv-text/.test(url))).toHaveLength(name === 'text' ? 1 : 0)
  expect(wrong).toEqual([])
})

for (const name of ['row', 'built/row-built']) test(`${name}: a box makes room for the next one, and is clicked where it is`, async ({ page }) => {
  const { wrong, wasm } = watch(page)
  await page.goto(`${host.url}${name}.html`)
  await is(page, '#row', RED)
  // Where the second box is, nobody listens.
  await page.locator('#row').click({ position: { x: 180, y: 100 } })
  await is(page, '#row', RED)
  await page.locator('#row').click()
  await is(page, '#row', GREEN)
  await page.locator('#row').click()
  await is(page, '#row', GREEN)
  await page.locator('#row').click({ position: { x: 20, y: 100 } })
  await is(page, '#row', RED)
  // A build has solved it. Without one, two more files do that.
  expect(wasm().map((url) => /riv-(text|layouts|data|nested)/.exec(url)?.[1]).filter(Boolean).sort()).toEqual(name === 'row' ? ['layouts', 'nested'] : [])
  expect(wrong).toEqual([])
})

for (const name of ['soft', 'built/soft-built']) test(`${name}: edges are soft, and a click changes the color`, async ({ page }) => {
  const { wrong } = watch(page)
  await page.goto(`${host.url}${name}.html`)
  await is(page, '#glow', RED)
  // Half of it is left where the edge would be, and nothing at the edge of the picture.
  const [edge, outside] = [await colorAt(page, '#glow', 0.1), await colorAt(page, '#glow', 0)]
  expect(edge[1]).toBeGreaterThan(110)
  expect(edge[1]).toBeLessThan(170)
  expect(outside[1]).toBeGreaterThan(240)
  await page.locator('#glow').click()
  await is(page, '#glow', GREEN)
  expect(wrong).toEqual([])
})

test('a click reaches an artboard inside, of which nobody hears', async ({ page }) => {
  const { wrong } = watch(page)
  await page.goto(`${host.url}inside.html`)
  await is(page, '#inside', RED)
  await page.locator('#inside').click()
  await is(page, '#inside', GREEN)
  // Only of what the page itself does wrong, so it does listen.
  await page.evaluate(() => document.querySelector('bloddie-player')!.player!.stateMachineSetInput('nothing', 1))
  await expect.poll(() => page.evaluate(() => (window as any).heard)).toEqual(['Error'])
  expect(wrong).toEqual([])
})

for (const name of ['images', 'built/pictures', 'built/photo']) test(`${name}: images are there, also on triangles, and a click takes one away`, async ({ page }) => {
  const { wrong, wasm } = watch(page)
  await page.goto(`${host.url}${name}.html`)
  for (const id of name === 'built/photo' ? ['#photo'] : ['#photo', '#bent', '#curtain']) await is(page, id, RED)
  if (name !== 'built/photo') {
    await page.locator('#curtain').click()
    await is(page, '#curtain', GREEN)
    expect(wasm()).toHaveLength(name === 'images' ? 7 : 6)
  }
  expect(wrong).toEqual([])
})

test('a build makes the images in a file smaller, for CSS too', async ({ browserName }) => {
  const assets = `${root}${browserName}/dist/built/assets/`
  const made = readdirSync(assets).filter((name) => /^(photo|bent|curtain)-.*\.(rivb|png|webp|avif)$/.test(name))
  expect(made.map((name) => name.split('-')[0]).sort()).toEqual(['bent', 'curtain', 'photo'])
  expect(made.filter((name) => statSync(assets + name).size > 3000)).toEqual([])
  // For CSS it is so small that it is in the page.
  expect(statSync(`${root}${browserName}/dist/built/photo.html`).size).toBeLessThan(8000)
})

test('bytes, and a canvas of your own', async ({ page }) => {
  const { wrong } = watch(page)
  await page.goto(`${host.url}bytes.html`)
  await is(page, '#bytes', RED)
  await expect.poll(() => page.evaluate(() => (window as any).player?.info?.lastFrame)).toBe(60)
  await expect.poll(() => page.evaluate(() => (window as any).other?.info?.warnings)).toEqual(['a sound is missing or too large and was skipped'])
  expect(wrong).toEqual([])
})

test('what cannot be played says why, in words', async ({ page }) => {
  await page.goto(`${host.url}odd.html`)
  const said = () => page.evaluate(() => [...document.querySelectorAll('bloddie-player')].map((it) => (it.past.get('error') as Error | undefined)?.message))
  await expect.poll(said).toEqual([
    'This .riv file can\'t be played: it has special text features, which Bloddie can\'t play yet',
    'This .riv file can\'t be played: it is damaged',
    'This .riv file can\'t be played: it is not a .riv file',
  ])
})
