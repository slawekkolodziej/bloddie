import { expect, test } from '@playwright/test'
import { compile } from '../src/compile.ts'

const still = (k: unknown) => ({ a: 0, k })
const moving = (from: number[], to: number[]) => ({ a: 1, k: [{ t: 0, s: from, i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } }, { t: 60, s: to }] })
/** A box of 40 that crosses a picture of 200 by 100 and turns once. */
const crossing = {
  v: '5.7.0', fr: 30, ip: 0, op: 60, w: 200, h: 100, assets: [],
  layers: [{
    ty: 4, ind: 1, ip: 0, op: 60, st: 0,
    ks: { o: still(100), r: moving([0], [360]), p: moving([20, 50, 0], [180, 50, 0]), a: still([0, 0, 0]), s: still([100, 100, 100]) },
    shapes: [{ ty: 'gr', it: [{ ty: 'rc', p: still([0, 0]), s: still([40, 40]), r: still(0) }, { ty: 'fl', c: still([1, 0, 0, 1]), o: still(100) }, { ty: 'tr', o: still(100), r: still(0), p: still([0, 0]), a: still([0, 0]), s: still([100, 100]) }] }],
  }],
}

test('what only moves plays without a script, as large as its container', async ({ page }) => {
  const { elements } = await compile(Buffer.from(JSON.stringify(crossing)), { elements: 'x' })
  await page.setContent(`<!doctype html><style>body{margin:0}${elements!.css}</style><main style="width:200px">${elements!.html}</main>`)
  const at = (width: number, time: number) =>
    page.evaluate(([width, time]) => {
      const main = document.querySelector('main')!
      main.style.width = `${width}px`
      for (const a of document.getAnimations()) {
        a.pause()
        a.currentTime = time!
      }
      const { x, y, width: w, height: h } = document.querySelector('.x0')!.getBoundingClientRect()
      return [x + w / 2, y + h / 2, main.clientHeight]
    }, [width, time])
  for (const width of [100, 200, 700]) {
    const k = width / 200
    for (const [time, x] of [[0, 20], [1000, 100], [1999.9, 180]] as const) {
      const [cx, cy, height] = await at(width, time)
      expect(Math.abs(cx! - x * k)).toBeLessThan(0.5)
      expect(Math.abs(cy! - 50 * k)).toBeLessThan(0.5)
      expect(height).toBe(100 * k)
    }
  }
})
