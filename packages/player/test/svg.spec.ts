import type { Page } from '@playwright/test'
import { expect, test, type Stand } from './helpers.ts'

const svg = (inside: string, size = 'width="100" height="100"') => `<svg xmlns="http://www.w3.org/2000/svg" ${size}>${inside}</svg>`
const uri = (text: string) => 'data:image/svg+xml;base64,' + btoa(text)

/** Red above and blue below a diagonal, which is where it shows how sharp it is. */
const halves = '<path fill="red" d="M0 0h100L0 100"/><path fill="blue" d="M100 0v100H0"/>'

/** An animation with one image all over it. */
const one = (p: string, w = 100, h = 100) => ({
  v: '5.7.0', w: 100, h: 100, ip: 0, op: 60, fr: 60,
  assets: [{ id: 'a', w, h, u: '', p, e: +p.startsWith('data:') }],
  layers: [{ ty: 2, refId: 'a', ks: {}, ip: 0, op: 60, st: 0 }],
})

const red = [255, 0, 0, 255]
const blue = [0, 0, 255, 255]

const resize = (page: Page, size: number) =>
  page.evaluate((size) => {
    const { style } = window.players[0]!.canvas
    style.width = style.height = `${size}px`
    // WebKit on Linux does not notice other sizes on a page where nothing moves.
    const move = () => requestAnimationFrame(move)
    move()
  }, size)

/** How many pixels of a row are neither of both colors. */
const soft = (page: Page) =>
  page.evaluate(async () => {
    const { width, height, data } = await window.pixels(window.players[0]!.canvas)
    const row = data.subarray((height >> 1) * width * 4, ((height >> 1) + 1) * width * 4)
    return row.filter((v, i) => i % 4 === 0 && v > 4 && v < 251).length
  })

async function shows(stand: Stand, at: [x: number, y: number, color: number[]][]) {
  for (const [x, y, color] of at) await expect.poll(() => stand.pixel(0, x, y)).toEqual(color)
}

for (const size of [100, 0]) {
  test(`an SVG image is drawn by the page, with a script that nobody else pays for, on a canvas of ${size} px`, async ({ stand, page }) => {
    await stand.open({ real: true })
    await stand.add({ src: one(uri(svg(halves))) }, { size })
    expect((await stand.waitFor('ready')).warnings).toEqual([])
    await resize(page, 100)
    await shows(stand, [[0.2, 0.2, red], [0.8, 0.8, blue]])
  })
}

test('it is sharp at every size', async ({ stand, page }) => {
  await stand.open({ real: true })
  await stand.add({ src: one(uri(svg(halves))) })
  await stand.waitFor('ready')
  for (const size of [100, 700, 1300]) {
    await resize(page, size)
    await expect.poll(async () => (await page.evaluate(() => window.pixels(window.players[0]!.canvas).then((it) => it.width)))).toBe(size)
    await expect.poll(() => soft(page), { message: `${size}` }).toBeLessThanOrEqual(3)
  }
})

test('it fills its place and is cropped to it, whatever it says about its own size', async ({ stand }) => {
  await stand.open({ real: true })
  // Twice as wide as its place, so a quarter is cut off at each side.
  const wide = '<path fill="lime" d="M0 0h200v100H0z"/><path fill="red" d="M50 0h50v100H50z"/><path fill="blue" d="M100 0h50v100h-50z"/>'
  await stand.add({ src: one(uri(svg(wide, 'viewBox="0 0 200 100"'))) })
  await stand.waitFor('ready')
  await shows(stand, [[0.02, 0.5, red], [0.45, 0.5, red], [0.55, 0.5, blue], [0.97, 0.5, blue]])
})

test('an image without a size in the animation has its own', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: one(uri(svg(halves, 'width="50" height="50" viewBox="0 0 100 100"')), 0, 0) })
  await stand.waitFor('ready')
  await shows(stand, [[0.1, 0.1, red], [0.4, 0.4, blue], [0.6, 0.6, [0, 0, 0, 0]]])
})

