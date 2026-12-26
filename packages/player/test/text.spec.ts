import { expect, test, type Stand } from './helpers.ts'

/** One line of text, 100x100, in a font the file only names. */
function sign(text: string, { font = {}, doc = {}, animators = [] as object[] } = {}) {
  return {
    v: '5.7.0', w: 100, h: 100, ip: 0, op: 60, fr: 60,
    fonts: { list: [{ fName: 'F', fFamily: 'monospace', fStyle: 'Regular', ...font }] },
    layers: [
      {
        ty: 5, ip: 0, op: 60, st: 0,
        ks: { p: { a: 0, k: [0, 80] } },
        t: { a: animators, m: { g: 1, a: { a: 0, k: [0, 0] } }, p: {}, d: { k: [{ t: 0, s: { s: 60, f: 'F', t: text, j: 0, tr: 0, lh: 60, ls: 0, fc: [1, 0, 0], ...doc } }] } },
      },
    ],
  }
}

/** How many pixels have ink, and the average color of those that are solid. */
function ink(stand: Stand, index = 0) {
  return stand.page.evaluate(async (index) => {
    const { data } = await window.pixels(window.players[index]!.canvas)
    let [count, solid, r, g, b] = [0, 0, 0, 0, 0]
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! > 0) count++
      if (data[i + 3]! < 250) continue
      solid++
      r += data[i]!
      g += data[i + 1]!
      b += data[i + 2]!
    }
    return { count, color: [r, g, b].map((sum) => Math.round(sum / (solid || 1))) }
  }, index)
}

/** Only Chromium reports the scripts and fonts that a worker asks for. */
const blind = 'the browser does not report these requests'
const loadsFonts = (stand: Stand) => stand.requests.includes('/dist/fonts.js')

test('text without embedded glyphs is drawn in its color with a font of the browser', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: sign('MM') })
  await expect.poll(async () => (await ink(stand)).count).toBeGreaterThan(300)
  expect((await ink(stand)).color).toEqual([255, 0, 0])
})

test('the style that an expression gives a text is drawn, in a font that nothing else has', async ({ stand }) => {
  await stand.open({ real: true })
  const file = sign('.')
  const x = "class Sign { constructor(n) { this.n = n } get words() { return `${[...'MM'].slice(0, this.n).join('')}` } }\nvar $bm_rt = text.sourceText.style.setText(new Sign(2).words).setFillColor([0, 0, 1]).setFont('monospace-Bold');"
  Object.assign(file.layers[0]!.t.d, { x })
  await stand.add({ src: file })
  await expect.poll(async () => (await ink(stand)).count).toBeGreaterThan(300)
  expect((await ink(stand)).color).toEqual([0, 0, 255])
})

test('files without such text do not load the code for it', async ({ stand, browserName }) => {
  test.skip(browserName !== 'chromium', blind)
  await stand.open({ real: true })
  await stand.add({ src: '/corpus/lottiefiles/shapes/ellipse.json' })
  await stand.waitFor('ready')
  await stand.page.waitForTimeout(300)
  expect(loadsFonts(stand)).toBe(false)

  await stand.add({ src: sign('MM') }, { top: 100 })
  await expect.poll(async () => (await ink(stand, 1)).count).toBeGreaterThan(300)
  expect(loadsFonts(stand)).toBe(true)
})

test('once its glyphs are there an animation draws no more often than without text', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: sign('Hi') })
  await expect.poll(async () => (await ink(stand)).count).toBeGreaterThan(50)
  expect(await stand.during(300)).toEqual({ wakeups: 0, renders: 0 })
})

test('a font the file links to is used', async ({ stand }) => {
  await stand.open({ real: true })
  const url = '/corpus/android/fonts/Comic%20Neue.ttf'
  await stand.add({ src: sign('Wg') })
  await stand.add({ src: sign('Wg', { font: { fFamily: 'Nowhere', fPath: new URL(url, stand.page.url()).href, origin: 3 } }) }, { top: 100 })
  await expect.poll(async () => (await ink(stand, 1)).count).toBeGreaterThan(300)
  expect((await ink(stand, 1)).count).not.toBe((await ink(stand, 0)).count)
})

