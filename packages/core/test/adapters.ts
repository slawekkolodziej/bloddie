/** Makes the same site with each adapter, as its users would. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { attributesText, cases, html } from './cases.ts'

export interface Adapter {
  name: string
  /** Whether its development server chooses CSS by itself, as the build does. */
  whole: boolean
  /** The path of a page. */
  path(page: string): string
  /** Tells where the finished site is, and what the build has said. */
  build(): Promise<{ folder: string; said: string }>
  dev(): Promise<{ url: string; close(): Promise<unknown> }>
}

const packages = new URL('../../', import.meta.url)
const from = (name: string) => createRequire(new URL(`${name}/package.json`, packages))
const load = async (name: string, module: string) => import(from(name).resolve(module))
/** Not every module says which of them it is. */
const own = (name: string, file = 'index') => import(new URL(`${name}/dist/${file}.js`, packages).href)

const example = (name: string) => JSON.parse(readFileSync(new URL(`vite/example/${name}.json`, packages), 'utf8'))
const hero = example('hero')
const blur = { ty: 29, ef: [{ v: { a: 0, k: 4 } }, { v: { a: 0, k: 1 } }, { v: { a: 0, k: 0 } }] }
const files = {
  orbit: example('orbit'),
  line: example('check'),
  // Takes a module of the engine.
  blur: { ...hero, layers: hero.layers.map((layer: object, i: number) => (i ? layer : { ...layer, ef: [blur] })) },
}

/** A fresh folder in the package of the adapter, where its imports are found. */
export function site(name: string, folder: string, inside = '') {
  const root = new URL(`${name}/test/.site/${folder}/`, packages)
  rmSync(root, { recursive: true, force: true })
  const write = (file: string, text: string) => {
    const at = new URL(file, root)
    mkdirSync(new URL('.', at), { recursive: true })
    writeFileSync(at, text)
  }
  for (const [file, data] of Object.entries(files)) write(`${inside}${file}.json`, JSON.stringify(data))
  for (const [page, { script }] of Object.entries(cases)) write(`${inside}${page}.js`, (script ?? '').replace('MARKUP', `@bloddie/${name}/markup`))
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

/** Without compiled files, which the other adapters do not make yet. */
function vite(): Adapter {
  const { root, write } = site('vite', 'vite')
  for (const [page, it] of Object.entries(cases)) write(`${page}.html`, html(it, it.script && `<script type="module" src="./${page}.js"></script>`))
  const start = async () => ({ ...(await load('vite', 'vite')), config: { root, base: './', configFile: false, plugins: [(await own('vite')).default({ render: 'engine' })] } })
  return {
    name: 'vite', whole: false, path: (page) => `${page}.html`,
    async build() {
      const { build, config } = await start()
      const input = Object.keys(cases).map((page) => `${root}${page}.html`)
      const [, said] = await listen(() => build({ ...config, build: { rollupOptions: { input } } }))
      return { folder: `${root}dist/`, said }
    },
    async dev() {
      const { createServer, config } = await start()
      const server = await createServer({ ...config, base: '/', logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: null, hmr: false, ws: false } })
      await server.listen()
      return { url: server.resolvedUrls.local[0], close: () => server.close() }
    },
  }
}

const entries = (root: string) => Object.fromEntries(Object.keys(cases).map((page) => [page, `${root}${page}.js`]))

