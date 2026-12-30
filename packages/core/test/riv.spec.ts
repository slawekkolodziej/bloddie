/** Pages with .riv files, for all adapters: their player is one of its own, whatever else is there. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { GREEN, RED } from '../../rive/test/make.ts'
import { rivPlayer, rivPlays } from '../src/compiled.ts'
import { kinds, middle, watch } from './page.ts'
import type { Made } from './setup.ts'

const names = ['vite', 'rspack', 'webpack', 'webpack-html', 'rsbuild', 'esbuild', 'bun', 'astro'].filter((name) => !process.env.ONLY || process.env.ONLY.split(',').includes(name))
const made = (name: string) => (JSON.parse(process.env.BLODDIE_MADE!) as Record<string, Made>)[name]!
const path = (name: string, page: string) => (name === 'astro' ? page : `${page}.html`)
const close = (color: number[]) => (shown: number[]) => shown.every((x, i) => Math.abs(x - color[i]!) < 4)
/** Under load, a screenshot of a canvas that was just replaced can stop all of Firefox for 10 s, the page and its worker too. */
const LOOK = { timeout: 15_000 }
const is = (page: Page, what: string, color: number[]) => expect.poll(async () => close(color)(await middle(page, what)), { ...LOOK, message: `${what} is ${color}` }).toBe(true)
const riv = new URL('../dist/riv/', import.meta.url)

test('one program needing extra operations selects them for the whole page', () => {
  const file = (core: number) => ({ acts: true, program: { data: Buffer.alloc(0), facts: { core } } })
  const small = rivPlayer([file(1)], ['raster']).build
  expect(small).toBe('acts-shapes-core')
  expect(rivPlays(small, file(0))).toBe(false)
  const both = rivPlayer([file(1), file(0)], ['raster', 'raster']).build
  expect(both).toBe('acts-shapes')
  expect(rivPlays(both, file(1))).toBe(true)
})

