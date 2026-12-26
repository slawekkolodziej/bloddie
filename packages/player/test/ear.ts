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

/** What `tape` has recorded. */
export async function taped(page: Page) {
  const { wave, rate, start } = await page.evaluate(() => {
    const { wave, ...rest } = window.taped()
    let text = ''
    const bytes = new Uint8Array(wave.buffer)
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { wave: btoa(text), ...rest }
  })
  const bytes = Buffer.from(wave, 'base64')
  return { wave: new Float32Array(new Uint8Array(bytes).buffer), rate, start }
}

/** The loudest of every 2 ms. */
export function envelope({ wave, rate }: { wave: Float32Array; rate: number }) {
  const step = Math.round(rate * 0.002)
  return Array.from({ length: Math.floor(wave.length / step) }, (_, i) => wave.subarray(i * step, (i + 1) * step).reduce((most, it) => Math.max(most, Math.abs(it)), 0))
}

/** The pitch of a tone, wave by wave: at which second it goes up through 0, and how many Hz the wave before had. */
export function waves({ wave, rate }: { wave: Float32Array; rate: number }, highest = 1000) {
  const ups: number[] = []
  for (let i = 1; i < wave.length; i++) {
    if (wave[i - 1]! >= 0 || wave[i]! < 0) continue
    const at = (i - wave[i]! / (wave[i]! - wave[i - 1]!)) / rate
    // Where a sound begins or ends, Firefox trembles for half a millisecond.
    if (!ups.length || at - ups.at(-1)! > 1 / highest) ups.push(at)
  }
  return ups.slice(1).map((at, i) => [at, 1 / (at - ups[i]!)] as const)
}

/** When ticks began, in seconds: silence before, and then at once the loudest. */
export function ticks({ wave, rate }: { wave: Float32Array; rate: number }) {
  const found: number[] = []
  for (let i = 0; i < wave.length; i++) if (Math.abs(wave[i]!) > 0.3 && (!found.length || i / rate - found.at(-1)! > 0.03)) found.push(i / rate)
  return found
}
