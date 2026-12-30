/** What only esbuild and Bun have. What they share with the other adapters is in packages/core/test. */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import bloddie from 'bloddie/esbuild'
import * as esbuild from 'esbuild'
import { bunPath, listen, site } from '../../core/test/adapters.ts'
import { kinds, watch } from '../../core/test/page.ts'
import { serve } from '../../core/test/serve.ts'
import { chirp, tape } from '../../player/test/chirp.ts'
import { bell } from '../../rive/test/make.ts'

/** Shows an import, with one that loads later. */
const shows = (query: string, id = 'here') => `import { markup } from 'bloddie/markup'
import line from './line.json?bloddie${query}'
document.body.insertAdjacentHTML('beforeend', '<div style="width:200px">' + markup(line, { id: '${id}', autoplay: true, loop: true }) + '</div>')`
const COMPILED = shows('&render=raster')
const ENGINE = shows('&render=engine')
const RIV = shows('').replace('line.json', 'door.riv')
/** Files that the plugin leaves alone. */
const WHOLE = `import 'bloddie/riv'\nimport door from './door.riv'\nconst it = document.createElement('bloddie-player')\nit.src = new URL(door, document.baseURI).href\nit.style.width = '200px'\ndocument.body.append(it)`

function make(name: string, files: Record<string, string>) {
  const { root, write } = site('esbuild', `${test.info().project.name}-${name}`, '', {})
  for (const [file, text] of Object.entries(files)) write(file, text)
  return { root, write, files: (folder = 'dist') => readdirSync(root + folder, { recursive: true, encoding: 'utf8' }).filter((file) => /\.\w+$/.test(file)).sort() }
}
type Options = esbuild.BuildOptions
const options = (root: string, more: Options = {}): Options => ({ absWorkingDir: root, entryPoints: ['main.js'], bundle: true, format: 'esm', outdir: 'dist', logLevel: 'silent', plugins: [bloddie()], ...more })
const build = (root: string, more?: Options) => listen(() => esbuild.build(options(root, more))).then(([result]) => result)

