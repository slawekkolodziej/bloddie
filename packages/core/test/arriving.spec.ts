/** Animations with images whose download or decoding goes wrong, as on a phone whose screen goes off. The player is the same for all adapters, so one of them is enough. */
import { expect, test, type Page } from '@playwright/test'
import { faults } from '../../player/test/server.ts'
import { follow, kinds, look } from './page.ts'
import { drip } from './serve.ts'
import type { Made } from './setup.ts'

const site = (JSON.parse(process.env.BLODDIE_MADE!) as Record<string, Made>).vite
test.skip(!site, 'needs the pages of Vite')

/** Opens a page of cases.ts. `plan`: what happens to its worker, see the player's server.ts. */
async function open(page: Page, which: string, plan = 'ok') {
  const host = await drip(site!.folder, faults.replace('import.meta.url', `'http://x/?faults=${plan}'`))
  const colors = await look(page)
  await page.goto(`${host.url}${which}.html`)
  return { ...host, colors: async () => [...new Set(await colors())] }
}

const hide = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

/** The screen goes off and on again. */
async function nap(page: Page) {
  await hide(page, true)
  await page.evaluate(() => new BroadcastChannel('faults').postMessage('sleep'))
  await page.waitForTimeout(50)
  await hide(page, false)
}

const last = async (all: () => Promise<number[]>) => (await all()).at(-1)

for (const which of ['album', 'gallery']) {
  for (const plan of ['fail', 'hang', 'fail&times=2']) {
    test(`${which} shows all of its images when decoding goes wrong: ${plan}`, async ({ page }) => {
      const { send, colors, close } = await open(page, which, plan)
      send(1)
      await expect.poll(colors, { timeout: 15_000 }).toEqual([0, 1, 2, 3])
      close()
    })
  }

  test(`${which} goes on after its download broke off`, async ({ page }) => {
    const { send, colors, close } = await open(page, which)
    send(0.4)
    await expect.poll(() => kinds(page)).toEqual([[which, 'compiled']])
    await page.waitForTimeout(300)
    send(-1)
    await page.waitForTimeout(100)
    send(1)
    await expect.poll(colors, { timeout: 15_000 }).toEqual([0, 1, 2, 3])
    close()
  })

  test(`${which} goes on after its download broke off before the first image`, async ({ page }) => {
    const { send, colors, close } = await open(page, which)
    send(0.1)
    await page.waitForTimeout(400)
    send(-1)
    await page.waitForTimeout(100)
    send(1)
    await expect.poll(colors, { timeout: 15_000 }).toEqual([0, 1, 2, 3])
    close()
  })

  for (const naps of [1, 2]) {
    test(`${which} on a phone that sleeps ${naps > 1 ? 'twice' : 'once'}, while its download falls silent and an image is decoded`, async ({ page }) => {
      const { send, colors, close } = await open(page, which, 'slow&times=9')
      send(0.4)
      await page.waitForTimeout(300)
      for (let i = 0; i < naps; i++) {
        await nap(page)
        await page.waitForTimeout(200)
      }
      send(1)
      await expect.poll(colors, { timeout: 20_000 }).toEqual([0, 1, 2, 3])
      close()
    })
  }

  test(`${which} waits for the image that it is sought to`, async ({ page }) => {
    const { send, colors, close } = await open(page, which)
    send(0.4)
    await expect.poll(() => kinds(page)).toEqual([[which, 'compiled']])
    await page.evaluate(() => {
      const { player } = document.querySelector('bloddie-player')!
      player!.pause()
      player!.seek(150)
    })
    await page.waitForTimeout(300)
    expect(await colors()).toEqual([0])
    // One that is there needs no waiting.
    await page.evaluate(() => document.querySelector('bloddie-player')!.player!.seek(10))
    await page.waitForTimeout(100)
    await page.evaluate(() => document.querySelector('bloddie-player')!.player!.seek(150))
    send(1)
    await expect.poll(colors, { timeout: 15_000 }).toEqual([0, 3])
    close()
  })

  test(`${which} shows its middle to who wants less motion, once that is there`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    // With a first picture it would show that one.
    await page.route(`**/${which}.html`, async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace(/<img[^>]*data-still[^>]*>/g, '') })
    })
    const { send, colors, close } = await open(page, which)
    send(0.4)
    await page.waitForTimeout(700)
    expect(await colors()).toEqual([])
    send(1)
    await expect.poll(colors, { timeout: 15_000 }).toEqual([2])
    close()
  })
}

test('time stands still while nothing comes, and what is played is not skipped', async ({ page }) => {
  const { send, colors, close } = await open(page, 'album')
  send(0.4)
  await expect.poll(() => kinds(page)).toEqual([['album', 'compiled']])
  const frame = await follow(page)
  await page.waitForTimeout(1500)
  expect(await frame()).toBeLessThan(46)
  expect(await last(colors)).toBe(0)
  close()
})
