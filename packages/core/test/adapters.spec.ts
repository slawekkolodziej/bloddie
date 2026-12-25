/** The same for all adapters, so that none of them can go its own way. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { cases } from './cases.ts'
import { kinds, watch } from './page.ts'
import type { Made } from './setup.ts'

const names = ['vite', 'rspack', 'webpack', 'webpack-html', 'rsbuild', 'astro'].filter((name) => !process.env.ONLY || process.env.ONLY.split(',').includes(name))
/** Those whose development server knows all scripts of a page, and so chooses as the build does. */
const whole = ['vite', 'rspack', 'webpack', 'webpack-html', 'rsbuild']
const made = (name: string) => (JSON.parse(process.env.BLODDIE_MADE!) as Record<string, Made>)[name]!
const path = (name: string, page: string) => (name === 'astro' ? page : `${page}.html`)

for (const name of names) {
  for (const mode of ['build', 'dev'] as const) {
    test.describe(`${name}, ${mode}`, () => {
      const chooses = mode === 'build' || whole.includes(name)
      const open = (page: Page, which: string) => page.goto(made(name)[mode] + path(name, which))

      for (const [which, { items }] of Object.entries(cases)) {
        if (!items.length) continue
        test(`${which}: each animation is what it can be, and plays`, async ({ page }) => {
          const { wrong, wasm } = watch(page)
          await open(page, which)
          const expected = items.map(({ becomes, attributes }) => [attributes.id, chooses || becomes === attributes.render ? becomes : 'engine'])
          await expect.poll(() => kinds(page)).toEqual(expected)
          if (expected.every(([, kind]) => kind === 'css')) {
            await page.waitForTimeout(300)
            expect(wasm()).toEqual([])
            expect(await page.evaluate(() => !!customElements.get('bloddie-player'))).toBe(false)
          } else expect(wasm().length).toBeGreaterThan(0)
          expect(wrong).toEqual([])
        })
      }

      test('an import gives scripts the same', async ({ page }) => {
        const { wrong } = watch(page)
        await open(page, 'imports')
        await expect.poll(() => kinds(page)).toEqual([['line', 'engine'], ['orbit', 'css']])
        expect(await page.locator('#line>img').getAttribute('src')).toMatch(/^data:image\/svg/)
        expect(wrong).toEqual([])
      })

      test('the first picture is that of the segment, and there without any script', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false })
        const page = await context.newPage()
        await open(page, 'segment')
        const picture = page.locator('#part>img')
        expect(await picture.getAttribute('data-still')).toBe('12')
        const [outer, inner] = [await page.locator('#part').boundingBox(), await picture.boundingBox()]
        expect(inner).toEqual(outer)
        expect([outer!.width, outer!.height]).toEqual([200, 200])
        await context.close()
      })

      test('who wants less motion loads no engine', async ({ browser }) => {
        const context = await browser.newContext({ reducedMotion: 'reduce' })
        const page = await context.newPage()
        const { wasm, wrong } = watch(page)
        for (const which of ['segment', 'priority']) await open(page, which)
        await page.waitForTimeout(1000)
        expect(wasm()).toEqual([])
        expect(wrong).toEqual([])
        await context.close()
      })
    })
  }

  test.describe(`${name}, build`, () => {
    // In this order: the worker, the wasm, the animation, and for the engine a module for its blur.
    for (const [which, kind, files] of [['priority', 'engine', 4], ['urgent', 'compiled', 3]] as const) test(`${which} starts the downloads in the head, under the names that the player asks for`, async ({ page }) => {
      const { asked, wrong } = watch(page)
      await page.goto(made(name).build + path(name, which))
      await expect.poll(() => kinds(page)).toEqual([['first', kind]])
      const { early, meta } = await page.evaluate(() => {
        const script = [...document.head.querySelectorAll('script')].find((it) => it.textContent!.includes('bloddieEarly='))!
        const urls = [...script.textContent!.matchAll(/["`]([^"`]+\.\w+)["`]/g)].map(([, url]) => new URL(url!, document.baseURI).href)
        // Only the title may be before it, or what tells how to read the page.
        return { early: urls, meta: [...document.head.children].slice(0, [...document.head.children].indexOf(script)).map((it) => it.tagName) }
      })
      expect(meta.filter((tag) => tag !== 'META')).toEqual([])
      expect(early).toHaveLength(files)
      for (const url of early) expect(asked).toContain(url)
      const wasm = [...new Set(asked.filter((url) => /\.wasm/.test(url)))]
      expect(wasm.sort()).toEqual(early.filter((url) => /\.wasm/.test(url)).sort())
      expect(asked.filter((url) => url === early[1])).toHaveLength(1)
      expect(wrong).toEqual([])
    })

    test('the player is in files of its own, each of them once and with a hash in its name', async () => {
      const all = readdirSync(made(name).folder, { recursive: true, encoding: 'utf8' })
      const wasm = all.filter((file) => file.endsWith('.wasm'))
      const names = new Map(['../../player/dist/', '../dist/compiled/'].flatMap((from) => {
        const folder = new URL(from, import.meta.url)
        return readdirSync(folder).filter((file) => file.endsWith('.wasm')).map((file) => [readFileSync(new URL(file, folder)).toString('base64'), (from.includes('compiled') ? 'compiled/' : '') + file] as const)
      }))
      // All of the engine, and of the others only what a page here needs.
      expect(wasm.map((file) => names.get(readFileSync(join(made(name).folder, file)).toString('base64'))).sort()).toEqual([
        'compiled/all.wasm', 'compiled/clock.wasm', 'compiled/drawings.wasm', 'compiled/lines.wasm',
        'engine.wasm', 'expr.wasm', 'fx.wasm', 'images.wasm', 'shapes.wasm', 'text.wasm', 'warp.wasm', 'zip.wasm',
      ])
      for (const file of all.filter((file) => /\.(wasm|js|json|bin)$/.test(file))) expect(file).toMatch(/[-.\/\w]*[\w-]{8,}/)
      const scripts = all.filter((file) => file.endsWith('.js')).map((file) => readFileSync(join(made(name).folder, file), 'utf8'))
      expect(scripts.filter((script) => script.includes('AGFzbQ'))).toEqual([])
    })

    test('the report says why something is not CSS', async () => {
      const { said } = made(name)
      const lines = said.replaceAll('src/pages/_parts/', '').split('\n').filter((line) => /(CSS|engine|raster|canvas), /.test(line)).map((line) => line.replace(/^.*?(\w+\.json)/, '$1'))
      const tags = [...new Set(lines)].filter((line) => !/import/.test(line)).sort()
      const other = 'orbit.json: engine, 0.7 KB, picture 0.6 KB; not compiled: orbit.json on the same page needs the engine: as asked; not CSS: '
      expect(tags).toEqual([
        'blur.json: compiled for raster, 0.9 KB -> 0.9 KB, picture 1.5 KB; not CSS: as asked',
        'blur.json: engine, 0.9 KB, picture 1.5 KB; not CSS: as asked',
        'line.json: compiled for canvas, 0.4 KB -> 0.2 KB, picture 0.2 KB; not CSS: as asked',
        'line.json: compiled for raster, 0.4 KB -> 0.2 KB, picture 0.2 KB; not CSS: a line changes',
        `${other.replace('orbit.json: engine, 0.7 KB, picture 0.6 KB', 'line.json: engine, 0.4 KB, picture 0.2 KB')}a line changes`,
        'orbit.json: CSS, 0.7 KB -> 1.2 KB in the page, 5 elements, no player',
        'orbit.json: CSS, 0.7 KB -> 1.7 KB in the page, 5 elements, no player',
        'orbit.json: compiled for raster, 0.7 KB -> 0.5 KB, picture 0.6 KB; not CSS: a script mentions "held"',
        'orbit.json: engine, 0.7 KB, picture 0.6 KB; not CSS: as asked',
        `${other}a script listens to it`,
        `${other}a script mentions "named"`,
        `${other}a script mentions "script"`,
      ])
    })
  })
}
