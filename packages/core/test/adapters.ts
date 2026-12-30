/** Makes the same site with each adapter, as its users would. */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { chirp } from '../../player/test/chirp.ts'
import { door, idle, slide, words } from '../../rive/test/make.ts'
import { ALBUM, attributesText, cases, html, type Case, type Item } from './cases.ts'

/** Whoever wants all files up to this in the scripts still gets those of the player as files. */
const INLINE = 60_000
const POLL = { usePolling: true, interval: 100 }

export interface Adapter {
  name: string
  /** The path of a page. */
  path(page: string): string
  /** Tells where the finished site is, and what the build has said. */
  build(): Promise<{ folder: string; said: string }>
  /** `hot`: as somebody has it who works on the site. It polls: a machine has only so many watchers. */
  dev(hot?: boolean): Promise<{ url: string; close(): Promise<unknown> }>
  /** A build that starts again after each edit. `next` is the end of the one that comes, or runs. */
  watch?(): Promise<{ folder: string; next(): Promise<void>; close(): Promise<unknown> }>
  /** Where its animations are. */
  files: string
}

const packages = new URL('../../', import.meta.url)
const from = (name: string) => createRequire(new URL(`${name}/package.json`, packages))
const load = async (name: string, module: string) => import(from(name).resolve(module))

