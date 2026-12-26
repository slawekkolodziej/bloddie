/** Lets the shark bite on the page, and measures in a picture of it how far its mouth is from the pointer. */
import type { Page } from '@playwright/test'

export type Spot = readonly [x: number, y: number]
export const toTheEnd = (page: Page) => page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))

/** Goes to the end of the page, waits for the player, and writes down what the shark does. */
export async function dive(page: Page, url = '/') {
  await page.goto(url)
  await toTheEnd(page)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#sea img')!).visibility === 'hidden', undefined, { timeout: 20_000 })
  await page.evaluate(() => {
    const it = Object.assign(window as any, { states: [], stops: [], stopped: undefined, lost: false })
    const sea = document.querySelector('#sea') as any
    sea.addEventListener('stateMachineStateEntered', ({ detail }: CustomEvent) => {
      it.states.push(detail.state)
      if (it.stops.includes(detail.state)) { sea.pause(); it.stops = []; it.stopped = detail.state }
    })
    new MutationObserver(() => { if (document.querySelector('.eaten')) it.lost = true }).observe(document.documentElement, { attributes: true })
  })
  const { x, y, width, height } = (await page.locator('#sea').boundingBox())!
  return {
    /** By parts of the picture. */
    at: (part: number, down: number): Spot => [x + width * part, y + height * down],
    unit: height / 650,
    /** What the shark has done since. */
    states: () => page.evaluate(() => (window as any).states as string[]),
  }
}

/** Goes on until the shark is so far, and freezes it there: so nothing depends on how fast the machine is. `gulp`: it has something. `huh`: it has not. */
export async function until(page: Page, ...states: string[]) {
  await page.evaluate((states) => {
    Object.assign(window, { stops: states, stopped: undefined })
    ;(document.querySelector('#sea') as any).play()
  }, states)
  return (await page.waitForFunction(() => (window as any).stopped as string | undefined, undefined, { polling: 'raf', timeout: 15_000 })).jsonValue()
}

/** Where the mouth is in a picture of the page: the largest piece of the shark's color is the shark, and its nose is its highest point. */
export async function mouth(page: Page, unit: number) {
  const shot = (await page.screenshot()).toString('base64')
  return page.evaluate(async ({ shot, unit }) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))])), { width: w, height: h } = image
    const canvas = new OffscreenCanvas(w, h).getContext('2d')!
    canvas.drawImage(image, 0, 0)
    const { data } = canvas.getImageData(0, 0, w, h), k = w / innerWidth, top = Math.max(0, Math.round(document.querySelector('#sea')!.getBoundingClientRect().top * k))
    const bone = new Uint8Array(w * h)
    for (let i = top * w; i < w * h; i++) bone[i] = Math.abs(data[i * 4]! - 0xf4) + Math.abs(data[i * 4 + 1]! - 0xec) + Math.abs(data[i * 4 + 2]! - 0xe3) < 24 ? 1 : 0
    let best = { size: 0, top: 0, nose: 0, wide: 0 }
    for (let start = 0; start < w * h; start++) {
      if (bone[start] !== 1) continue
      const todo = [start], top = Math.floor(start / w), it = { size: 0, top, nose: 0, wide: 0 }
      bone[start] = 2
      while (todo.length) {
        const i = todo.pop()!
        it.size++
        if (i < (top + 4 * unit * k) * w) { it.nose += i % w; it.wide++ }
        for (const j of [i - 1, i + 1, i - w, i + w]) if (bone[j] === 1) { bone[j] = 2; todo.push(j) }
      }
      if (it.size > best.size) best = it
    }
    const x = best.nose / best.wide, y = best.top
    // The middle of its teeth is so far from its nose, on the side to which it looks.
    const way = ((window as any).states as string[]).findLast((it) => /^to (left|right)$/.test(it)) === 'to right' ? 1 : -1
    return best.size < 2000 * unit * unit * k * k ? undefined : { x: x / k + way * 14 * unit, y: y / k + 92 * unit, way }
  }, { shot, unit })
}
