import { readdirSync, readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { kinds, watch } from '../../core/test/page.ts'
import { cases, frameworks } from './apps.ts'
import type { Made } from './setup.ts'

type Window = typeof globalThis & {
  heard: [type: string, detail: unknown][]
  before: HTMLElementTagNameMap['bloddie-player']
  player: HTMLElementTagNameMap['bloddie-player']['player']
  set(props: Record<string, unknown>): void
  hero(): { player?: import('bloddie').Player } | null | undefined
  stats(): Promise<import('bloddie').Stats>
  changes: unknown[]
}

const made = (name: string) => (JSON.parse(process.env.BLODDIE_MADE!) as Record<string, Made>)[name]!
const set = (page: Page, props: Record<string, unknown>) => page.evaluate((props) => (window as unknown as Window).set(props), props)
const heard = (page: Page, type: string) => page.evaluate((type) => (window as unknown as Window).heard.filter(([it]) => it === type).map(([, detail]) => detail), type)
const engine = readFileSync(new URL('../../player/dist/engine.wasm', import.meta.url))
const box = async (page: Page) => [await page.locator('#hero').boundingBox(), await page.locator('p').boundingBox()]

/** Also what frameworks only warn about. */
function listen(page: Page) {
  const all = watch(page)
  page.on('console', (message) => message.type() === 'warning' && /hydrat|mismatch|\[Vue|svelte|react/i.test(message.text()) && all.wrong.push(message.text()))
  return all
}

for (const name of Object.keys(frameworks)) {
  for (const [which, { becomes }] of Object.entries(cases)) {
    for (const from of ['scripts', 'server']) {
      test(`${name}, ${which}, from ${from}: plays, changes, and leaves nothing behind`, async ({ page }) => {
        const { wrong, wasm } = listen(page)
        const { url, folder } = made(`${name} ${which} ${from}`)
        await page.goto(url)
        await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
        const hero = page.locator('#hero')
        await expect(hero).toHaveClass('big')
        expect((await hero.boundingBox())!.width).toBe(200)
        await hero.click()
        expect(await heard(page, 'click')).toEqual([1])

        if (becomes === 'css') {
          expect(wasm()).toEqual([])
          expect(await page.evaluate(() => !!customElements.get('bloddie-player'))).toBe(false)
        } else {
          // React's strict mode runs all effects twice.
          await expect.poll(() => heard(page, 'ready').then((all) => [...new Set(all)])).toEqual([200])
          if (which !== 'url') await expect(page.locator('#hero>img')).toHaveCSS('visibility', 'hidden')
        }
        const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.wasm'))
        expect(files.some((file) => readFileSync(folder + file).equals(engine))).toBe(becomes === 'engine')
        if (becomes === 'compiled') expect(files).toHaveLength(1)

        // Another render with the same options changes nothing.
        const picture = await page.evaluate(() => {
          const it = window as unknown as Window
          it.before = document.querySelector('bloddie-player')!
          it.changes = []
          const { player } = it.before
          if (player) {
            const { set } = player
            player.set = (options) => (it.changes.push(options), set.call(player, options))
          }
          it.player = player
          return it.before.innerHTML
        })
        await set(page, { title: '1' })
        await expect(page.getByTitle('1')).toHaveId('hero')
        const same = () => page.evaluate(() => {
          const { before, player } = window as unknown as Window
          return before === document.querySelector('bloddie-player') && before.player === player
        })
        expect(await same()).toBe(true)
        expect(await page.evaluate(() => (window as unknown as Window).before.innerHTML)).toBe(picture)
        expect(await page.evaluate(() => (window as unknown as Window).changes)).toEqual([])

        // Other options reach the player that is there.
        await set(page, { speed: 4, segment: [0, 30], align: [0, 1], frameRate: 'file' })
        if (becomes === 'css') await expect.poll(() => page.locator('#hero>div>div>div').getAttribute('style')).toContain('--x:0;--y:1')
        else {
          await expect.poll(() => page.evaluate(() => Object.assign({}, ...(window as unknown as Window).changes))).toEqual({ speed: 4, segment: [0, 30], align: [0, 1], frameRate: 'file' })
          expect(await same()).toBe(true)
          await expect.poll(() => heard(page, 'loop').then((all) => all.length)).toBeGreaterThan(1)
          expect(await heard(page, 'frame')).toEqual([])
          await set(page, { frames: true })
          await expect.poll(() => heard(page, 'frame').then((all) => all.length)).toBeGreaterThan(2)
          await set(page, { frames: false })
          await page.waitForTimeout(100)
          const before = (await heard(page, 'frame')).length
          await page.waitForTimeout(200)
          expect((await heard(page, 'frame')).length).toBe(before)
          await set(page, { loop: false })
          await expect.poll(() => heard(page, 'complete').then((all) => all.length)).toBe(1)
          if (becomes === 'engine') {
            // Its name has more than one word, which frameworks write in their own ways.
            await set(page, { stateMachine: 'none here' })
            await expect.poll(() => heard(page, 'machine')).toEqual([{ error: 'There is no state machine "none here"' }])
            await set(page, { stateMachine: false })
          }
          // Whoever has the ref has the player.
          expect(await page.evaluate(() => (window as unknown as Window).hero()!.player === (window as unknown as Window).before.player)).toBe(true)
        }

        await set(page, { name: 'second', segment: undefined, loop: true })
        await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
        expect(await page.evaluate(() => (window as unknown as Window).before.isConnected || !!(window as unknown as Window).before.player)).toBe(false)
        if (becomes !== 'css') await expect.poll(() => heard(page, 'ready').then((all) => all.at(-1))).toBe(400)
        const loaded = () => page.evaluate(async () => (await (window as unknown as Window).stats()).loaded)
        if (becomes === 'engine') await expect.poll(loaded).toBe(1)

        await set(page, { shown: false })
        await expect(hero).toHaveCount(0)
        if (becomes === 'engine') await expect.poll(loaded).toBe(0)
        await set(page, { shown: true })
        await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
        expect(wrong).toEqual([])
      })
    }

    test(`${name}, ${which}: a server writes the first picture, and nothing moves when scripts come`, async ({ browser, page }) => {
      const context = await browser.newContext({ javaScriptEnabled: false })
      const plain = await context.newPage()
      const { url } = made(`${name} ${which} server`)
      await plain.goto(url)
      const before = await box(plain)
      expect(before[0]).toMatchObject({ width: 200, height: 200 })
      expect(await plain.locator(which === 'css' ? '#hero>div>div' : which === 'url' ? '#hero>svg' : '#hero>img[data-still]').count()).toBe(1)
      await context.close()
      await page.goto(url)
      await expect.poll(() => kinds(page)).toEqual([['hero', becomes]])
      expect(await box(page)).toEqual(before)
    })
  }
}