test('HTML in it is drawn, scripts in it do not run and it loads nothing', async ({ stand, page, baseURL }) => {
  const asked: string[] = []
  await page.context().route(/outside/, (route) => {
    asked.push(route.request().url())
    return route.abort()
  })
  await stand.open({ real: true })
  const nasty = `<script>document.title = parent.document.title = 'run'; fetch('${baseURL}/outside-1')</script>
    <image href="${baseURL}/outside-2.png" width="9" height="9"/><style>@import url(${baseURL}/outside-3.css);</style>
    <foreignObject width="100" height="100"><div xmlns="http://www.w3.org/1999/xhtml" style="height:100px;background:red" onclick="alert()"><img src="${baseURL}/outside-4.png"/></div></foreignObject>`
  await stand.add({ src: one(uri(svg(nasty, 'width="100" height="100" onload="document.title = \'run\'"'))) })
  await stand.waitFor('ready')
  await shows(stand, [[0.7, 0.7, red]])
  expect(asked).toEqual([])
  expect(await page.title()).toBe('test')
})

test('one from another file', async ({ stand, page, baseURL }) => {
  await page.context().route(/drawing\.svg/, (route) => route.fulfill({ contentType: 'image/svg+xml; charset=utf-8', body: svg(halves) }))
  await stand.open({ real: true })
  await stand.add({ src: one(`${baseURL}/drawing.svg`) })
  await stand.waitFor('ready')
  await shows(stand, [[0.2, 0.2, red], [0.8, 0.8, blue]])
})

for (const [what, text] of [
  ['broken', '<svg xmlns="http://www.w3.org/2000/svg"><path'],
  ['a bomb', `<!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa">${[...'bcdefghij'].map((c, i) => `<!ENTITY ${c} "${`&${'abcdefghi'[i]};`.repeat(10)}">`).join('')}]>${svg('<text>&j;</text>')}`],
] as const) {
  test(`one that is ${what} is left out`, async ({ stand }) => {
    await stand.open({ real: true })
    await stand.add({ src: one(uri(text)), autoplay: true })
    expect((await stand.waitFor('ready')).warnings).toEqual([expect.stringContaining('Image 0 was skipped')])
    await stand.waitFor('complete')
  })
}

test('nothing begins without its images because the size of the canvas comes late', async ({ stand, page }) => {
  await page.addInitScript(() => {
    const Real = ResizeObserver
    window.ResizeObserver = class extends Real {
      constructor(run: ResizeObserverCallback) {
        super((entries, it) => void setTimeout(run, 500, entries, it))
      }
    }
  })
  await stand.open({ real: true })
  await stand.add({ src: one(uri('<svg')) })
  expect((await stand.waitFor('ready')).warnings).toEqual([expect.stringContaining('Image 0 was skipped')])
  const began = Date.now()
  await stand.add({ src: one(uri(svg(halves))) }, { size: 0, top: 100 })
  await stand.waitFor('ready', 1)
  // One that has none is not waited for.
  expect(Date.now() - began).toBeLessThan(1500)
})

test('where the page does not allow such images, the rest plays without', async ({ stand }) => {
  await stand.open({ real: true, path: '/page?strict' })
  await stand.add({ src: one(uri(svg(halves))), autoplay: true })
  expect((await stand.waitFor('ready')).warnings).toEqual([expect.stringContaining('Image 0 was skipped')])
  await stand.waitFor('complete')
})

test('the script is loaded once and for such images only', async ({ stand, page, baseURL }) => {
  const scripts: string[] = []
  page.on('request', (request) => /svg\.js/.test(request.url()) && scripts.push(request.url()))
  await stand.open({ real: true })
  await stand.add({ src: one(`${baseURL}/pixel/200,30,90.png`) })
  await stand.waitFor('ready')
  await shows(stand, [[0.5, 0.5, [200, 30, 90, 255]]])
  expect(scripts).toEqual([])
  for (const i of [1, 2]) {
    await stand.add({ src: one(uri(svg(halves + `<g id="${i}"/>`))) }, { top: i * 100 })
    expect((await stand.waitFor('ready', i)).warnings).toEqual([])
  }
  expect(scripts).toHaveLength(1)
})

test('without the script the image is left out and the rest plays', async ({ stand, page }) => {
  await page.route(/svg\.js/, (route) => route.abort())
  await stand.open({ real: true })
  await stand.add({ src: one(uri(svg(halves))), autoplay: true })
  expect((await stand.waitFor('ready')).warnings).toEqual([expect.stringContaining('Image 0 was skipped')])
  await stand.waitFor('complete')
})