const example = (name: string) => JSON.parse(readFileSync(new URL(`vite/example/${name}.json`, packages), 'utf8'))
const hero = example('hero')
const blur = { ty: 29, ef: [{ v: { a: 0, k: 4 } }, { v: { a: 0, k: 1 } }, { v: { a: 0, k: 0 } }] }
/** Four of one color each, more or less, one after the other for three quarters of a second. In the file they are the other way round, after one that nothing shows. */
const album = await Promise.all([...ALBUM, [0, 0, 0]].map(([r, g, b], i) => sharp({ create: { width: 700, height: 700, channels: 3, background: { r: r!, g: g!, b: b! }, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).blur(1 + i / 10).composite([{ input: { create: { width: 700, height: 700, channels: 4, background: { r: r!, g: g!, b: b!, alpha: 0.7 } } } }]).jpeg({ quality: 95 }).toBuffer()))
/** Soft like a photo, which costs much without loss, and with text. */
const soft = (size: number) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 300 300"><filter id="f"><feTurbulence baseFrequency=".02" numOctaves="${size / 75}" seed="3"/><feColorMatrix values="1 0 0 0 .2 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1"/></filter><rect width="300" height="300" filter="url(#f)"/><circle cx="150" cy="150" r="60" fill="#e2352b"/></svg>`))
export const photo = await soft(300).png().toBuffer()
/** Too large for the picture of a first frame. */
export const poster = await soft(1200).jpeg({ quality: 95 }).toBuffer()
const files = {
  album: {
    v: '5.9.0', fr: 60, ip: 0, op: 180, w: 700, h: 700,
    assets: album.map((data, i) => ({ id: `${i}`, w: 700, h: 700, u: '', e: 1, p: `data:image/jpeg;base64,${data.toString('base64')}` })).reverse(),
    layers: album.map((_, i) => ({ ty: 2, ind: i + 1, ip: i < 4 ? i * 45 : 0, op: i < 4 ? i * 45 + 45 : 180, st: 0, refId: `${i}`, ks: { o: { a: 0, k: i < 4 ? 100 : 0 } } })),
  },
  poster: {
    v: '5.9.0', fr: 60, ip: 0, op: 120, w: 1200, h: 1200, assets: [{ id: 'poster', w: 1200, h: 1200, u: '', e: 1, p: `data:image/jpeg;base64,${poster.toString('base64')}` }],
    layers: [{ ty: 2, ind: 1, ip: 0, op: 120, st: 0, refId: 'poster', ks: {} }],
  },
  photo: {
    v: '5.9.0', fr: 60, ip: 0, op: 120, w: 300, h: 300, assets: [{ id: 'photo', w: 300, h: 300, u: '', e: 1, p: `data:image/png;base64,${photo.toString('base64')}` }],
    layers: [{ ty: 2, ind: 1, ip: 0, op: 120, st: 0, refId: 'photo', ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, a: { a: 0, k: [150, 150] }, s: { a: 0, k: [100, 100] }, p: { a: 1, k: [{ t: 0, s: [150, 150], e: [150, 160], o: { x: [0.3], y: [0.3] }, i: { x: [0.7], y: [0.7] } }, { t: 120, s: [150, 160] }] } } }],
  },
  orbit: example('orbit'),
  line: example('check'),
  // A square with slots for its color and for the line around it.
  inked: {
    v: '5.9.0', fr: 60, ip: 0, op: 60, w: 200, h: 200, slots: { ink: { p: { a: 0, k: [0.8, 0.1, 0.1] } }, size: { p: { a: 0, k: 8 } } },
    layers: [{ ty: 4, ind: 1, ip: 0, op: 60, st: 0, ks: { r: { a: 1, k: [{ t: 0, s: [0], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 60, s: [3] }] } }, shapes: [{ ty: 'gr', it: [
      { ty: 'rc', p: { a: 0, k: [100, 100] }, s: { a: 0, k: [120, 120] }, r: { a: 0, k: 0 } }, { ty: 'st', c: { a: 0, k: [0, 0, 0] }, o: { a: 0, k: 100 }, w: { sid: 'size' }, lc: 1, lj: 1 }, { ty: 'fl', c: { sid: 'ink' }, o: { a: 0, k: 100 } }, { ty: 'tr' },
    ] }] }],
  },
  // Satin is not compiled.
  odd: { ...hero, layers: hero.layers.map((layer: object) => ({ ...layer, sy: [{ ty: 6, s: { a: 0, k: 9 }, d: { a: 0, k: 9 }, a: { a: 0, k: 9 }, o: { a: 0, k: 50 }, bm: { a: 0, k: 1 }, c: { a: 0, k: [1, 0, 0, 1] } }] })) },
  // Takes a module of the engine.
  blur: { ...hero, layers: hero.layers.map((layer: object, i: number) => (i ? layer : { ...layer, ef: [blur] })) },
}

/** The photo and a sound, each in a file of its own. */
const beside = {
  ...files.photo, assets: [{ ...files.photo.assets[0]!, u: 'img/', p: 'photo.png', e: 0 }, { id: 'chirp', u: 'img/', p: 'chirp.wav', e: 0 }],
  layers: [...files.photo.layers, { ty: 6, ind: 2, ip: 0, op: 120, st: 0, sr: 1, refId: 'chirp' }],
}

/** A fresh folder in the package of the adapter, where its imports are found. */
export function site(name: string, folder: string, inside = '', pages = cases) {
  const root = new URL(`${name}/test/.site/${folder}/`, packages)
  rmSync(root, { recursive: true, force: true })
  const write = (file: string, text: string | Buffer) => {
    const at = new URL(file, root)
    mkdirSync(new URL('.', at), { recursive: true })
    writeFileSync(at, text)
  }
  for (const [file, data] of Object.entries({ ...files, beside })) write(`${inside}${file}.json`, JSON.stringify(data))
  for (const [file, make] of Object.entries({ door, idle, slide, words })) write(`${inside}${file}.riv`, (make as () => Buffer)())
  write(`${inside}img/photo.png`, photo)
  write(`${inside}img/chirp.wav`, chirp(1))
  for (const [page, { script = '', modules }] of Object.entries(pages)) {
    for (const [file, text] of Object.entries({ ...modules, [page]: script })) write(`${inside}${file}.js`, text.replace('MARKUP', 'bloddie/markup'))
  }
  return { root: fileURLToPath(root), write }
}

/** Collects what is written while something runs. */
export async function listen<T>(run: () => Promise<T>): Promise<[T, string]> {
  let said = ''
  const kept = [process.stdout, process.stderr].map((stream) => [stream, stream.write] as const)
  for (const [stream] of kept) stream.write = ((text: string | Uint8Array, ...rest: unknown[]) => ((said += text), (rest.find((it) => typeof it === 'function') as () => void)?.(), true)) as typeof stream.write
  try {
    return [await run(), said]
  } catch (error) {
    throw new Error(`${(error as Error).message}\n${said}`, { cause: error })
  } finally {
    for (const [stream, write] of kept) stream.write = write
  }
}

type Pages = Record<string, Case>

function vite(pages: Pages = cases, folder = 'vite'): Adapter {
  const { root, write } = site('vite', folder, '', pages)
  for (const [page, it] of Object.entries(pages)) write(`${page}.html`, html(it, it.script && `<script type="module" src="./${page}.js"></script>`))
  const start = async () => ({ ...(await load('vite', 'vite')), config: { root, base: './', configFile: false, plugins: [(await import('bloddie/vite')).default()] } })
  return {
    name: 'vite', files: root, path: (page) => `${page}.html`,
    async build() {
      const { build, config } = await start()
      const input = Object.keys(pages).map((page) => `${root}${page}.html`)
      const [, said] = await listen(() => build({ ...config, build: { rollupOptions: { input }, assetsInlineLimit: INLINE } }))
      return { folder: `${root}dist/`, said }
    },
    async watch() {
      const { build, config } = await start()
      const watcher = await build({ ...config, logLevel: 'silent', build: { watch: { chokidar: POLL }, rollupOptions: { input: Object.keys(pages).map((page) => `${root}${page}.html`) }, assetsInlineLimit: INLINE } })
      return {
        folder: `${root}dist/`, close: () => watcher.close(),
        next: () => new Promise<void>((done, fail) => watcher.on('event', (event: { code: string; error?: Error }) => (event.code === 'END' ? done() : event.code === 'ERROR' && fail(event.error)))),
      }
    },
    async dev(hot) {
      const { createServer, config } = await start()
      const server = await createServer({ ...config, base: '/', logLevel: 'error', server: hot ? { host: '127.0.0.1', port: 5300 + (process.pid % 90), watch: POLL } : { host: '127.0.0.1', port: 0, watch: null, hmr: false, ws: false } })
      await server.listen()
      return { url: server.resolvedUrls.local[0], close: () => server.close() }
    },
  }
}

const entries = (root: string, pages: Pages) => Object.fromEntries(Object.keys(pages).map((page) => [page, `${root}${page}.js`]))

/** `webpack-html`: with the pages as entries, which only webpack has. */
function pack(name: 'rspack' | 'webpack' | 'webpack-html', pages: Pages = cases, folder: string = name): Adapter {
  const { root, write } = site('rspack', folder, '', pages)
  const plain = name === 'webpack-html'
  for (const [page, it] of Object.entries(pages)) write(`${page}.html`, html(it, plain && it.script ? `<script type="module" src="./${page}.js"></script>` : ''))
  async function start(mode: string, hot?: boolean) {
    const found = await load('rspack', name === 'rspack' ? '@rspack/core' : 'webpack')
    const make = found.rspack ?? found.default
    const Html = name === 'rspack' ? found.HtmlRspackPlugin : (await load('rspack', 'html-webpack-plugin')).default
    const { BloddiePlugin } = await import('bloddie/rspack')
    return make({
      mode, context: root, performance: { hints: false },
      entry: plain ? Object.fromEntries(Object.keys(pages).map((page) => [page, `${root}${page}.html`])) : entries(root, pages),
      output: { path: `${root}dist`, filename: mode === 'development' ? '[name].js' : '[name].[contenthash:8].js', ...(plain && { htmlFilename: '[name].html' }) },
      watchOptions: hot ? { poll: 100 } : { ignored: /./ },
      module: { rules: [{ dependency: 'url', type: 'asset', parser: { dataUrlCondition: { maxSize: INLINE } } }] },
      plugins: [...(plain ? [] : Object.keys(pages)).map((page) => new Html({ template: `./${page}.html`, filename: `${page}.html`, chunks: [page] })), new BloddiePlugin()],
    })
  }
  return {
    name, files: root, path: (page) => `${page}.html`,
    async build() {
      const compiler = await start('production')
      const [stats, said] = await listen(() => new Promise<any>((done, fail) => compiler.run((error: Error, stats: unknown) => (error ? fail(error) : done(stats)))))
      const all = said + stats.toString({ all: false, errors: true, warnings: true })
      if (stats.hasErrors()) throw new Error(all)
      return { folder: `${root}dist/`, said: all }
    },
    async watch() {
      const compiler = await start('production', true)
      let told: (error?: Error) => void = () => {}
      const watching = compiler.watch({ poll: 100 }, (error: Error, stats: any) => told(error ?? (stats.hasErrors() ? new Error(stats.toString({ all: false, errors: true })) : undefined)))
      return { folder: `${root}dist/`, close: () => new Promise((done) => watching.close(done)), next: () => new Promise<void>((done, fail) => (told = (error) => (error ? fail(error) : done()))) }
    },
    async dev(hot) {
      const { RspackDevServer } = await load('rspack', '@rspack/dev-server')
      const compiler = await start('development', hot)
      // Then it serves webpack as well, whose own server would bring 1600 lines of lockfile.
      compiler.rspack ??= compiler.webpack
      const server = new RspackDevServer({ host: '127.0.0.1', port: 0, static: false, ...(!hot && { hot: false, liveReload: false, webSocketServer: false, client: false }) }, compiler)
      const ready = new Promise((done) => server.compiler.hooks.done.tap('test', done))
      await listen(() => Promise.all([server.start(), ready]))
      return { url: `http://127.0.0.1:${(server.server.address() as AddressInfo).port}/`, close: () => server.stop() }
    },
  }
}

function rsbuild(pages: Pages = cases, folder = 'rsbuild'): Adapter {
  const { root, write } = site('rspack', folder, '', pages)
  for (const [page, it] of Object.entries(pages)) write(`${page}.html`, html(it))
  const start = async (mode: 'production' | 'development', hot?: boolean): Promise<any> => {
    const { createRsbuild } = await load('rspack', '@rsbuild/core')
    const { BloddiePlugin } = await import('bloddie/rspack')
    return createRsbuild({
      cwd: root,
      rsbuildConfig: {
        // Else it follows NODE_ENV, which a build before may have set.
        mode,
        source: { entry: entries(root, pages) },
        html: { template: ({ entryName }: { entryName: string }) => `./${entryName}.html` },
        output: { dataUriLimit: INLINE }, server: { host: '127.0.0.1', port: 4300 + (process.pid % 90) }, dev: { hmr: !!hot, liveReload: !!hot, watchFiles: [] },
        tools: { rspack: { plugins: [new BloddiePlugin()], watchOptions: hot ? { poll: 100 } : { ignored: /./ } } },
      },
    })
  }
  return {
    name: 'rsbuild', files: root, path: (page) => `${page}.html`,
    async build() {
      const [, said] = await listen(async () => (await start('production')).build())
      return { folder: `${root}dist/`, said }
    },
    async dev(hot) {
      const [{ urls, server }] = await listen(async () => {
        const it = await start('development', hot)
        // Its server is up before that, and the report would end up in what the next tool says.
        const built = new Promise<void>((done) => it.onAfterDevCompile(() => done()))
        const started = await it.startDevServer()
        await built
        return started
      })
      return { url: `${urls[0].replace(/\/$/, '')}/`, close: () => server.close() }
    },
  }
}

/** The same page, written as one does it in Astro, where an import that nothing can play ends the build. */
export function astroPage(page: string, { items: all, body = '', script }: Case) {
  const items = all.filter(({ becomes }) => becomes !== 'nothing')
  const queries = items.map(({ attributes: { render, segment } }) => (render === 'css' ? '&render=css' : '') + (segment ? `&segment=${segment}` : ''))
  return `---
import Bloddie from 'bloddie/astro/Bloddie.astro'
${items.map(({ file }, i) => `import it${i} from './_parts/${/\./.test(file) ? file : `${file}.json`}?bloddie${queries[i]}'`).join('\n')}
---
<html><head><meta charset="utf-8"><title>test</title></head><body>
${items.map(({ attributes: { render, ...rest } }, i) => `<Bloddie src={it${i}}${attributesText(render && render !== 'css' ? { render, ...rest } : rest)} />`).join('\n')}
${body}${script ? `<script>import './_parts/${page}.js'</script>` : ''}</body></html>`
}

function astro(pages: Pages = cases, folder = 'shared'): Adapter {
  const { root, write } = site('astro', folder, 'src/pages/_parts/', pages)
  for (const [page, it] of Object.entries(pages)) write(`src/pages/${page}.astro`, astroPage(page, it))
  const config = async () => ({ root, configFile: false as const, build: { format: 'file' }, integrations: [(await import('bloddie/astro')).default()], vite: { build: { assetsInlineLimit: INLINE } }, devToolbar: { enabled: false } })
  return {
    name: 'astro', files: `${root}src/pages/_parts/`, path: (page) => page,
    async build() {
      const { build } = await load('astro', 'astro')
      // Astro keeps its own files in the working directory if the site is not below it, and there builds delete those of each other.
      const before = process.cwd()
      process.chdir(root)
      try {
        const [, said] = await listen(async () => build(await config()))
        return { folder: `${root}dist/`, said }
      } finally {
        process.chdir(before)
      }
    },
    async dev(hot) {
      const { dev } = await load('astro', 'astro')
      // It has settings of its own for its watcher.
      if (hot) process.env.CHOKIDAR_USEPOLLING = '1'
      const [server] = await listen(async () => dev({ ...(await config()), logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, vite: { server: hot ? {} : { watch: { ignored: () => true }, hmr: false, ws: false } } }))
      return { url: `http://127.0.0.1:${(server as { address: AddressInfo }).address.port}/`, close: () => (server as any).stop() }
    },
  }
}

/** What an import says about a tag that a script writes, where no page is known. */
const asks = ({ becomes, attributes: { render, segment, direction, still, sound, 'state-machine': machine } }: Item) => `?bloddie${{ css: '&render=css', compiled: '&render=raster', engine: render === 'engine' ? '&render=engine' : '', riv: '', nothing: '' }[becomes]}${sound === '' ? '&sound' : ''}${machine !== undefined ? `&state-machine=${encodeURIComponent(machine)}` : ''}${segment ? `&segment=${segment}` : ''}${direction ? `&direction=${direction}` : ''}${still ? `&still=${still}` : ''}`

/** esbuild knows no HTML, so here a build for a server writes the pages, and one for browsers has their scripts. */
function esbuild(all: Pages = cases, folder = 'esbuild'): Adapter {
  // An import that nothing can play ends the build.
  const pages = Object.fromEntries(Object.entries(all).map(([page, it]) => [page, { ...it, items: it.items.filter(({ becomes }) => becomes !== 'nothing') }]))
  const { root, write } = site('esbuild', folder, '', pages)
  const queries = (items: Item[]) => items.map((item) => `./${/\./.test(item.file) ? item.file : `${item.file}.json`}${asks(item.attributes.render === 'canvas' ? { ...item, becomes: 'engine' } : item)}${item.attributes.render === 'canvas' ? '&render=canvas' : ''}`)
  for (const [page, it] of Object.entries(pages)) {
    write(`browser/${page}.js`, `${queries(it.items).map((path, i) => `import it${i} from '.${path}'`).join('\n')}\nwindow.shown = [${it.items.map((_, i) => `it${i}`)}]${it.script ? `\nimport '../${page}.js'` : ''}`)
    const tags = it.items.map(({ attributes: { render: _, ...rest } }, i) => `markup(it${i}, ${JSON.stringify(rest)})`)
    // As the README says: without a script nothing else gives the first picture its size.
    const style = '<style>bloddie-player,bloddie-player>img{display:block;width:100%;height:auto}</style>'
    write(`server/${page}.js`, `import { markup } from 'bloddie/markup'\n${queries(it.items).map((path, i) => `import it${i} from '.${path}'`).join('\n')}
export default ${JSON.stringify(html({ ...it, items: [] }, `${style}<script type="module" src="./${page}.js"></script>`))}.replace('<body>', () => '<body>' + ${['""', ...tags].join(' + ')})`)
  }
  const names = Object.keys(pages)
  const both = { absWorkingDir: root, bundle: true, format: 'esm', publicPath: '/', write: true, define: { 'process.env.NODE_ENV': '"production"', __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' } }
  async function start(out: 'dist' | 'dev', logLevel: 'info' | 'error', hot = false) {
    const { default: bloddie } = await import('bloddie/esbuild')
    const found = await load('esbuild', 'esbuild')
    let times = 0
    const html = {
      name: 'html',
      setup: (build: any) =>
        build.onEnd(async ({ errors }: { errors: unknown[] }) => {
          if (errors.length) return
          await found.build({ ...both, entryPoints: names.map((page) => `server/${page}.js`), outdir: `made/${out}`, platform: 'node', plugins: [bloddie()], logLevel })
          times++
          for (const page of names) write(`${out}/${page}.html`, (await import(`${root}made/${out}/${page}.js?${times}`)).default)
        }),
    }
    return { found, options: { ...both, outdir: out, entryPoints: names.map((page) => `browser/${page}.js`), entryNames: '[name]', splitting: true, plugins: [bloddie(), html], ...(hot && { banner: { js: `new EventSource('/esbuild').addEventListener('change', () => location.reload())` } }) } }
  }
  return {
    name: 'esbuild', files: root, path: (page) => `${page}.html`,
    async build() {
      const { found, options } = await start('dist', 'info')
      const [, said] = await listen(() => found.build(options))
      return { folder: `${root}dist/`, said }
    },
    async dev(hot) {
      // Its server builds again whenever somebody asks for a page. So it has a folder of its own, as tests read the finished site then, and says nothing, as the next tool may be building, whose report would have this one in it.
      const { found, options } = await start('dev', 'error', hot)
      const context = await found.context({ ...options, logLevel: 'error' })
      const [{ port }] = await listen(async () => {
        // It tells of the first time, too.
        await context.rebuild()
        if (hot) await context.watch()
        return context.serve({ host: '127.0.0.1', servedir: `${root}dev` })
      })
      return { url: `http://127.0.0.1:${port}/`, close: () => context.dispose() }
    },
  }
}

/** It is a program of its own, not a package for Node. BUN=/…/bun takes another one. */
export const bunPath = () => process.env.BUN ?? from('esbuild').resolve('bun/package.json').replace('package.json', 'bin/bun.exe')

function bun(pages: Pages = cases, folder = 'bun'): Adapter {
  const { root, write } = site('esbuild', folder, '', pages)
  const names = Object.keys(pages)
  for (const [page, it] of Object.entries(pages)) write(`${page}.html`, html(it, it.script && `<script type="module" src="./${page}.js"></script>`))
  write('build.mjs', `import bloddie from 'bloddie/bun'
await Bun.build({ entrypoints: ${JSON.stringify(names.map((page) => `./${page}.html`))}, outdir: './dist', splitting: true, plugins: [bloddie()] }).catch((error) => { console.error((error.errors ?? [error]).map(String).join('\\n')); process.exit(1) })`)
  write('bunfig.toml', '[serve.static]\nplugins = ["bloddie/bun"]\n')
  write('serve.mjs', `${names.map((page, i) => `import page${i} from './${page}.html'`).join('\n')}
console.log(Bun.serve({ hostname: '127.0.0.1', port: 0, development: { hmr: process.argv[2] === 'hot' }, routes: { ${names.map((page, i) => `'/${page}.html': page${i}`)} } }).url.href)`)
  // Another tool in this process may have left its own mode.
  const run = (mode: string, ...args: string[]) => spawn(bunPath(), args, { cwd: root, env: { ...process.env, NO_COLOR: '1', NODE_ENV: mode } })
  const hear = (it: ChildProcess, heard: (said: string) => void) => {
    let said = ''
    for (const stream of [it.stdout!, it.stderr!]) stream.on('data', (part) => heard((said += part)))
  }
  return {
    name: 'bun', files: root, path: (page) => `${page}.html`,
    build: () =>
      new Promise((done, fail) => {
        const it = run('production', 'build.mjs')
        let all = ''
        hear(it, (said) => (all = said))
        it.on('close', (code) => (code ? fail(new Error(all)) : done({ folder: `${root}dist/`, said: all })))
      }),
    dev: (hot) =>
      new Promise((done, fail) => {
        const it = run('development', 'serve.mjs', hot ? 'hot' : '')
        hear(it, (said) => {
          const url = /http:\S+/.exec(said)?.[0]
          if (url) done({ url, close: async () => it.kill() })
        })
        it.on('exit', () => fail(new Error('Its server has ended')))
      }),
  }
}

const packed = (name: Parameters<typeof pack>[0]) => (pages?: Pages, folder?: string) => pack(name, pages, folder)
/** `pages` go into `folder`, below `test/.site/` of the adapter. */
export const adapters: Record<string, (pages?: Pages, folder?: string) => Adapter> = { vite, rspack: packed('rspack'), webpack: packed('webpack'), 'webpack-html': packed('webpack-html'), rsbuild, esbuild, bun, astro }