test('a font that cannot be loaded gives way to the next one', async ({ stand }) => {
  await stand.open({ real: true })
  const gone = (name: string) => new URL(`/corpus/${name}`, stand.page.url()).href
  await stand.add({ src: sign('Wg', { font: { fPath: gone('missing.ttf') } }) })
  await stand.add({ src: sign('Wg', { font: { fPath: gone('missing.css') } }) }, { top: 100 })
  await expect.poll(async () => (await ink(stand, 0)).count).toBeGreaterThan(300)
  await expect.poll(async () => (await ink(stand, 1)).count).toBeGreaterThan(300)
  expect(await stand.events('error')).toEqual([])
})

test('a style sheet only loads the files its characters need', async ({ stand, page, browserName }) => {
  test.skip(browserName !== 'chromium', blind)
  await page.context().route('**/sheet.css', (route) =>
    route.fulfill({
      contentType: 'text/css',
      headers: { 'access-control-allow-origin': '*' },
      body: `/* latin */ @font-face { font-family: X; font-weight: 400; src: url(/corpus/android/fonts/Roboto.ttf) format('truetype'); unicode-range: U+0-FF; }
             @font-face { font-family: X; font-weight: 400; src: url("/corpus/android/fonts/PT%20Serif.ttf"); unicode-range: U+400-4FF }`,
    }),
  )
  await stand.open({ real: true })
  await stand.add({ src: sign('Wg', { font: { fPath: new URL('/sheet.css', page.url()).href } }) })
  await expect.poll(async () => (await ink(stand)).count).toBeGreaterThan(300)
  expect(stand.requests).toContain('/corpus/android/fonts/Roboto.ttf')
  expect(stand.requests).not.toContain('/corpus/android/fonts/PT%20Serif.ttf')
})

test('a still of nothing but text waits for the text', async ({ stand, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stand.open({ real: true })
  await stand.add({ src: sign('MM'), autoplay: true })
  await expect.poll(async () => (await ink(stand)).count).toBeGreaterThan(300)
})

test('text that is no text does no harm', async ({ stand }) => {
  await stand.open({ real: true })
  const odd = ['\u0000\u0001\uffff', '\ud800', '\u202e\u200d\u200d', 'x'.repeat(50_000), '\r\r\r', ' ']
  for (const [i, text] of odd.entries()) await stand.add({ src: sign(text) }, { top: i * 20, size: 20 })
  await stand.add({ src: sign('MM', { doc: { s: 1e30 } }) }, { size: 20 })
  await stand.add({ src: sign('MM') }, { top: 200 })
  await expect.poll(async () => (await ink(stand, odd.length + 1)).count).toBeGreaterThan(300)
  expect(await stand.events('error')).toEqual([])
})

test('pictographs keep their colors, with the module for images', async ({ stand, browserName }) => {
  await stand.open({ real: true })
  await stand.add({ src: sign('\u{1F7E9}') })
  await expect.poll(async () => (await ink(stand)).count).toBeGreaterThan(300)
  const [r, g] = (await ink(stand)).color
  expect(g).toBeGreaterThan(r!)
  if (browserName === 'chromium') expect(stand.requests).toContain('/dist/images.wasm')
})

test('without the module for images pictographs have the color of the text', async ({ stand, page, browserName }) => {
  test.skip(browserName !== 'chromium', blind)
  await page.route('**/images.wasm', (route) => route.abort())
  await stand.open({ real: true })
  await stand.add({ src: sign('\u{1F7E9}') })
  await expect.poll(async () => (await ink(stand)).count).toBeGreaterThan(300)
  expect((await ink(stand)).color).toEqual([255, 0, 0])
  expect(await stand.events('error')).toEqual([])
})