/** Runs `Bun.build` with these options, written as code, and gives what it says. */
function bun(root: string, how: string) {
  writeFileSync(`${root}build.mjs`, `import bloddie from 'bloddie/bun'\nconst built = await Bun.build({ outdir: './dist', plugins: [bloddie()], ${how} })\nfor (const it of built.outputs) if (/html$/.test(it.path)) console.log('HTML', await it.text())`)
  const { status, stdout, stderr } = spawnSync(bunPath(), ['build.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } })
  if (status) throw new Error(stdout + stderr)
  return stdout + stderr
}

async function plays(page: Page, folder: string, script: string | undefined, kind: string, type = 'type="module"', check?: () => Promise<void>) {
  if (script) writeFileSync(`${folder}/index.html`, `<!doctype html><meta charset="utf-8"><title>test</title><body><script ${type} src="${script}"></script></body>`)
  const host = await serve(folder)
  const { wrong } = watch(page)
  await page.goto(host.url)
  await expect.poll(async () => (await kinds(page)).map(([, kind]) => kind), { timeout: 15_000 }).toEqual([kind])
  try {
    await check?.()
    expect(wrong).toEqual([])
  } finally {
    host.close()
  }
}

for (const [kind, script] of [['compiled', COMPILED], ['engine', ENGINE], ['riv', RIV]] as const) {
  test(`${kind}: finds its files from other folders, from a script that is no module, and from another origin`, async ({ page }) => {
    test.setTimeout(90_000)
    const { root } = make(`places-${kind}`, { 'main.js': `import('./later.js')`, 'later.js': script, 'plain.js': script })
    await build(root, { outdir: 'folders/js/deep', chunkNames: 'chunks/of/[hash]', assetNames: 'files/[ext]/[name].[hash]', splitting: true })
    await plays(page, `${root}folders/js`, 'deep/main.js', kind)
    await build(root, { entryPoints: ['plain.js'], outdir: 'plain', format: 'iife' })
    await plays(page, `${root}plain`, 'plain.js', kind, 'defer')
    mkdirSync(`${root}page`)
    for (const named of [true, false]) {
      const cdn = await serve(`${root}cdn`, (_, response) => (response.setHeader('access-control-allow-origin', '*'), false))
      await build(root, { entryPoints: ['plain.js'], outdir: 'cdn', ...(named && { publicPath: cdn.url }) })
      await plays(page, `${root}page`, `${cdn.url}plain.js`, kind)
      cdn.close()
    }
  })

  test(`${kind}: in Bun, a script without a page finds its files, too`, async ({ page }) => {
    const { root } = make(`bun-${kind}`, { 'js/main.js': `import('./later.js')`, 'js/later.js': script.replace(/'\.\/(line|door)/, `'../$1`), 'other.js': '' })
    bun(root, `entrypoints: ['./js/main.js', './other.js'], splitting: true, minify: true, naming: { asset: 'files/[ext]/[name].[hash].[ext]', chunk: 'chunks/[hash].[ext]' }`)
    await plays(page, `${root}dist`, 'js/main.js', kind)
  })
}

test('.riv files that no build has seen play with bloddie/riv, in both', async ({ page }) => {
  const { root, write } = make('whole', { 'main.js': WHOLE })
  write('door.riv', bell(chirp(1)))
  await page.addInitScript(tape)
  await build(root, { loader: { '.riv': 'file' } })
  bun(root, `entrypoints: ['./main.js'], outdir: './bun'`)
  for (const folder of ['dist', 'bun']) {
    await plays(page, root + folder, 'main.js', 'engine', 'type="module"', async () => {
      const door = page.locator('bloddie-player')
      await door.evaluate((it: any) => it.player.set({ sound: true }))
      await door.click()
      await expect.poll(() => page.evaluate(() => window.given.all)).toBe(1)
    })
  }
})

test.describe('without a browser', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'needs none')

  test('a server names the files as the browser does, and gets no player', async () => {
    const { root, files } = make('server', { 'main.js': `import line from './line.json?bloddie&render=raster'\nimport { Bloddie } from 'bloddie/vue'\nexport { line, Bloddie }` })
    await build(root, { publicPath: '/files/' })
    await build(root, { publicPath: '/files/', platform: 'node', outdir: 'server' })
    bun(root, `entrypoints: ['./main.js'], publicPath: '/files/', outdir: './bun'`)
    bun(root, `entrypoints: ['./main.js'], publicPath: '/files/', outdir: './bun-server', target: 'bun'`)
    for (const [browser, server] of [['dist', 'server'], ['bun', 'bun-server']] as const) {
      expect(files(server)).toEqual(['main.js', expect.stringMatching(/^line-\w+\.bin$/)].sort())
      expect(files(browser)).toEqual(expect.arrayContaining(files(server)))
      expect(files(browser).filter((file) => file.endsWith('.wasm'))).toHaveLength(1)
      const { line } = await import(`${root}${server}/main.js`)
      expect(line.src).toBe(`/files/${files(server).find((file) => file.endsWith('.bin'))}`)
    }
  })

  test('while somebody works on it, each build chooses the player again', async () => {
    const { root, write, files } = make('watch', { 'main.js': COMPILED })
    const context = await esbuild.context(options(root, { outdir: 'dist', entryNames: '[name]', metafile: true }))
    const wasm = (result: esbuild.BuildResult) => Object.keys(result.metafile!.outputs).filter((file) => file.endsWith('.wasm')).map((file) => file.replace(/^.*\/|-.*/g, ''))
    const again = () => listen(() => context.rebuild()).then(([result]) => result)
    try {
      expect(wasm(await again())).toEqual(['lines'])
      write('main.js', `${COMPILED}\nimport './door.riv?bloddie'`)
      // The mixed page gets the base and two patches, plus both full builds as fallbacks.
      expect(wasm(await again()).sort()).toEqual(['acts', 'acts', 'base', 'lines', 'lines.patch'])
      write('main.js', `${COMPILED}\nimport './blur.json?bloddie&render=raster'`)
      expect(wasm(await again())).toEqual(['all'])
      write('main.js', `${COMPILED}\nimport './blur.json?bloddie&render=engine'`)
      await expect(again()).rejects.toThrow(/line\.json with "render=raster", but main\.js imports blur\.json/)
      write('main.js', COMPILED)
      expect(wasm(await again())).toEqual(['lines'])
      expect(files().length).toBeGreaterThan(3)
    } finally {
      await context.dispose()
    }
  })

  test('what other plugins make counts, and they end only once', async () => {
    const { root } = make('others', { 'main.js': `import './made.page'\n${COMPILED}`, 'made.page': '' })
    const ends: string[] = []
    const pages = (code: string): esbuild.Plugin => ({
      name: 'pages',
      setup(build) {
        build.onLoad({ filter: /\.page$/ }, () => ({ contents: code }))
        build.onEnd(({ errors }) => void ends.push(errors.length ? 'failed' : 'done'))
      },
    })
    await expect(build(root, { plugins: [pages(`import 'bloddie/element'`), bloddie()] })).rejects.toThrow(/but made\.page imports the player/)
    await build(root, { plugins: [bloddie(), pages('')] })
    expect(ends).toEqual(['failed', 'done'])
  })

  test('says what is wrong, where it is', async () => {
    const { root } = make('errors', { 'main.js': `import './gone.json?bloddie&render=raster'`, 'broken.js': `${COMPILED}\nconsole.log(`, 'both.js': `${COMPILED}\nimport 'bloddie/element'`, 'both.html': '<!doctype html><script type="module" src="./both.js"></script><bloddie-player src="./orbit.json"></bloddie-player>' })
    const errors = (entry: string) => build(root, { entryPoints: [entry] }).then(() => [], ({ cause }: { cause: esbuild.BuildFailure }) => cause.errors.map(({ text, location }) => [text.slice(0, 40), location?.file]))
    expect(await errors('main.js')).toEqual([['Could not resolve "./gone.json"', 'main.js']])
    expect(await errors('broken.js')).toEqual([[expect.stringContaining('end of file'), 'broken.js']])
    expect(await errors('both.js')).toEqual([['A page can only have one player. both.js', expect.any(String)]])
    for (const [entry, says] of [['main.js', /gone\.json/], ['broken.js', /end of file/], ['both.js', /both\.js imports the player/], ['both.html', /both\.js imports the player/]] as const) expect(() => bun(root, `entrypoints: ['./${entry}']`), entry).toThrow(says)
  })

  test('pages of Bun are finished, wherever they go', async () => {
    const tag = '<bloddie-player src="../line.json" render="raster" priority></bloddie-player><bloddie-player src="../photo.json" render="css" autoplay></bloddie-player>'
    const { root, files } = make('pages', { 'deep/page.html': `<!doctype html><html><head><title>test</title></head><body>${tag}</body></html>`, 'root.html': `<!doctype html>${tag.replaceAll('../', '/')}` })
    const entrypoints = `entrypoints: ['./deep/page.html', './root.html']`
    const pages = {
      relative: bun(root, `${entrypoints}, minify: true`), named: bun(root, `${entrypoints}, publicPath: '/x/', naming: { asset: 'files/[name].[hash].[ext]' }, outdir: './named'`), memory: bun(root, `${entrypoints}, outdir: undefined`),
    }
    for (const [name, said] of Object.entries(pages)) {
      // Anything before it, and browsers draw the page as those of the nineties.
      expect(said.match(/^HTML <!doctype html>/gim), name).toHaveLength(2)
      expect(said, name).not.toMatch(/bloddie\.invalid|bloddie:|data-bloddie-files|data-compiled/)
    }
    expect(readFileSync(`${root}dist/deep/page.html`, 'utf8')).toMatch(/src="\.\.\/line-\w+\.bin"/)
    expect(readFileSync(`${root}named/deep/page.html`, 'utf8')).toMatch(/src="\/x\/files\/line\.\w+\.bin"/)
    expect(files().filter((file) => file.endsWith('.bin'))).toHaveLength(1)
  })
})
