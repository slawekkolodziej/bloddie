/** `bloddie/riv`: files that no build has seen, alone and next to the players for Lottie files. */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { build } from 'vite'
import { door, GREEN, gate, inside, RED, slide, words } from '../../rive/test/make.ts'
import { middle, watch } from './page.ts'
import { serve } from './serve.ts'

const root = fileURLToPath(new URL('./.site/live/', import.meta.url))
const tag = (id: string, src: string, more = '') => `<bloddie-player id="${id}" src="${src}" style="width:200px" autoplay loop ${more}></bloddie-player>`
const pages: Record<string, [script: string, body: string]> = {
  alone: [`import 'bloddie/riv'`, tag('door', './files/door.riv')],
  // In a bundle, both run before the page is looked at once more.
  before: [`import 'bloddie/riv'\nimport 'bloddie/element'`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  after: [`import 'bloddie/element'\nimport 'bloddie/riv'`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  inside: [`import 'bloddie/riv'\nwindow.heard = []\nfor (const name of ['CustomEvent', 'Transition', 'StateEntered', 'Error']) document.addEventListener('stateMachine' + name, ({ detail }) => heard.push(name), true)`, tag('inside', './files/inside.riv')],
  late: [`import 'bloddie/element'\nsetTimeout(() => import('bloddie/riv'), 700)`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  lottie: [`import 'bloddie/riv'\nsetTimeout(() => import('bloddie/element'), 700)`, tag('door', './files/door.riv') + tag('line', './files/line.json')],
  // The page of a build, with a file that it could not know.
  compiled: [`import 'bloddie/riv'`, tag('door', './door.riv') + tag('other', './files/door.riv') + tag('inside', './inside.riv')],
  odd: [`import 'bloddie/riv'`, tag('words', './files/words.riv') + tag('damaged', './files/damaged.riv') + tag('json', './files/line.json')],
  bytes: [
    `import { Player } from 'bloddie/riv'
const data = await (await fetch('./files/door.riv')).arrayBuffer()
document.querySelector('#bytes').src = data
window.player = new Player(document.querySelector('canvas'), { src: './files/slide.riv', autoplay: true })
window.other = new Player(document.createElement('canvas'), { src: './files/gate.riv', offscreen: 'render' })
document.body.append(window.other.canvas)`,
    '<bloddie-player id="bytes" style="width:200px"></bloddie-player><canvas width="200" height="200" style="width:200px;height:200px"></canvas>',
  ],
}

let host: Awaited<ReturnType<typeof serve>>
test.describe.configure({ mode: 'serial' })
test.beforeAll(async ({ browserName }) => {
  const at = `${root}${browserName}/`
  rmSync(at, { recursive: true, force: true })
  mkdirSync(`${at}public/files`, { recursive: true })
  for (const [name, data] of Object.entries({ door: door(), gate: gate(), inside: inside(), slide: slide(), words: words(), damaged: door().subarray(0, 90) })) writeFileSync(`${at}public/files/${name}.riv`, data)
  writeFileSync(`${at}door.riv`, door())
  writeFileSync(`${at}inside.riv`, inside())
  cpSync(new URL('../../vite/example/check.json', import.meta.url), `${at}public/files/line.json`)
  for (const [name, [script, body]] of Object.entries(pages)) {
    writeFileSync(`${at}${name}.js`, script)
    writeFileSync(`${at}${name}.html`, `<!doctype html><html><head><meta charset="utf-8"><title>test</title></head><body>${body}<script type="module" src="./${name}.js"></script></body></html>`)
  }
  const { default: bloddie } = await import('bloddie/vite')
  for (const [plugins, names, outDir] of [[[], Object.keys(pages).filter((name) => name !== 'compiled'), 'dist'], [[bloddie()], ['compiled'], 'dist/built']] as const)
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
    if (name === 'alone') expect(wasm()).toHaveLength(1)
    // Until both are there, one cannot know the files of the other.
    expect(wrong.filter((text) => !/late|lottie/.test(name) || !/^bloddie:/.test(text))).toEqual([])
  })
}

test('a click reaches an artboard inside, of which nobody hears', async ({ page }) => {
  const { wrong } = watch(page)
  await page.goto(`${host.url}inside.html`)
  await is(page, '#inside', RED)
  await page.locator('#inside').click()
  await is(page, '#inside', GREEN)
  expect(await page.evaluate(() => (window as any).heard)).toEqual([])
  expect(wrong).toEqual([])
})

test('bytes, and a canvas of your own', async ({ page }) => {
  const { wrong } = watch(page)
  await page.goto(`${host.url}bytes.html`)
  await is(page, '#bytes', RED)
  await expect.poll(() => page.evaluate(() => (window as any).player?.info?.lastFrame)).toBe(60)
  await expect.poll(() => page.evaluate(() => (window as any).other?.info?.warnings)).toEqual(['it plays a sound, which Bloddie can\'t do yet, so only its first animation plays'])
  expect(wrong).toEqual([])
})

test('what cannot be played says why, in words', async ({ page }) => {
  await page.goto(`${host.url}odd.html`)
  const said = () => page.evaluate(() => [...document.querySelectorAll('bloddie-player')].map((it) => (it.past.get('error') as Error | undefined)?.message))
  await expect.poll(said).toEqual([
    'This .riv file can\'t be played: it has text, which Bloddie can\'t play yet',
    'This .riv file can\'t be played: it is damaged',
    'This .riv file can\'t be played: it is not a .riv file',
  ])
})
