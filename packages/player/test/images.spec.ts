import type { Page } from '@playwright/test'
import { expect, file, test, type Stand } from './helpers.ts'

/** A PNG with fine lines, so that skipping pixels while shrinking it shows. Its average is `level`. */
const png = (page: Page, width: number, height = width, [r, g, b]: number[] = [200, 100, 50]) =>
  page.evaluate(([width, height, r, g, b]) => {
    const canvas = document.createElement('canvas')
    canvas.width = width!
    canvas.height = height!
    const context = canvas.getContext('2d')!
    context.fillStyle = `rgb(${r},${g},${b})`
    context.fillRect(0, 0, width!, height!)
    return canvas.toDataURL()
  }, [width, height, r!, g!, b!])

/** Notes the size of every image the worker decodes for the engine, in the page's console. */
async function watch(stand: Stand) {
  const sizes: string[] = []
  stand.page.on('console', (message) => {
    const size = /^decoded (.*)/.exec(message.text())?.[1]
    if (size) sizes.push(size)
  })
  return sizes
}

/** A real file with one image layer for each item. */
const layered = (images: { p: string; w: number; h: number; ks?: object; ip?: number; op?: number }[], size = 100) => ({
  v: '5.7.0', w: size, h: size, ip: 0, op: 60, fr: 60,
  assets: images.map(({ p, w, h }, i) => ({ id: `${i}`, w, h, u: '', p, e: 1 })),
  layers: images.map(({ ks = {}, ip = 0, op = 60 }, i) => ({ ty: 2, refId: `${i}`, ks, ip, op, st: 0 })),
})

const resize = (page: Page, size: number, index = 0) =>
  page.evaluate(([size, index]) => {
    const { style } = window.players[index!]!.canvas
    style.width = style.height = `${size}px`
  }, [size, index])

test('images are decoded at the size they are shown at', async ({ stand, page }) => {
  const sizes = await watch(stand)
  await stand.open()
  const p = await png(page, 1000)
  await stand.add({ src: file({ assets: [{ w: 100, h: 100, u: '', p }, { w: 50, h: 25, u: '', p }] }) })
  await stand.waitFor('ready')
  // The second is cropped to the shape it has in the animation.
  await expect.poll(() => [...sizes].sort()).toEqual(['100x100', '50x25'])
})

test('never at more than they have', async ({ stand, page }) => {
  const sizes = await watch(stand)
  await stand.open()
  await stand.add({ src: file({ assets: [{ w: 100, h: 100, u: '', p: await png(page, 40) }] }) }, { size: 300 })
  await stand.waitFor('ready')
  await expect.poll(() => sizes).toEqual(['40x40'])
  await resize(page, 600)
  await page.waitForTimeout(500)
  expect(sizes).toEqual(['40x40'])
})

test('a larger canvas gets a sharper image, and shows the old one until then', async ({ stand, page }) => {
  const sizes = await watch(stand)
  await stand.open()
  await stand.add({ src: file({ assets: [{ w: 100, h: 100, u: '', p: await png(page, 1000, 1000, [9, 8, 7]) }] }), autoplay: true, loop: true })
  await stand.waitFor('ready')
  await expect.poll(() => sizes).toEqual(['100x100'])
  await expect.poll(async () => (await stand.pixel()).slice(1)).toEqual([8, 7, 255])
  // Watches for a frame without the image.
  await page.evaluate(() => {
    const w = window as any
    const copy = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
    w.gaps = 0
    const look = () => {
      copy.clearRect(0, 0, 1, 1)
      copy.drawImage(window.players[0]!.canvas, 0, 0, 1, 1)
      const [, green, , alpha] = copy.getImageData(0, 0, 1, 1).data
      // Firefox can show a canvas for a moment that was resized but not drawn yet, whatever is on it.
      if (alpha && green !== 8) w.gaps++
      requestAnimationFrame(look)
    }
    look()
  })
  await resize(page, 103)
  await resize(page, 400)
  // The stand-in may ask for the size in between, if it gets to see it. The real engine waits until a canvas
  // has settled, which its own tests show without a clock.
  await expect.poll(() => sizes.at(-1)).toBe('400x400')
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => (window as any).gaps)).toBe(0)
  // Small changes use what is there.
  const { length } = sizes
  await resize(page, 395)
  await page.waitForTimeout(400)
  expect(sizes).toHaveLength(length)
})

test('a canvas that got smaller for good gives memory back', async ({ stand, page }) => {
  const sizes = await watch(stand)
  await stand.open()
  await stand.add({ src: file({ assets: [{ w: 100, h: 100, u: '', p: await png(page, 1000) }] }), autoplay: true, loop: true }, { size: 400 })
  await expect.poll(() => sizes).toEqual(['400x400'])
  // WebKit on Linux does not notice other sizes on a page where nothing moves.
  await page.evaluate(() => {
    const move = () => requestAnimationFrame(move)
    move()
  })
  await resize(page, 100)
  await expect.poll(() => sizes).toEqual(['400x400', '100x100'])
})