for (const name of names) {
  for (const mode of ['build', 'dev'] as const) {
    test.describe(`${name}, ${mode}`, () => {
      const open = (page: Page, which: string) => page.goto(made(name)[mode] + path(name, which))

      for (const which of ['door', 'doorway', 'neighbors', 'tenants']) test(`${which}: a click opens it, and the page hears of that and can close it`, async ({ page }) => {
        const { wrong } = watch(page)
        await open(page, which)
        await expect.poll(async () => (await kinds(page)).find(([id]) => id === 'door')).toEqual(['door', 'riv'])
        await is(page, '#door', RED)
        await page.evaluate(() => {
          const heard: unknown[] = ((window as any).heard = [])
          for (const type of ['stateMachineCustomEvent', 'stateMachineStateEntered', 'stateMachineBooleanInputValueChange']) document.querySelector('#door')!.addEventListener(type, (event) => heard.push((event as CustomEvent).detail))
        })
        // The worker has to hear that somebody listens.
        await page.waitForTimeout(100)
        await page.locator('#door').click()
        await is(page, '#door', GREEN)
        await expect.poll(() => page.evaluate(() => (window as any).heard)).toEqual(expect.arrayContaining([{ inputName: 'open', oldValue: false, newValue: true }, { state: 'Open' }, { eventName: 'Opened' }]))
        await page.evaluate(() => document.querySelector<any>('#door')!.player.stateMachineSetInput('open', false))
        await is(page, '#door', RED)
        expect(wrong).toEqual([])
      })

      test('a script opens it, and hears of that', async ({ page }) => {
        const { wrong } = watch(page)
        await open(page, 'feeding')
        await is(page, '#door', RED)
        await page.getByRole('button').click()
        await is(page, '#door', GREEN)
        await expect(page.locator('#line')).toHaveAttribute('title', 'Opened')
        expect(wrong).toEqual([])
      })

      test('far below another one, nothing of it is loaded until somebody gets near', async ({ page }) => {
        const { asked, wrong } = watch(page)
        await open(page, 'far')
        await expect.poll(async () => (await kinds(page))[0]![1]).toMatch(/compiled|engine/)
        await page.waitForTimeout(400)
        const theirs = () => asked.map((url) => url.split('/').at(-1)!).filter((name) => /rivb|^(acts|canvas)\b|riv\b/.test(name) && !/^gate/.test(name))
        if (mode === 'build') expect(theirs()).toEqual([])
        // A script does not have to wait for it.
        await page.evaluate(() => {
          const it = document.querySelector<any>('#door')
          it.addEventListener('stateMachineStateEntered', ({ detail }: CustomEvent) => ((window as any).entered = detail.state))
          it.player.stateMachineSetInput('open', true)
        })
        await page.locator('#door').scrollIntoViewIfNeeded()
        await expect.poll(async () => (await kinds(page))[1]).toEqual(['door', 'riv'])
        await is(page, '#door', GREEN)
        await expect.poll(() => page.evaluate(() => (window as any).entered)).toBe('Open')
        await page.locator('#door').click()
        await is(page, '#door', RED)
        await expect(page.locator('#door>img')).toHaveCSS('visibility', 'hidden')
        expect(wrong).toEqual([])
      })

      test('imports of all kinds come one after the other, each with its player', async ({ page }) => {
        const { wrong } = watch(page)
        await open(page, 'arrivals')
        await expect.poll(() => kinds(page)).toEqual([['door', 'riv']])
        await is(page, '#door', RED)
        await page.getByRole('button').click()
        // What plays an import that does not say it is up to all others of the app, or of the page in Astro.
        await expect.poll(() => kinds(page)).toEqual([['door', 'riv'], ['line', expect.stringMatching(/compiled|engine/)], ['slide', 'css'], ['idle', 'riv']])
        await page.locator('#door').click()
        await is(page, '#door', GREEN)
        expect(wrong).toEqual([])
      })
    })
  }

  test.describe(`${name}, build`, () => {
    test('an element can go from one kind to the other and back', async ({ page }) => {
      const { wrong } = watch(page)
      await page.goto(made(name).build + path(name, 'tenants'))
      await is(page, '#door', RED)
      const [line, door] = await page.evaluate(() => ['line', 'door'].map((id) => document.getElementById(id)!.getAttribute('src')!))
      const show = (src: string) => page.evaluate((src) => document.getElementById('door')!.setAttribute('src', src), src)
      await show(line!)
      await expect.poll(async () => close(RED)(await middle(page, '#door')), LOOK).toBe(false)
      await expect.poll(async () => (await kinds(page))[1]).toEqual(['door', 'engine'])
      await show(door!)
      await is(page, '#door', RED)
      await page.locator('#door').click()
      await is(page, '#door', GREEN)
      expect(wrong).toEqual([])
    })

    test('for who wants less motion the picture stays, and nothing is loaded until a script plays it', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const { wasm, wrong } = watch(page)
      await page.goto(made(name).build + path(name, 'neighbors'))
      await page.waitForTimeout(500)
      expect(wasm()).toEqual([])
      await page.evaluate(() => document.querySelector<any>('#line')!.play())
      await expect.poll(async () => (await kinds(page))[1]).toEqual(['line', 'compiled'])
      await page.locator('#door').evaluate((it: any) => it.play())
      await expect.poll(async () => (await kinds(page))[0]).toEqual(['door', 'riv'])
      expect(wrong).toEqual([])
    })

    for (const calm of [false, true]) test(`a tag that a server wrote waits for its own player, whichever comes first${calm ? ', and with less motion for a script' : ''}`, async ({ page }) => {
      test.skip(name === 'esbuild', 'it never sees the page, so both players are in one script')
      if (calm) await page.emulateMedia({ reducedMotion: 'reduce' })
      const { asked, wasm, wrong } = watch(page)
      let late = ''
      await page.route(made(name).build + path(name, 'neighbors'), async (route) => {
        const response = await route.fetch()
        const body = (await response.text())
          // A build that has the page writes this instead of the URL.
          .replace(/<bloddie-player\b[^>]* data-rivb=[^>]*>/, (tag) => tag.replace(/ data-css(="")?/, '').replace(' data-rivb=', ' src='))
          .replace(/<script\b[^>]*data-bloddie-gate[^>]*><\/script>/, (tag) => ((late = tag), ''))
        expect(body).toMatch(/<bloddie-player[^>]* src="?([^ ">]*\.rivb|data:application\/x-rivb)/)
        expect(body).not.toMatch(/ data-(css|rivb)/)
        expect(late).not.toBe('')
        await route.fulfill({ response, body })
      })
      await page.goto(made(name).build + path(name, 'neighbors'))
      await page.waitForFunction(() => customElements.get('bloddie-player'))
      await page.waitForTimeout(300)
      const still = page.locator('#door>img')
      await expect(still).toHaveCSS('visibility', 'visible')
      await is(page, '#door', RED)
      // The other one plays, and so does a file of that with nearly such a name.
      if (!calm) {
        await expect.poll(async () => (await kinds(page))[1]).toEqual(['line', 'compiled'])
        expect(await page.evaluate(() => {
          const line = document.createElement('bloddie-player')
          line.setAttribute('src', 'my-rivbox.json')
          document.body.append(line)
          return !!line.player && (line.remove(), true)
        })).toBe(true)
      }
      await page.evaluate((tag) => {
        const from = new DOMParser().parseFromString(tag, 'text/html').querySelector('script')!
        const script = document.createElement('script')
        for (const { name, value } of from.attributes) script.setAttribute(name, value)
        document.head.append(script)
      }, late)
      if (calm) {
        await page.waitForTimeout(500)
        await expect(still).toHaveCSS('visibility', 'visible')
        await is(page, '#door', RED)
        expect(wasm()).toEqual([])
        expect(asked.filter((url) => /\.rivb$/.test(url))).toEqual([])
        await page.locator('#door').evaluate((it: any) => it.play())
      }
      await expect.poll(async () => (await kinds(page))[0]).toEqual(['door', 'riv'])
      await expect(still).toHaveCSS('visibility', 'hidden')
      await page.locator('#door').click()
      await is(page, '#door', GREEN)
      expect(wrong).toEqual([])
    })

    test('their first picture is there without any script', async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false })
      const page = await context.newPage()
      await page.goto(made(name).build + path(name, 'neighbors'))
      const picture = page.locator('#door>img')
      expect(await picture.boundingBox()).toEqual(await page.locator('#door').boundingBox())
      await is(page, '#door', RED)
      await context.close()
    })

    test('a page loads what its files need, and none of it where it has none', async ({ page }) => {
      // By their bytes: a page with one kind of file gets the finished build as it is in the package.
      const wasms = new Map(['riv', 'compiled', 'levels'].flatMap((folder) => readdirSync(new URL(`../${folder}/`, riv)).filter((file) => file.endsWith('.wasm')).map((file) => [readFileSync(new URL(`../${folder}/${file}`, riv)).toString('base64'), `${folder}/${file}`])))
      // esbuild shares imports across entries with the mixed page. Server URLs lack a mask.
      const linked = ['engine.wasm', 'film.wasm', 'fx.wasm', 'gradients.wasm', 'images.wasm', 'outlines.wasm']
      for (const file of [...linked, 'original.wasm']) wasms.set(readFileSync(new URL(`../../player/dist/${file}`, import.meta.url)).toString('base64'), file)
      for (const [which, expected] of Object.entries({
        door: ['riv/acts-shapes-core.wasm'], doorway: ['riv/acts-sheet.wasm'], slides: [], slide: ['compiled/shapes.wasm'], compiled: ['compiled/all.wasm'],
        // A page with both kinds makes its players of the base and a patch for each, and loads no finished build.
        neighbors: ['levels/acts-lines.patch.wasm', 'levels/base.wasm', 'levels/lines.patch.wasm'],
        // Imports of all entries share a player, and those of .riv files have no other. A page with one kind still gets a finished build.
        ...(name === 'esbuild' && { doorway: ['riv/acts-shapes-core.wasm'], slide: ['riv/acts-shapes-core.wasm'], compiled: linked, neighbors: [...linked, 'riv/acts-shapes-core.wasm'] }),
      })) {
        const { asked } = watch(page)
        await page.goto(made(name).build + path(name, which))
        await page.waitForTimeout(500)
        const files = await Promise.all([...new Set(asked)].filter((url) => /\.wasm$/.test(url)).map(async (url) => (await (await page.request.get(url)).body()).toString('base64')))
        expect(files.flatMap((file) => wasms.get(file) ?? []).sort(), which).toEqual(expected)
        if (!expected.length) expect(asked.filter((url) => /riv/.test(url.split('/').at(-1)!))).toEqual([])
      }
    })

    test('a page with both kinds plays with the finished builds when a patch does not come, and says so once', async ({ page }) => {
      const patches = readdirSync(new URL('../levels/', riv)).filter((file) => file.endsWith('.patch.wasm')).map((file) => readFileSync(new URL(`../levels/${file}`, riv)).toString('base64'))
      const finished: string[] = []
      await page.route(/\.wasm$/, async (route) => {
        const response = await route.fetch()
        const body = (await response.body()).toString('base64')
        if (patches.includes(body)) return route.abort()
        finished.push(body)
        return route.fulfill({ response })
      })
      const warned: string[] = []
      page.on('console', (message) => message.type() === 'warning' && warned.push(message.text()))
      await page.goto(made(name).build + path(name, 'neighbors'))
      await expect.poll(async () => (await kinds(page)).sort()).toEqual([['door', 'riv'], ['line', 'compiled']])
      await is(page, '#door', RED)
      expect(warned.filter((text) => text.includes('Check for missing or mismatched files in levels/'))).toHaveLength(name === 'esbuild' ? 0 : 1)
      const whole = ['riv', 'compiled'].flatMap((folder) => readdirSync(new URL(`../${folder}/`, riv)).filter((file) => file.endsWith('.wasm')).map((file) => readFileSync(new URL(`../${folder}/${file}`, riv)).toString('base64')))
      expect(finished.filter((body) => whole.includes(body)).length).toBe(name === 'esbuild' ? 1 : 2)
    })

    test('the report says what plays them, and why nothing can', async () => {
      const said = made(name).said.replaceAll('src/pages/_parts/', '')
      const lines = [...new Set(said.split('\n').filter((line) => /\.riv: /.test(line)).map((line) => line.replace(/^.*?(\w+\.riv)/, '$1')))].sort()
      // Astro does not build with that one. Another bundler may say so meanwhile.
      if (name === 'astro' && !lines.some((line) => /^words/.test(line))) lines.push('words.riv: can\'t be played: it has special text features, which Bloddie can\'t play yet')
      // It has only imports. What one of them cannot play ends the build.
      if (name === 'esbuild') return expect(lines).toEqual([
        'door.riv: compiled for the .riv player with its state machine, 0.2 KB -> 0.3 KB, still 0.2 KB; not CSS: a state machine controls it',
        'idle.riv: CSS, 0.2 KB -> 0.2 KB in the page, 1 elements, no player',
        'idle.riv: compiled for the .riv player with its state machine, 0.2 KB -> 0.2 KB, still 0.2 KB; not CSS: a state machine controls it',
        'slide.riv: CSS, 0.1 KB -> 0.2 KB in the page, 1 elements, no player',
        'slide.riv: compiled for the .riv player, 0.1 KB -> 0.2 KB, still 0.2 KB; not CSS: add "&render=css" to the import for CSS',
      ])
      expect(lines).toEqual([
        'door.riv: compiled for the .riv player with its state machine, 0.2 KB -> 0.3 KB, still 0.2 KB; not CSS: a state machine controls it',
        'door.riv: compiled for the .riv player with its state machine, 0.2 KB -> 0.3 KB, still 0.2 KB; not CSS: you asked for canvas',
        'idle.riv: CSS, 0.2 KB -> 0.2 KB in the page, 1 elements, no player',
        'idle.riv: compiled for the .riv player with its state machine, 0.2 KB -> 0.2 KB, still 0.2 KB; not CSS: a state machine controls it',
        'slide.riv: CSS, 0.1 KB -> 0.2 KB in the page, 1 elements, no player',
        'slide.riv: compiled for raster, 0.1 KB -> 0.2 KB, still 0.2 KB; not CSS: you asked for raster',
        'slide.riv: compiled for the .riv player, 0.1 KB -> 0.2 KB, still 0.2 KB; not CSS: you asked for raster',
        'words.riv: can\'t be played: it has special text features, which Bloddie can\'t play yet',
      ])
    })

    test('nothing of theirs is written twice', async () => {
      const folder = made(name).folder
      const all = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => /\.wasm$/.test(file)).map((file) => readFileSync(join(folder, file)).toString('base64'))
      expect(new Set(all).size).toBe(all.length)
    })
  })
}
