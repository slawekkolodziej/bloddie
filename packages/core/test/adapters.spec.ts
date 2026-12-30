/** The same for all adapters, so that none of them can go its own way. */
import { readdirSync, readFileSync, watch as watchFolder, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { adapters, photo, poster } from './adapters.ts'
import { ALBUM, broken, canvas, cases, free, halfBroken, hot, NO_CSS, painted, stray } from './cases.ts'
import { follow, kinds, look, middle, watch } from './page.ts'
import { drip, serve } from './serve.ts'
import type { Made } from './setup.ts'
import { listen } from '../../player/test/chirp.ts'

const names = ['vite', 'rspack', 'webpack', 'webpack-html', 'rsbuild', 'esbuild', 'bun', 'astro'].filter((name) => !process.env.ONLY || process.env.ONLY.split(',').includes(name))
/** Those whose development server knows all scripts of a page, and so chooses as the build does. */
const whole = ['vite', 'rspack', 'webpack', 'webpack-html', 'rsbuild', 'esbuild']
const made = (name: string) => (JSON.parse(process.env.BLODDIE_MADE!) as Record<string, Made>)[name]!
const path = (name: string, page: string) => (name === 'astro' ? page : `${page}.html`)

function canWatch() {
  try {
    watchFolder(tmpdir()).close()
    return true
  } catch {
    return false
  }
}

for (const name of names) {
  for (const mode of ['build', 'dev'] as const) {
    test.describe(`${name}, ${mode}`, () => {
      const chooses = mode === 'build' || whole.includes(name)
      const open = (page: Page, which: string) => page.goto(made(name)[mode] + path(name, which))

      for (const [which, { items, script }] of Object.entries(cases)) {
        if (!items.length || /innerHTML/.test(script ?? '')) continue
        test(`${which}: each animation is what it can be, and plays`, async ({ page }) => {
          const { wrong, wasm } = watch(page)
          if (which === 'singing') await page.addInitScript(listen)
          await open(page, which)
          if (which === 'far') await page.locator('#door').scrollIntoViewIfNeeded()
          const expected = items.filter(({ becomes }) => !['astro', 'esbuild'].includes(name) || becomes !== 'nothing').map(({ file, becomes, attributes }) => {
            const riv = /riv$/.test(file)
            // Imports of .riv files are for their own player, and esbuild has nothing but imports.
            if (name === 'esbuild' && riv && becomes === 'compiled') return [attributes.id, 'riv']
            return [attributes.id, chooses || becomes === attributes.render || becomes === 'nothing' ? becomes : riv ? 'riv' : 'engine']
          })
          await expect.poll(() => kinds(page)).toEqual(expected)
          if (which === 'singing') {
            if (mode === 'build') expect(made(name).said).toMatch(/beside\.json: compiled .*sounds 31\.3 KB -> \d+\.\d KB/)
            await page.locator('#singing').click()
            await expect.poll(() => page.evaluate(() => window.heard().level)).toBeGreaterThan(0.01)
          }
          if (expected.every(([, kind]) => kind === 'css')) {
            await page.waitForTimeout(300)
            expect(wasm()).toEqual([])
            // A button pauses this one. Where the build sees no pages, it is an import that asks for CSS.
            expect(await page.evaluate(() => !!customElements.get('bloddie-player'))).toBe(which === 'handler' && name !== 'esbuild')
          } else expect(wasm().length).toBeGreaterThan(0)
          expect(wrong).toEqual([])
        })
      }

      test('files next to a JSON come with it, and its sounds only where somebody wants to hear them', async ({ page }) => {
        test.setTimeout(90_000)
        const { wrong } = watch(page)
        await open(page, 'beside')
        await expect.poll(() => kinds(page)).toEqual([['heard', chooses && name !== 'esbuild' ? 'compiled' : 'engine'], ['quiet', 'engine'], ['imported', 'engine']])
        expect(await page.evaluate(() => document.body.title)).toBe('true,')
        // The photo is red in the middle. Its picture in the page is not what counts here.
        await page.addStyleTag({ content: 'bloddie-player>img{visibility:hidden!important}' })
        for (const id of ['heard', 'quiet', 'imported']) await expect.poll(async () => (await middle(page, `#${id}`)).map((it, i) => Math.abs(it - [226, 53, 43][i]!) < 12), { message: id, timeout: 20_000 }).toEqual([true, true, true])
        expect(wrong).toEqual([])
        if (mode === 'dev') return
        const quiet = await page.locator('#quiet').evaluate(async it => (await (await fetch(it.getAttribute('src')!)).json()).assets)
        expect(quiet[0].p).toMatch(/^data:image\/avi/)
        expect(quiet[1].p).toBe('chirp.wav')
        if (name !== 'esbuild') expect(await page.locator('#heard').getAttribute('src')).toContain('#sound=')
      })

      test('an import gives scripts the same', async ({ page }) => {
        // This one has compiled files, but the next brings the engine itself.
        // What that one still loads is no concern of the next: WebKit complains about each request that a new page ends.
        if (mode === 'dev') await open(page, 'late').then(() => page.waitForLoadState('networkidle'))
        const { wrong } = watch(page)
        await open(page, 'imports')
        await expect.poll(() => kinds(page)).toEqual([['line', 'engine'], ['orbit', 'css']])
        expect(await page.locator('#line>img').getAttribute('src')).toMatch(/^data:image\/svg/)
        expect(wrong).toEqual([])
      })

      test('what optimize() gives plays next to imports, with one player', async ({ page }) => {
        const { wrong } = watch(page)
        page.on('console', (message) => /player/.test(message.text()) && !/unreachable code after return/.test(message.text()) && wrong.push(message.text()))
        await open(page, 'optimized')
        await expect.poll(() => kinds(page)).toEqual([['line', chooses ? 'compiled' : 'engine'], ['door', 'riv'], ['compiled', 'compiled'], ['engine', 'engine']])
        expect(wrong).toEqual([])
      })

      test('compiled imports, those of chunks that load later and tags share one player', async ({ page }) => {
        const { wrong, wasm, asked } = watch(page)
        await open(page, 'late')
        // Astro's development server plays everything with the engine.
        const kind = chooses ? 'compiled' : 'engine'
        await expect.poll(() => kinds(page)).toEqual([['tag', kind], ['line', kind]])
        await page.getByRole('button').click()
        await expect.poll(() => kinds(page)).toEqual([['tag', kind], ['line', kind], ['orbit', kind]])
        await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('bloddie-player>img')].map((it) => it.style.visibility))).toEqual(['hidden', 'hidden', 'hidden'])
        const linked = new Set(wasm()).size > 1
        if (linked) {
          const core = readFileSync(new URL('../../player/dist/engine.wasm', import.meta.url))
          const modules = await Promise.all([...new Set(wasm())].map(async url => (await page.request.get(url)).body()))
          expect(modules.filter(bytes => bytes.equals(core))).toHaveLength(1)
        }
        else expect(new Set(wasm()).size).toBe(1)
        if (mode === 'build' && !linked) {
          // In Astro what other pages have counts, too, and one has a blur: it chooses before pages are finished. For esbuild all of them are one app.
          const file = new URL(`../dist/compiled/${['astro', 'esbuild'].includes(name) ? 'all' : 'drawings'}.wasm`, import.meta.url)
          expect((await (await page.request.get(wasm()[0]!)).body()).equals(readFileSync(file))).toBe(true)
          const scripts = await Promise.all([...new Set(asked)].filter((url) => /\.js$/.test(url)).map(async (url) => (await page.request.get(url)).text()))
          // Rspack and webpack have no way to give a script of the page to its tags.
          const players = ['vite', 'esbuild', 'bun', 'astro'].includes(name) ? 1 : 2
          // Nor does a component bring that of the engine.
          expect(scripts.join('').split('observedAttributes').length - 1).toBe(players)
        }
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
    test('images get smaller, and every player shows them', async ({ page }) => {
      test.setTimeout(90_000)
      const { wrong } = watch(page)
      const { channels } = await sharp(photo).stats()
      for (const [which, ids] of [['photo', ['css', 'compiled']], ['live', ['engine']]] as const) {
        await page.goto(made(name).build + path(name, which))
        await expect.poll(() => kinds(page)).toEqual(ids.map((id) => [id, id]))
        for (const id of ids) {
          if (id !== 'css') await expect(page.locator(`#${id}>img`)).toHaveCSS('visibility', 'hidden')
          // It moves a little, and Firefox takes its time on a busy machine.
          await expect.poll(async () => {
            const shown = await sharp(await page.locator(`#${id}`).screenshot()).stats()
            return Math.max(...channels.slice(0, 3).map(({ mean }, i) => Math.abs(shown.channels[i]!.mean - mean)))
          }, { message: id, timeout: 20_000 }).toBeLessThan(8)
        }
      }
      expect(wrong).toEqual([])
      const { folder, said } = made(name)
      const all = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => /\.\w+$/.test(file)).map((file) => readFileSync(join(folder, file), 'latin1'))
      const start = photo.subarray(0, 60)
      expect(all.filter((text) => text.includes(start.toString('latin1')) || text.includes(photo.toString('base64', 0, 60)))).toEqual([])
      expect(said).toMatch(/photo\.json: engine, [\d.]+ KB, images [\d.]+ KB -> [\d.]+ KB/)
    })

    for (const [which, backend] of [['album', 'raster'], ['gallery', 'canvas']] as const) test(`${which} plays before all of its images are there, and stands still where one is missing`, async ({ page }) => {
      const { asked, wrong } = watch(page)
      const { url, send, close } = await drip(made(name).folder)
      const colors = await look(page)
      await page.goto(url + path(name, which))
      // Not all of the first image.
      send(0.15)
      await page.waitForTimeout(400)
      expect(await kinds(page)).toEqual([[which, 'nothing']])
      // Half of the second.
      send(0.4)
      await expect.poll(() => kinds(page)).toEqual([[which, 'compiled']])
      const frame = await follow(page)
      await expect.poll(frame, { intervals: [40] }).toBeGreaterThan(38)
      await page.waitForTimeout(400)
      expect(await frame()).toBeLessThan(46)
      expect([...new Set(await colors())]).toEqual([0])
      send(1)
      await expect.poll(frame, { intervals: [40] }).toBeGreaterThan(160)
      await expect.poll(frame, { intervals: [40] }).toBeLessThan(20)
      // All of them, in their order, and never none.
      expect([...new Set(await colors())]).toEqual([0, 1, 2, 3])
      expect(asked.filter((it) => /\.bin/.test(it))).toHaveLength(1)
      expect(made(name).said).toContain(`album.json: compiled for ${backend}`)
      expect(wrong).toEqual([])
      close()
    })

    test('backwards, the first picture is the frame that the player begins with', async ({ browser, page }) => {
      const context = await browser.newContext({ javaScriptEnabled: false })
      const plain = await context.newPage()
      for (const it of [plain, page]) await it.goto(made(name).build + path(name, 'backwards'))
      await expect.poll(async () => (await kinds(page))[1]).toEqual(['player', 'compiled'])
      const [picture, player] = [await middle(plain, '#picture'), () => middle(page, '#player')]
      for (const [i, x] of ALBUM[3]!.entries()) expect(Math.abs(picture[i]! - x)).toBeLessThan(50)
      await expect.poll(async () => Math.max(...(await player()).map((x, i) => Math.abs(x - picture[i]!)))).toBeLessThan(12)
      await context.close()
    })

    test('large images are in the first picture, too, but small', async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false })
      const page = await context.newPage()
      const { channels } = await sharp(poster).stats()
      for (const [which, id] of [['poster', 'compiled'], ['billboard', 'engine']] as const) {
        await page.goto(made(name).build + path(name, which))
        const picture = page.locator(`#${id}>img`)
        const src = (await picture.getAttribute('src'))!
        const svg = src.startsWith('data:') ? decodeURIComponent(src) : await (await page.request.get(new URL(src, page.url()).href)).text()
        const image = Buffer.from(/base64,([^"']*)/.exec(svg)![1]!, 'base64')
        expect(image.length).toBeLessThan(poster.length / 20)
        expect((await sharp(image).metadata()).width).toBe(320)
        const shown = await sharp(await picture.screenshot()).stats()
        channels.slice(0, 3).forEach(({ mean }, i) => expect(Math.abs(shown.channels[i]!.mean - mean), `${id}, color ${i}`).toBeLessThan(4))
      }
      expect(made(name).said).toMatch(/poster\.json: engine, [\d.]+ KB, images [\d.]+ KB -> [\d.]+ KB, still [\d.]+ KB, small/)
      await context.close()
    })

    // In this order: the worker, the wasm, the animation, and for the engine a module for its blur.
    for (const [which, kind, files] of [['priority', 'engine', 6], ['urgent', 'compiled', 3]] as const) test(`${which} starts the downloads in the head, under the names that the player asks for`, async ({ page }) => {
      test.skip(name === 'esbuild', 'it knows no HTML')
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
      const names = new Map(['../../player/dist/', '../dist/compiled/', '../dist/riv/', '../dist/levels/'].flatMap((from) => {
        const folder = new URL(from, import.meta.url)
        return readdirSync(folder).filter((file) => file.endsWith('.wasm')).map((file) => [readFileSync(new URL(file, folder)).toString('base64'), (/compiled|riv|levels/.exec(from)?.[0].concat('/') ?? '') + file] as const)
      }))
      // optimized.js can receive any file from the server at run time. It makes its players of the base and a patch, and has two finished builds for
      // when that fails. Where the browser draws a program, there are no patches.
      const levels = [...names.values()].filter((name) => name.startsWith('levels/')).sort()
      // The door is an import of the site, and has the finished build for it.
      const marks = [...names.values()].filter(name => name.startsWith('riv/') && name.endsWith('-mark.wasm'))
      const programs = [...marks, 'riv/acts-full.wasm', 'riv/acts-shapes-core.wasm', 'riv/acts-sheet.wasm', 'riv/reel-sheet.wasm'].sort()
      expect(wasm.map((file) => names.get(readFileSync(join(made(name).folder, file)).toString('base64'))).sort()).toEqual([
        'compiled/all-slots.wasm', ...(name === 'esbuild' ? [] : ['compiled/all.wasm', 'compiled/clock.wasm', 'compiled/images.wasm', 'compiled/lines.wasm', 'compiled/pictures.wasm']), 'compiled/rig.wasm', ...(name === 'esbuild' ? [] : ['compiled/shapes.wasm']),
        'engine.wasm', 'expr.wasm', 'film.wasm', 'fx.wasm', 'images.wasm', ...levels, 'machine.wasm', 'original.wasm', 'outlines.wasm', 'rare.wasm', ...programs, 'shapes.wasm', 'sound.wasm', 'text.wasm', 'warp.wasm', 'zip.wasm',
      ])
      for (const file of all.filter((file) => /\.(wasm|js|json|bin|score)$/.test(file) && !(name === 'esbuild' && file.replace('.js', '') in cases))) expect(file).toMatch(/[-.\/\w]*[\w-]{8,}/)
      const scripts = all.filter((file) => file.endsWith('.js')).map((file) => readFileSync(join(made(name).folder, file), 'utf8'))
      expect(scripts.filter((script) => script.includes('AGFzbQ') || script.includes('data:text/javascript'))).toEqual([])
      // Without our plugin, Vite would inline them if they were smaller.
      for (const part of ['fonts', 'images', 'score', 'plugins/compiled/score', 'plugins/riv/score']) expect(readFileSync(new URL(`../../player/dist/${part}.js`, import.meta.url)).length).toBeGreaterThanOrEqual(4096)
    })

    test('imports for the canvas get it, unless another one needs the rasterizer, and those whose colors change can do that', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'the others have the page with a tag for it')
      test.setTimeout(60_000)
      const compiled = new URL('../dist/compiled/', import.meta.url)
      const players = new Map(readdirSync(compiled).map((file) => [readFileSync(new URL(file, compiled)).toString('base64'), file]))
      const slots: typeof canvas = [[painted, ['lines-slots.wasm', 'raster-slots.js']]]
      for (const [i, [it, expected]] of [...canvas, ...slots].entries()) {
        const { folder } = await adapters[name]!({ page: it }, `canvas-${name}-${i}`).build()
        const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => /\.(js|wasm)$/.test(file))
        expect(files.flatMap((file) => players.get(readFileSync(join(folder, file)).toString('base64')) ?? []).filter((file) => file !== 'page.js').sort()).toEqual(expected)
        const host = await serve(folder)
        const { wrong } = watch(page)
        await page.goto(host.url + path(name, 'page'))
        await expect.poll(() => kinds(page).then((all) => all.map(([, kind]) => kind))).toEqual(i === 1 ? ['compiled', 'compiled'] : ['compiled'])
        if (it === painted) await expect.poll(() => middle(page, '#inked')).toEqual([0, 128, 51])
        expect(wrong).toEqual([])
        host.close()
      }
    })

    for (const [i, [what, { app, becomes, ids, says }]] of Object.entries(free).entries()) test(`an import that does not say what plays it gets what works, with ${what}`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'what differs between browsers is tested above')
      test.setTimeout(60_000)
      const { folder, said } = await adapters[name]!({ page: app }, `free-${name}-${i}`).build()
      for (const it of says) expect(said).toMatch(it)
      const host = await serve(folder)
      const { wrong, wasm, asked } = watch(page)
      if (what === 'a sound button') await page.addInitScript(listen)
      await page.goto(host.url + path(name, 'page'))
      // Next to a player for everything only the files that it asks for tell more.
      const both = ids.includes('optimized')
      const expected = ids.map((id) => [id, id === 'tag' && becomes === 'engine' && what !== 'a tag that needs the engine' ? 'compiled' : id === 'door' ? 'riv' : both && id === 'line' ? 'engine' : becomes])
      await expect.poll(() => kinds(page)).toEqual(expected)
      // The script fetches the JSON itself. Only the player asks for the tape.
      if (what === 'a tag that needs the engine') {
        expect(asked.filter(url => url.endsWith('.bin'))).toHaveLength(1)
        expect(page.workers()).toHaveLength(1)
      }
      if (both) expect(wasm().filter((url) => /engine/.test(url))).toEqual([])
      else if (becomes === 'css') {
        expect(wasm()).toEqual([])
        // A script holds it.
        expect(await page.locator('#photo').evaluate((it) => it.shadowRoot!.querySelector<HTMLElement>('div>div>div')!.style.animationPlayState)).toBe('paused')
      } else if (becomes === 'compiled') {
        // With a .riv file in the app there are two finished builds. Or the base and a patch for each player, if the page knew of both before the
        // first one started: then even one of them alone is the base and a patch.
        const mixed = /\.riv\?/.test(app.script ?? '')
        expect(ids.includes('door') ? [2, 3] : mixed && name !== 'astro' ? [2] : [1]).toContain(new Set(wasm()).size)
      }
      await expect(page.locator(`div:has(>#${ids.includes('line') ? 'line' : 'orbit'})`)).toHaveAttribute('title', 'true')
      if (what === 'a sound button') {
        await page.locator('#orbit').click()
        await expect.poll(() => page.evaluate(() => window.heard().level)).toBeGreaterThan(0.01)
      }
      if (ids.includes('door')) {
        // As a server writes it: the element is there before its player.
        const src = await page.locator('#line').getAttribute('src')
        await page.route(page.url(), async (route) => {
          const response = await route.fetch()
          return route.fulfill({ response, body: (await response.text()).replace(/(<body[^>]*>)/, `$1<bloddie-player id="written" src="${src}" width="200" height="200" style="width:200px"></bloddie-player>`) })
        })
        await page.reload()
        await expect.poll(() => kinds(page)).toEqual([['written', 'compiled'], ...expected])
      }
      expect(wrong).toEqual([])
      host.close()
    })

    test('development tells about a URL that a build may not play, and what to add', async ({ browser, browserName }) => {
      test.skip(browserName !== 'chromium', 'needs no other browser')
      test.setTimeout(60_000)
      for (const [i, more] of ['', `import 'bloddie/element'\n`].entries()) {
        const page = await browser.newPage()
        const { wrong } = watch(page)
        const { url, close } = await adapters[name]!({ page: stray(more) }, `stray-${name}-${i}`).dev()
        try {
          await page.goto(url + path(name, 'page'))
          // esbuild knows no development, so there it is as in every build.
          const same = name === 'esbuild' && !more
          await expect.poll(() => kinds(page), { timeout: 20_000 }).toEqual([['stray', same ? 'nothing' : 'engine']])
          await page.waitForTimeout(1500)
          const told = [same ? expect.stringMatching(/This player only plays compiled files, so it can't play a new src/) : expect.stringMatching(/^bloddie: \S*later plays in development, but may not play in a build\. .* add this line to your app: import 'bloddie\/element'$/)]
          expect(wrong).toEqual(more ? [] : told)
        } finally {
          await page.close()
          await close()
        }
      }
      const { folder } = made(name)
      for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' })) if (file.endsWith('.js')) expect(readFileSync(join(folder, file), 'utf8')).not.toContain('plays in development')
    })

    if (['vite', 'rspack', 'webpack'].includes(name)) test('a build that watches decides again what plays imports that do not say it', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'needs no other browser')
      test.setTimeout(60_000)
      const app = free.nothing!.app
      const adapter = adapters[name]!({ page: app }, `watch-${name}`)
      const watching = await adapter.watch!()
      try {
        await watching.next()
        const host = await serve(watching.folder)
        const shows = async (becomes: string) => {
          await page.goto(host.url + path(name, 'page'))
          await expect.poll(() => kinds(page)).toEqual([['tag', 'compiled'], ['line', becomes], ['orbit', becomes]])
        }
        await shows('compiled')
        const later = readFileSync(`${adapter.files}later.js`, 'utf8')
        const edit = async (text: string) => {
          // Not in the moment in which the last one was read.
          await page.waitForTimeout(1200)
          const next = watching.next()
          writeFileSync(`${adapter.files}later.js`, text)
          await next
        }
        await edit(`import 'bloddie/element'\n${later}`)
        await shows('engine')
        await edit(later)
        await shows('compiled')
        host.close()
      } finally {
        await watching.close()
      }
    })

    test('an edited animation shows without a reload by hand', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Playwright\'s Firefox does not survive the socket')
      test.skip(name === 'bun' && !canWatch(), 'Bun cannot poll, and this machine has no watchers for files left')
      test.skip(name === 'webpack-html', 'webpack-dev-server cannot build HTML entries, with or without the plugin')
      test.setTimeout(60_000)
      // As their own commands say. A build in the same process has left another.
      process.env.NODE_ENV = 'development'
      const adapter = adapters[name]!({ edit: hot }, `hot-${name}`)
      const server = await adapter.dev(true)
      try {
        const { wrong } = watch(page)
        await page.goto(server.url + path(name, 'edit'))
        const kind = whole.includes(name) ? 'compiled' : 'engine'
        const all = [['css', 'css'], ['tag', kind], ['line', kind]]
        await expect.poll(() => kinds(page), { timeout: 20_000 }).toEqual(all)
        // While it reloads there is nothing.
        const shown = () => page.evaluate(() => [...document.querySelectorAll('bloddie-player')].map((it) => it.getAttribute('width') ?? it.innerHTML)).catch(() => [])
        const [css, ...before] = await shown()
        const edit = (file: string) => writeFileSync(`${adapter.files}${file}.json`, readFileSync(`${adapter.files}${file}.json`, 'utf8').replace(/"w":\d+/, '"w":160'))
        // Not in the moment in which the server has read it.
        await page.waitForTimeout(1500)
        edit('line')
        // Bun does not make its HTML again until that is edited.
        await expect.poll(shown, { timeout: 15_000 }).toEqual([css, name === 'bun' ? '200' : '160', '160'])
        await expect.poll(() => kinds(page)).toEqual(all)
        expect(before).toEqual(['200', '200'])
        if (name === 'bun') return
        await page.waitForTimeout(1500)
        edit('orbit')
        await expect.poll(async () => (await shown())[0] ?? css, { timeout: 15_000 }).not.toBe(css)
        await expect.poll(() => kinds(page).catch(() => [])).toEqual(all)
        expect(wrong).toEqual([])
      } finally {
        await server.close()
        delete process.env.NODE_ENV
      }
    })

    test('in development, an import that cannot be CSS is an error in its module, and the rest plays', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium' || name === 'webpack-html', 'as above')
      test.skip(['esbuild', 'bun'].includes(name), 'there the whole build fails, or the page')
      test.setTimeout(60_000)
      process.env.NODE_ENV = 'development'
      const server = await adapters[name]!({ page: halfBroken }, `half-${name}`).dev(true)
      try {
        const { wrong } = watch(page)
        await page.goto(server.url + path(name, 'page'))
        await expect.poll(() => kinds(page).catch(() => []), { timeout: 20_000 }).toEqual([['line', 'engine']])
        // Vite shows it over the page, and the others throw it.
        await expect.poll(async () => [...wrong, await page.evaluate(() => document.querySelector('vite-error-overlay')?.shadowRoot?.textContent)].join('\n').replace(/\s+/g, ' ')).toMatch(NO_CSS)
      } finally {
        await server.close()
        delete process.env.NODE_ENV
      }
    })

    test('a build stops when a file cannot use the requested format', async ({ browserName }) => {
      test.skip(browserName !== 'chromium', 'needs no browser')
      test.setTimeout(60_000)
      for (const [i, [what, [it, says]]] of Object.entries(broken).entries()) {
        if (name === 'esbuild' && it.items.length) continue
        const failed = await adapters[name]!({ index: it }, `broken-${name}-${i}`).build().then(() => 'it was built', (error: Error) => `${error.message}`)
        expect(failed.replace(/\s+/g, ' '), what).toMatch(says)
      }
    })

    test('the report says why something is not CSS', async () => {
      // Bun packs a little better.
      const said = made(name).said.replace('raster, 0.9 KB -> 0.8 KB', 'raster, 0.9 KB -> 0.9 KB')
      const lines = said.replaceAll('src/pages/_parts/', '').split('\n').filter((line) => /(CSS|engine|raster|canvas), /.test(line)).map((line) => line.replace(/^.*?(\w+\.json)/, '$1').replace(/(\.html)[:\d]+/, '$1'))
      const tags = [...new Set(lines)].filter((line) => !/import|\.riv|^(photo|beside|album|poster)/.test(line)).sort()
      const other = 'orbit.json: compiled for raster, 0.7 KB -> 0.5 KB, still 0.6 KB; not CSS: '
      // Without tags, the import says it all.
      if (name === 'esbuild') return expect(tags).toEqual([
        'blur.json: compiled for raster, 0.9 KB -> 0.9 KB, still 1.5 KB; not CSS: you asked for raster',
        'line.json: compiled for canvas, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: you asked for canvas',
        'line.json: compiled for raster, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: the app needs a player',
        'line.json: compiled for raster, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: you asked for raster',
        'orbit.json: CSS, 0.7 KB -> 1.2 KB in the page, 5 elements, no player',
        'orbit.json: CSS, 0.7 KB -> 1.7 KB in the page, 5 elements, no player',
        'orbit.json: compiled for raster, 0.7 KB -> 0.5 KB, still 0.6 KB; not CSS: you asked for raster',
      ])
      expect(tags).toEqual([
        'blur.json: compiled for raster, 0.9 KB -> 0.9 KB, still 1.5 KB; not CSS: you asked for raster',
        'blur.json: engine, 0.9 KB, still 1.5 KB; not CSS: you asked for engine',
        'line.json: compiled for canvas, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: you asked for canvas',
        'line.json: compiled for raster, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: a line changes',
        ...(name === 'astro' ? ['line.json: compiled for raster, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: the app has a player anyway'] : []),
        'line.json: compiled for raster, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: the app needs a player',
        'line.json: compiled for raster, 0.4 KB -> 0.2 KB, still 0.2 KB; not CSS: you asked for raster',
        'line.json: engine, 0.4 KB, still 0.2 KB; not CSS: you asked for engine',
        'orbit.json: CSS, 0.7 KB -> 1.2 KB in the page, 5 elements, no player',
        'orbit.json: CSS, 0.7 KB -> 1.7 KB in the page, 5 elements, a script of 4.1 KB for all of them',
        'orbit.json: CSS, 0.7 KB -> 1.7 KB in the page, 5 elements, no player',
        `${other}a script mentions "named" (mixed.js:1)`,
        `${other}a script mentions "script" (mixed.js:1)`,
        `${other}it has an event handler`,
        'orbit.json: compiled for raster, 0.7 KB -> 0.5 KB, still 0.6 KB; not CSS: you asked for raster',
        'orbit.json: engine, 0.7 KB, still 0.6 KB; not CSS: you asked for engine',
      ])
    })
  })
}