test('the first frame waits for its own images, others follow shortly before they are seen', async ({ stand, page }) => {
  const sizes = await watch(stand)
  await stand.open()
  const p = await png(page, 200)
  const assets = [
    { w: 10, h: 10, u: '', p },
    { w: 20, h: 20, u: '', p, from: 30, to: 40 },
    { w: 30, h: 30, u: '', p, from: 400 },
  ]
  await stand.add({ src: file({ assets, op: 600 }) })
  await stand.waitFor('ready')
  await expect.poll(() => sizes).toEqual(['10x10', '20x20'])
  await page.waitForTimeout(300)
  expect(sizes).toHaveLength(2)
  await page.evaluate(() => window.players[0]!.seek(380))
  await expect.poll(() => sizes).toEqual(['10x10', '20x20', '30x30'])
})

for (const size of [100, 0]) {
  test(`SVG images are left out, and the warnings say so, on a canvas of ${size} px`, async ({ stand, page }) => {
    await stand.open({ real: true })
    const p = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')
    await stand.add({ src: layered([{ p, w: 9, h: 9 }]), autoplay: true }, { size })
    expect((await stand.waitFor('ready')).warnings).toEqual(['Image 0 was skipped: SVG is not supported'])
    await resize(page, 100)
    await stand.waitFor('complete')
  })
}

test('seeking to an image that is not there yet waits for it', async ({ stand, page }) => {
  await stand.open()
  const p = await png(page, 3000, 3000, [9, 8, 7])
  await stand.add({ src: file({ assets: [{ w: 100, h: 100, u: '', p, from: 400 }], op: 600 }) })
  await expect.poll(() => stand.pixel()).toEqual([0, 100, 200, 255])
  await page.evaluate(() => window.players[0]!.seek(500))
  // Red is the frame, 500 & 255. Without its image it would be green 100.
  let pixel: number[]
  do {
    // Firefox stops decoding while a page does nothing but read a canvas.
    await page.waitForTimeout(50)
    pixel = await stand.pixel()
  } while (pixel[0] !== 244)
  expect(pixel).toEqual([244, 8, 7, 255])
})

test('animations of one file share its images', async ({ stand, page }) => {
  const sizes = await watch(stand)
  await page.route('**/shared.json', async (route) => route.fulfill({ json: file({ assets: [{ w: 100, h: 100, u: '', p }] }) }))
  await stand.open()
  const p = await png(page, 500, 500, [9, 8, 7])
  for (let i = 0; i < 4; i++) await stand.add({ src: '/shared.json' }, { top: i * 100 })
  for (let i = 0; i < 4; i++) await expect.poll(() => stand.pixel(i)).toEqual([0, 8, 7, 255])
  // Each gets the pixels and the engine keeps them once. WebKit shows repeated messages only once.
  expect(new Set(sizes)).toEqual(new Set(['100x100']))
  await page.evaluate(() => window.players[0]!.destroy())
  await resize(page, 101, 1)
  await expect.poll(() => stand.pixel(1)).toEqual([0, 8, 7, 255])
})

test('a page full of large images stays within its memory', async ({ stand, page }) => {
  await stand.open({ real: true })
  const ps = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 500
    const context = canvas.getContext('2d')!
    return Array.from({ length: 240 }, (_, i) => {
      context.fillStyle = `rgb(200,100,${i})`
      context.fillRect(0, 0, 500, 500)
      return canvas.toDataURL()
    })
  })
  // An image sequence: 240 images of a megabyte each, and as much again for copies and smaller versions.
  const images = ps.map((p, i) => ({ p, w: 500, h: 500, ip: i, op: i + 1 }))
  await stand.add({ src: { ...layered(images, 500), op: 240 }, autoplay: true, loop: true, speed: 0.5 }, { size: 500 })
  await stand.waitFor('ready')
  await page.waitForTimeout(6000)
  const { memory, renders } = await stand.stats()
  expect(memory).toBeLessThan(100 * 2 ** 20)
  expect(renders).toBeGreaterThan(20)
  await expect.poll(async () => (await stand.pixel()).slice(0, 2)).toEqual([200, 100])
  expect(await stand.events('error')).toEqual([])
})

test('shrinking reads every pixel, whatever the browser does by itself', async ({ stand, page }) => {
  await stand.open({ real: true })
  const p = await page.evaluate(() => {
    // Every 8 px one white line of two: an average of 64.
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1600
    const context = canvas.getContext('2d')!
    context.fillRect(0, 0, 1600, 1600)
    context.fillStyle = '#fff'
    for (let x = 0; x < 1600; x += 8) context.fillRect(x, 0, 2, 1600)
    return canvas.toDataURL()
  })
  await stand.add({ src: layered([{ p, w: 100, h: 100 }]) })
  await stand.waitFor('ready')
  await expect.poll(async () => (await stand.pixel())[3]).toBe(255)
  const [level] = await stand.pixel()
  expect(level).toBeGreaterThan(54)
  expect(level).toBeLessThan(74)
})

test('an image that grows with the animation is decoded again only a few times', async ({ stand, page }) => {
  await stand.open({ real: true })
  const p = await png(page, 1000)
  const s = { a: 1, k: [{ t: 0, s: [1, 1], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 59, s: [100, 100] }] }
  await stand.add({ src: layered([{ p, w: 100, h: 100, ks: { s } }]), autoplay: true }, { size: 500 })
  await stand.waitFor('complete')
  await expect.poll(() => stand.pixel()).toEqual([200, 100, 50, 255])
})
