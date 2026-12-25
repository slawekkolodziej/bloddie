import { listen, sounding } from './chirp.ts'
import { level, loud, play, together } from './ear.ts'
import { expect, test } from './helpers.ts'

/**
 * Browsers for tests allow sound at once, and take what a test does for a touch even where they are told not to. So this
 * does what Safari does, the strictest: only the event of a touch can start sound.
 */
function block() {
  const { resume } = AudioContext.prototype
  let unlocked = false
  AudioContext.prototype.resume = function () {
    unlocked ||= /^(mousedown|pointerup|touchend|click|keydown)$/.test(event?.type ?? '')
    return unlocked ? resume.call(this) : new Promise(() => {})
  }
  const Real = AudioContext
  window.AudioContext = class extends Real {
    constructor() {
      super()
      if (!unlocked) this.suspend()
    }
    override get state() {
      return unlocked ? super.state : 'suspended'
    }
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(listen)
  await page.addInitScript(block)
})

test('where sound has to wait for a click the picture plays, and the sound joins it in the right place', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true })
  await expect.poll(() => page.evaluate(() => window.shown?.at ?? 0)).toBeGreaterThan(1)
  expect(await level(page)).toBe(0)
  await page.mouse.click(300, 300)
  await loud(page)
  await together(page)
})

test('a click before the sound is wanted, or while nothing plays, is enough for later', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true, autoplay: false })
  await page.waitForTimeout(300)
  await page.mouse.click(300, 300)
  // Longer than the hardware runs for nobody.
  await page.waitForTimeout(1300)
  await page.evaluate(() => window.players[0]!.play())
  await loud(page)
  await together(page)
})

test('the click that asks for sound is the one that starts it', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true, sound: false })
  await page.waitForTimeout(300)
  await page.evaluate(() => addEventListener('click', () => window.players[0]!.set({ sound: true }), { once: true }))
  await page.mouse.click(300, 300)
  await loud(page)
  await together(page)
})