/** `webpack-html`: with the pages as entries, which only webpack has. */
function pack(name: 'rspack' | 'webpack' | 'webpack-html'): Adapter {
  const { root, write } = site('rspack', name)
  const plain = name === 'webpack-html'
  for (const [page, it] of Object.entries(cases)) write(`${page}.html`, html(it, plain && it.script ? `<script type="module" src="./${page}.js"></script>` : ''))
  async function start(mode: string) {
    const found = await load('rspack', name === 'rspack' ? '@rspack/core' : 'webpack')
    const make = found.rspack ?? found.default
    const Html = name === 'rspack' ? found.HtmlRspackPlugin : (await load('rspack', 'html-webpack-plugin')).default
    const { BloddiePlugin } = await own('rspack')
    return make({
      mode, context: root, performance: { hints: false },
      entry: plain ? Object.fromEntries(Object.keys(cases).map((page) => [page, `${root}${page}.html`])) : entries(root),
      output: { path: `${root}dist`, filename: plain && mode === 'development' ? '[name].js' : '[name].[contenthash:8].js', ...(plain && { htmlFilename: '[name].html' }) },
      watchOptions: { ignored: /./ },
      plugins: [...(plain ? [] : Object.keys(cases)).map((page) => new Html({ template: `./${page}.html`, filename: `${page}.html`, chunks: [page] })), new BloddiePlugin()],
    })
  }
  return {
    name, whole: true, path: (page) => `${page}.html`,
    async build() {
      const compiler = await start('production')
      const [stats, said] = await listen(() => new Promise<any>((done, fail) => compiler.run((error: Error, stats: unknown) => (error ? fail(error) : done(stats)))))
      return { folder: `${root}dist/`, said: said + stats.toString({ all: false, errors: true, warnings: true }) }
    },
    async dev() {
      const { RspackDevServer } = await load('rspack', '@rspack/dev-server')
      const server = new RspackDevServer({ host: '127.0.0.1', port: 0, hot: false, liveReload: false, webSocketServer: false, client: false, static: false }, await start('development'))
      const ready = new Promise((done) => server.compiler.hooks.done.tap('test', done))
      await listen(() => Promise.all([server.start(), ready]))
      return { url: `http://127.0.0.1:${(server.server.address() as AddressInfo).port}/`, close: () => server.stop() }
    },
  }
}

function rsbuild(): Adapter {
  const { root, write } = site('rspack', 'rsbuild')
  for (const [page, it] of Object.entries(cases)) write(`${page}.html`, html(it))
  const start = async (): Promise<any> => {
    const { createRsbuild } = await load('rspack', '@rsbuild/core')
    const { BloddiePlugin } = await own('rspack')
    return createRsbuild({
      cwd: root,
      rsbuildConfig: {
        source: { entry: entries(root) },
        html: { template: ({ entryName }: { entryName: string }) => `./${entryName}.html` },
        server: { host: '127.0.0.1', port: 4300 + (process.pid % 90) }, dev: { hmr: false, liveReload: false, watchFiles: [] },
        tools: { rspack: { plugins: [new BloddiePlugin()], watchOptions: { ignored: /./ } } },
      },
    })
  }
  return {
    name: 'rsbuild', whole: true, path: (page) => `${page}.html`,
    async build() {
      const [, said] = await listen(async () => (await start()).build())
      return { folder: `${root}dist/`, said }
    },
    async dev() {
      const [{ urls, server }] = await listen(async () => (await start()).startDevServer())
      return { url: `${urls[0].replace(/\/$/, '')}/`, close: () => server.close() }
    },
  }
}

/** The same page, written as one does it in Astro. */
export function astroPage(page: string, items = cases[page]!.items, body = cases[page]!.body ?? '', script = cases[page]!.script) {
  const queries = items.map(({ attributes: { render, segment } }) => (render === 'css' ? '&render=css' : '') + (segment ? `&segment=${segment}` : ''))
  return `---
import Bloddie from '@bloddie/astro/Bloddie.astro'
${items.map(({ file }, i) => `import it${i} from './_parts/${file}.json?bloddie${queries[i]}'`).join('\n')}
---
<html><head><meta charset="utf-8"><title>test</title></head><body>
${items.map(({ attributes: { render, ...rest } }, i) => `<Bloddie src={it${i}}${attributesText(render === 'engine' ? { render, ...rest } : rest)} />`).join('\n')}
${body}${script ? `<script>import './_parts/${page}.js'</script>` : ''}</body></html>`
}

function astro(): Adapter {
  const { root, write } = site('astro', 'shared', 'src/pages/_parts/')
  for (const page of Object.keys(cases)) write(`src/pages/${page}.astro`, astroPage(page))
  const config = async () => ({ root, configFile: false as const, build: { format: 'file' }, integrations: [(await own('astro')).default()], devToolbar: { enabled: false } })
  return {
    name: 'astro', whole: false, path: (page) => page,
    async build() {
      const { build } = await load('astro', 'astro')
      const [, said] = await listen(async () => build(await config()))
      return { folder: `${root}dist/`, said }
    },
    async dev() {
      const { dev } = await load('astro', 'astro')
      const [server] = await listen(async () => dev({ ...(await config()), logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, vite: { server: { watch: { ignored: () => true }, hmr: false, ws: false } } }))
      return { url: `http://127.0.0.1:${(server as { address: AddressInfo }).address.port}/`, close: () => (server as any).stop() }
    },
  }
}

export const adapters: Record<string, () => Adapter> = { vite, rspack: () => pack('rspack'), webpack: () => pack('webpack'), 'webpack-html': () => pack('webpack-html'), rsbuild, astro }
