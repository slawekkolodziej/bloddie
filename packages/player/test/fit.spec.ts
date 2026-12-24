import { expect, test } from './helpers.ts'

/** Red to the left, blue to the right, 100 by 60. */
const half = (x: number, color: number[]) => ({
  ty: 4, ip: 0, op: 60, st: 0, ks: {},
  shapes: [
    { ty: 'rc', p: { a: 0, k: [x, 30] }, s: { a: 0, k: [50, 60] }, r: { a: 0, k: 0 } },
    { ty: 'fl', c: { a: 0, k: color }, o: { a: 0, k: 100 } },
  ],
})
const animation = { v: '5.7.0', fr: 60, ip: 0, op: 60, w: 100, h: 60, layers: [half(25, [1, 0, 0, 1]), half(75, [0, 0, 1, 1])] }
const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><path fill="red" d="M0 0h50v60H0"/><path fill="blue" d="M50 0h50v60H50"/></svg>')}`

for (const ratio of [1, 1.5, 2, 3]) {
  test(`every fit is as large as with object-fit, at ${ratio} device pixels per CSS pixel`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, deviceScaleFactor: ratio, viewport: { width: 800, height: 700 } })
    const page = await context.newPage()
    await page.goto('/page')
    await page.evaluate(
      async ([animation, picture]) => {
        const url = '/dist/index.js'
        const { Player } = (await import(url)) as typeof import('../src/index.ts')
        document.body.style.margin = '0'
        const ready: Promise<unknown>[] = []
        // Larger than the animation, smaller, and larger in one direction only.
        for (const [row, [width, height]] of [[160, 120], [60, 50], [140, 40]].entries()) {
          for (const [column, fit] of (['contain', 'cover', 'fill', 'none', 'scale-down'] as const).entries()) {
            const place = (element: HTMLElement, top: number) => {
              element.style.cssText = `position:absolute;left:${column * 160}px;top:${row * 120 + top}px;width:${width}px;height:${height}px`
              document.body.append(element)
            }
            const canvas = document.createElement('canvas')
            place(canvas, 0)
            const player = new Player(canvas, { src: animation!, fit, align: [0, 1] })
            ready.push(new Promise((done) => player.on('ready', done)))
            const image = Object.assign(new Image(), { src: picture })
            place(image, 350)
            Object.assign(image.style, { objectFit: fit, objectPosition: '0% 100%' })
          }
        }
        await Promise.all([...ready, ...[...document.images].map((image) => image.decode())])
      },
      [JSON.stringify(animation), picture] as const,
    )
    // How far apart the two halves of the page are, as a part of the colored pixels.
    const apart = async () => {
      const shot = (await page.screenshot()).toString('base64')
      return page.evaluate(async ([shot, ratio]) => {
        const image = new Image()
        image.src = `data:image/png;base64,${shot}`
        await image.decode()
        const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
        context.drawImage(image, 0, 0)
        const [w, h] = [image.width, 350 * ratio]
        const [a, b] = [context.getImageData(0, 0, w, h).data, context.getImageData(0, h, w, h).data]
        let colored = 0
        let wrong = 0
        for (let i = 0; i < a.length; i += 4) {
          if (b[i]! < 200 || b[i + 2]! < 200) colored++
          if ([0, 1, 2].some((c) => Math.abs(a[i + c]! - b[i + c]!) > 100)) wrong++
        }
        return colored > 10_000 ? wrong / colored : 1
      }, [shot, ratio] as const)
    }
    await expect.poll(apart).toBeLessThan(0.015)
    await context.close()
  })
}
