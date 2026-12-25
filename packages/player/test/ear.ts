/** What a page plays, and whether that fits its picture. */
import type { Page } from '@playwright/test'
import { expect, type Stand } from './helpers.ts'

export const level = (page: Page) => page.evaluate(() => Math.round(window.heard().level * 20) / 20)
export const silent = (page: Page) => expect.poll(() => level(page)).toBe(0)
export const loud = (page: Page, much = 0.5) => expect.poll(() => level(page)).toBe(much)

/** Notes where the picture is from now on. */
export const watch = (page: Page) =>
  page.evaluate(() => window.players[0]!.on('frame', (frame) => (window.shown = { at: frame / 60, time: performance.now() })))

/** How far the sound is from the picture, in seconds of the file. `rate`: how fast it plays. */
export const apart = (page: Page, rate = 1) =>
  page.evaluate((rate) => {
    const { at, time } = window.shown
    // What the ear has is 85 ms long, or what there was in it, so its middle was a moment ago.
    const middle = (4096 / 48_000 / 2) * rate
    return (window.heard().pitch / rate - 400) / 400 - (at + ((performance.now() - time) / 1000) * rate - middle)
  }, rate)
export const together = async (page: Page, rate = 1) => {
  // It takes a moment until the ear has heard nothing else, also when a loop begins again.
  await page.waitForTimeout(150)
  for (let i = 0; i < 3; i++) {
    await expect.poll(() => apart(page, rate).then(Math.abs)).toBeLessThan(0.13 * Math.max(1, rate))
    await page.waitForTimeout(70)
  }
}

export async function play(stand: Stand, src: object, options: object = {}) {
  await stand.open({ real: true })
  await stand.add({ src, autoplay: true, sound: true, ...options })
  await stand.waitFor('ready')
  await watch(stand.page)
}

export const asked = (stand: Stand) => stand.requests.filter((path) => /sound|score/.test(path))
