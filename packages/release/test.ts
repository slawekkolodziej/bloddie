/**
 * Installs the packed file into empty projects outside of the repository, with npm and pnpm, builds a page in each as its users would, with the command of the bundler,
 * and looks at it in a browser. The examples of the README and those in examples/ are among them. Before that, publint and attw look at the package. Reads from the npm registry, and
 * for the examples an animation from jsDelivr. Sends nothing.
 *
 * ONLY=vite,optimize    only those
 * MANAGERS=npm          only that one
 * WITH=vite@6.0.0       other versions than those below, for the ranges in `peerDependencies`; with ONLY
 * NODE_BIN=/…/bin       another Node for all that runs in the projects
 * KEEP=1                leaves the projects where they are
 */
import { chromium, type Browser } from '@playwright/test'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { folder } from '../core/adapter.ts'
import { serve } from '../core/test/serve.ts'
import { door } from '../rive/test/make.ts'

const root = folder(import.meta.url)
const windows = process.platform === 'win32'
const { NODE_BIN, KEEP } = process.env
const list = (name: string) => process.env[name]?.split(',')
/** Only what programs need: nothing of this workspace, no secrets for the scripts of others, and nothing that tells Astro that an agent runs it, as its server then goes to the background. */
const NEEDED = /^(path|pathext|home|userprofile|appdata|localappdata|programdata|systemroot|systemdrive|windir|comspec|te?mp|tmpdir|lang|https?_proxy|no_proxy|node_extra_ca_certs)$/i
const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => NEEDED.test(name)))
// A machine has only so many watchers for files.
Object.assign(env, { CI: '1', NO_COLOR: '1', ASTRO_TELEMETRY_DISABLED: '1', WRANGLER_SEND_METRICS: 'false', CHOKIDAR_USEPOLLING: '1', WATCHPACK_POLLING: '500' })
if (NODE_BIN) for (const name of Object.keys(env)) if (/^path$/i.test(name)) env[name] = NODE_BIN + delimiter + env[name]

const VITE = 'vite@8.4.5'
const TAGS = `<bloddie-player id="hero" src="./hero.json" render="raster" autoplay loop></bloddie-player>
<bloddie-player id="orbit" src="./orbit.json" autoplay loop></bloddie-player>`
const page = (inside: string) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Test</title><style>bloddie-player { width: 200px }</style></head><body>\n${inside}\n</body></html>\n`
/** Something that a script puts there, as every bundler can. */
const MAIN = `import { markup } from 'bloddie/markup'
import orbit from './orbit.json?bloddie&render=css'
const div = document.createElement('div')
div.innerHTML = markup(orbit, { id: 'script', autoplay: true, loop: true })
document.body.append(div)
`
const TAGGED = { hero: 'compiled', orbit: 'css', script: 'css' }
const IMPORT = `import hero from './hero.json?bloddie'`
const REACT = ['react@19', 'react-dom@19']
const JSX = `import { createRoot } from 'react-dom/client'\nimport { Bloddie } from 'bloddie/react'\n${IMPORT}\ncreateRoot(document.getElementById('app')).render(<Bloddie id="hero" src={hero} autoplay loop />)\n`
const ESBUILD = 'esbuild@0.28.2'
const esbuild = (entry: string) => ({
  'options.mjs': `import bloddie from 'bloddie/esbuild'\nexport default { entryPoints: ['${entry}', 'index.html'], bundle: true, format: 'esm', splitting: true, outdir: 'dist', jsx: 'automatic', loader: { '.html': 'copy' }, logLevel: 'info', plugins: [bloddie()] }\n`,
  'build.mjs': `import * as esbuild from 'esbuild'\nimport options from './options.mjs'\nawait esbuild.build({ ...options, minify: true })\n`,
  'serve.mjs': `import * as esbuild from 'esbuild'\nimport options from './options.mjs'\nconst context = await esbuild.context(options)\nawait context.serve({ host: '127.0.0.1', port: 0 })\n`,
})
const BUN = 'bun@1.5.0'
const bun = {
  'build.mjs': `import bloddie from 'bloddie/bun'\nawait Bun.build({ entrypoints: ['./index.html'], outdir: './dist', minify: true, splitting: true, plugins: [bloddie()] })\n`,
  'bunfig.toml': '[serve.static]\nplugins = ["bloddie/bun"]\n',
  'serve.mjs': `import page from './index.html'\nconst server = Bun.serve({ hostname: '127.0.0.1', port: 0, development: process.env.NODE_ENV !== 'production', routes: { '/': page } })\nconsole.log(server.url.href)\n`,
}
const component = (packages: string[], name: string, files: Record<string, string>, plugin = `import ${name} from '${packages[0]!.replace(/(.)@.*/, '$1')}'`, call = `${name}()`): Project => ({
  packages: [VITE, ...packages], build: ['vite', 'build'], dev: ['vite', '--port', '0', '--host', '127.0.0.1'], out: 'dist', shows: { hero: 'compiled' }, develops: { hero: 'engine' },
  files: { 'index.html': page('<div id="app"></div><script type="module" src="./main.js"></script>'), 'vite.config.js': `import bloddie from 'bloddie/vite'\n${plugin}\nexport default { plugins: [bloddie(), ${call}] }\n`, ...files },
})

/** The example that has `what` in it, of the README of the repository or of a package. */
const example = (what: string, of = '../..') => {
  const found = [...readFileSync(join(root, of, 'README.md'), 'utf8').matchAll(/```\w+\n([^]*?)```/g)].find(([, code]) => code!.includes(what))
  if (!found) throw new Error(`The README in ${of} has no example with ${what}`)
  return found[1]!
}
const HERO = readFileSync(join(root, '../vite/example/hero.json'), 'utf8')
/** They ask for `/hello.json`. */
const HELLO = { 'public/hello.json': HERO }

interface Project {
  packages: string[]
  files: Record<string, string>
  build: string[]
  dev?: string[]
  /** What serves the build, if it is a server itself. */
  start?: string[]
  out: string
  shows: Record<string, string>
  /** The same in development, if that is something else. */
  develops?: Record<string, string>
}

const DOOR = '<bloddie-player id="door" src="./door.riv" autoplay></bloddie-player>'
const projects: Record<string, Project> = {
  // Vite 6 and 7 lose the worker of packages that they bundle for development, so there it needs what the README says.
  player: {
    packages: [VITE], build: ['vite', 'build'], dev: ['vite', '--port', '0', '--host', '127.0.0.1'], out: 'dist', shows: { hero: 'engine' },
    files: { ...(/vite@[67]/.test(process.env.WITH ?? '') && { 'vite.config.js': `export default { optimizeDeps: { exclude: ['bloddie'] } }\n` }), 'index.html': page(`<bloddie-player id="hero" src="/files/hero.json" autoplay loop width="300" height="300"></bloddie-player><script type="module" src="./main.js"></script>`), 'main.js': `import 'bloddie/element'\n` },
  },
  vite: {
    packages: [VITE], build: ['vite', 'build'], dev: ['vite', '--port', '0', '--host', '127.0.0.1'], out: 'dist', shows: TAGGED,
    files: { 'index.html': page(`${TAGS}\n<script type="module" src="./main.js"></script>`), 'main.js': MAIN, 'vite.config.js': `import bloddie from 'bloddie/vite'\nexport default { plugins: [bloddie()] }\n` },
  },
  readme: {
    packages: [VITE], build: ['vite', 'build'], dev: ['vite', '--port', '0', '--host', '127.0.0.1'], out: 'dist', shows: { '': 'css' },
    files: { 'index.html': page(example('<!-- index.html -->')), 'vite.config.js': example('// vite.config.js') },
  },
  // One that the build has compiled, next to a Lottie file, and one that is played as it is.
  riv: {
    packages: [VITE], build: ['vite', 'build'], dev: ['vite', '--port', '0', '--host', '127.0.0.1'], out: 'dist', shows: { hero: 'compiled', door: 'riv', whole: 'riv' },
    files: {
      'index.html': page(`${TAGS.split('\n')[0]}\n${DOOR}\n<bloddie-player id="whole" src="/files/door.riv" autoplay width="200" height="200"></bloddie-player>\n<script type="module" src="./main.js"></script>`),
      'main.js': `import 'bloddie/riv'\n`,
      'vite.config.js': `import bloddie from 'bloddie/vite'\nexport default { plugins: [bloddie()] }\n`,
    },
  },
  'readme of the plugin for vite': {
    ...component(['@vitejs/plugin-react@6', 'react@19', 'react-dom@19'], 'react', {
      'main.js': `import './main.jsx'\n`,
      'main.jsx': `import { createRoot } from 'react-dom/client'\nimport { Hero } from './Hero.jsx'\ncreateRoot(document.getElementById('app')).render(<Hero />)\n`,
      'Hero.jsx': example('// Hero.jsx', '../vite'), 'vite.config.js': example('@vitejs/plugin-react', '../vite'),
    }),
    shows: { '': 'compiled' }, develops: { '': 'engine' },
  },
  'readme of the plugin for rspack': {
    packages: ['@rspack/core@2.3.7', '@rspack/cli@2.3.7'], build: ['rspack', 'build'], out: 'dist', shows: { '': 'css' },
    files: { 'index.html': page(example('<bloddie-player', '../rspack')), 'src/index.js': '', 'rspack.config.mjs': example('// rspack.config.js', '../rspack') },
  },
  'readme of the plugin for rsbuild': {
    packages: ['@rsbuild/core@2.3.10'], build: ['rsbuild', 'build'], out: 'dist', shows: { '': 'css' },
    files: { 'index.html': page(example('<bloddie-player', '../rspack')), 'src/index.js': '', 'rsbuild.config.mjs': example('// rsbuild.config.js', '../rspack') },
  },
  'readme of astro': {
    packages: ['astro@7.5.3'], build: ['astro', 'build'], out: 'dist', shows: { '': 'css' },
    files: { 'astro.config.mjs': example('// astro.config.mjs', '../astro'), 'src/pages/index.astro': example('<Bloddie src={hero}', '../astro'), 'src/pages/hero.json': HERO },
  },
  'readme of the player': {
    packages: [VITE], build: ['vite', 'build'], out: 'dist', shows: { hero: 'engine' },
    files: { ...HELLO, 'index.html': page(example("getElementById('hero')", '../player').replace('src="hello', 'src="/hello')) },
  },
  'readme for react': { ...component(['@vitejs/plugin-react@6', 'react@19', 'react-dom@19'], 'react', {
    ...HELLO, 'vite.config.js': `import react from '@vitejs/plugin-react'\nexport default { plugins: [react()] }\n`, 'main.js': `import './main.jsx'\n`, 'Hero.jsx': example("from 'bloddie/react'", '../player'),
    'main.jsx': `import { createRoot } from 'react-dom/client'\nimport { Hero } from './Hero.jsx'\ncreateRoot(document.getElementById('app')).render(<Hero />)\n`,
  }), shows: { '': 'engine' }, develops: undefined },
  'readme for vue': { ...component(['@vitejs/plugin-vue@6', 'vue@3'], 'vue', {
    ...HELLO, 'vite.config.js': `import vue from '@vitejs/plugin-vue'\nexport default { plugins: [vue()] }\n`, 'main.js': `import { createApp } from 'vue'\nimport App from './App.vue'\ncreateApp(App).mount('#app')\n`, 'App.vue': example("from 'bloddie/vue'", '../player'),
  }), shows: { '': 'engine' }, develops: undefined },
  'readme for svelte': { ...component(['@sveltejs/vite-plugin-svelte@7', 'svelte@5'], 'svelte', {
    ...HELLO, 'main.js': `import { mount } from 'svelte'\nimport App from './App.svelte'\nmount(App, { target: document.getElementById('app') })\n`, 'App.svelte': example("from 'bloddie/svelte'", '../player'),
    'vite.config.js': `import { svelte } from '@sveltejs/vite-plugin-svelte'\nexport default { plugins: [svelte()] }\n`,
  }), shows: { '': 'engine' }, develops: undefined },
  rsbuild: {
    packages: ['@rsbuild/core@2.3.10'], build: ['rsbuild', 'build'], dev: ['rsbuild', 'dev', '--host', '127.0.0.1'], out: 'dist', shows: TAGGED,
    files: { 'index.html': page(TAGS), 'main.js': MAIN, 'rsbuild.config.mjs': `import { BloddiePlugin } from 'bloddie/rspack'\nexport default { html: { template: './index.html' }, source: { entry: { index: './main.js' } }, tools: { rspack: { plugins: [new BloddiePlugin()] } } }\n` },
  },
  rspack: {
    packages: ['@rspack/core@2.3.7', '@rspack/cli@2.3.7'], build: ['rspack', 'build'], out: 'dist', shows: TAGGED,
    files: { 'index.html': page(TAGS), 'main.js': MAIN, 'rspack.config.mjs': `import { rspack } from '@rspack/core'\nimport { BloddiePlugin } from 'bloddie/rspack'\nexport default { mode: 'production', entry: './main.js', plugins: [new rspack.HtmlRspackPlugin({ template: './index.html' }), new BloddiePlugin()] }\n` },
  },
  // Its configuration is CommonJS, as most are.
  webpack: {
    packages: ['webpack@5.114.2', 'webpack-cli@6.0.1', 'html-webpack-plugin@5.6.8'], build: ['webpack'], out: 'dist', shows: TAGGED,
    files: { 'index.html': page(TAGS), 'main.js': MAIN, 'webpack.config.cjs': `const Html = require('html-webpack-plugin')\nconst { BloddiePlugin } = require('bloddie/rspack')\nmodule.exports = { mode: 'production', entry: './main.js', plugins: [new Html({ template: './index.html' }), new BloddiePlugin()] }\n` },
  },
  // It has no HTML of its own, so the page is only copied, and has what its script puts there.
  'readme of esbuild': {
    packages: [ESBUILD], build: ['node', 'build.mjs'], out: '.', shows: { '': 'compiled' },
    files: { 'index.html': page('<div id="hero"></div><script type="module" src="./dist/main.js"></script>'), 'main.js': example('// main.js', '../esbuild'), 'build.mjs': example('// build.mjs', '../esbuild') },
  },
  'readme of bun': {
    packages: [BUN], build: ['bun', 'build.mjs'], dev: ['bun', 'serve.mjs'], out: 'dist', shows: { '': 'css' }, develops: { '': 'engine' },
    files: Object.fromEntries([['index.html', page(example('<!-- index.html', '../esbuild/bun'))], ...['build.mjs', 'serve.mjs', 'bloddie.js', 'bunfig.toml'].map((file) => [file, example(file === 'bunfig.toml' ? `# ${file}` : `// ${file}`, '../esbuild/bun').replace('"bloddie/bun"', '"./bloddie.js"')])]),
  },
  esbuild: {
    packages: [ESBUILD], build: ['node', 'build.mjs'], dev: ['node', 'serve.mjs'], out: 'dist', shows: { script: 'css', hero: 'compiled', door: 'riv' },
    files: { 'index.html': page('<script type="module" src="./main.js"></script>'), 'main.js': `${MAIN}${IMPORT}\nimport door from './door.riv?bloddie'\ndocument.body.insertAdjacentHTML('beforeend', markup(hero, { id: 'hero', autoplay: true, loop: true }) + markup(door, { id: 'door', autoplay: true }))\n`, ...esbuild('main.js') },
  },
  'esbuild-react': {
    packages: [ESBUILD, ...REACT], build: ['node', 'build.mjs'], dev: ['node', 'serve.mjs'], out: 'dist', shows: { hero: 'compiled' },
    files: { 'index.html': page('<div id="app"></div><script type="module" src="./main.js"></script>'), 'main.jsx': JSX, ...esbuild('main.jsx') },
  },
  bun: {
    packages: [BUN], build: ['bun', 'build.mjs'], dev: ['bun', 'serve.mjs'], out: 'dist', shows: { ...TAGGED, door: 'riv' }, develops: { hero: 'engine', orbit: 'engine', script: 'css', door: 'riv' },
    files: { 'index.html': page(`${TAGS}\n${DOOR}\n<script type="module" src="./main.js"></script>`), 'main.js': MAIN, ...bun },
  },
  'bun-react': {
    packages: [BUN, ...REACT], build: ['bun', 'build.mjs'], dev: ['bun', 'serve.mjs'], out: 'dist', shows: { hero: 'compiled' }, develops: { hero: 'engine' },
    files: { 'index.html': page('<div id="app"></div><script type="module" src="./main.jsx"></script>'), 'main.jsx': JSX, ...bun },
  },
  // A server with its pages in it, built ahead of time.
  'bun-server': {
    packages: [BUN], build: ['bun', 'build.mjs'], out: 'dist', shows: { ...TAGGED, door: 'riv' }, start: ['bun', 'server.js'],
    files: { 'index.html': page(`${TAGS}\n${DOOR}\n<script type="module" src="./main.js"></script>`), 'main.js': MAIN, 'server.js': bun['serve.mjs'], 'build.mjs': bun['build.mjs'].replace('./index.html', './server.js').replace('plugins', `target: 'bun', plugins`) },
  },
  astro: {
    packages: ['astro@7.5.3'], build: ['astro', 'build'], dev: ['astro', 'dev', '--host', '127.0.0.1'], out: 'dist', shows: { hero: 'compiled', orbit: 'css' }, develops: { hero: 'engine', orbit: 'engine' },
    files: {
      'astro.config.mjs': `import bloddie from 'bloddie/astro'\nexport default { integrations: [bloddie()] }\n`,
      'src/pages/index.astro': `---\nimport Bloddie from 'bloddie/astro/Bloddie.astro'\nimport hero from '../../hero.json?bloddie'\nimport orbit from '../../orbit.json?bloddie'\n---\n${page('<Bloddie id="hero" src={hero} render="raster" autoplay loop />\n<Bloddie id="orbit" src={orbit} autoplay loop />')}`,
    },
  },
  react: component(['@vitejs/plugin-react@6', ...REACT], 'react', { 'main.js': `import './main.jsx'\n`, 'main.jsx': JSX }),
  vue: component(['@vitejs/plugin-vue@6', 'vue@3'], 'vue', {
    'main.js': `import { createApp } from 'vue'\nimport App from './App.vue'\ncreateApp(App).mount('#app')\n`,
    'App.vue': `<script setup>\nimport { Bloddie } from 'bloddie/vue'\n${IMPORT}\n</script>\n<template><Bloddie id="hero" :src="hero" autoplay loop /></template>\n`,
  }),
  svelte: component(['@sveltejs/vite-plugin-svelte@7', 'svelte@5'], 'svelte', {
    'main.js': `import { mount } from 'svelte'\nimport App from './App.svelte'\nmount(App, { target: document.getElementById('app') })\n`,
    'App.svelte': `<script>\n  import { Bloddie } from 'bloddie/svelte'\n  ${IMPORT}\n</script>\n<Bloddie id="hero" src={hero} autoplay loop />\n`,
  }, `import { svelte } from '@sveltejs/vite-plugin-svelte'`),
}
/** What TypeScript has to understand, with nothing of the others installed. */
const TYPES = `/// <reference types="bloddie/types" />
import { Player } from 'bloddie'
import vite from 'bloddie/vite'
import { BloddiePlugin } from 'bloddie/rspack'
import esbuild from 'bloddie/esbuild'
import bun from 'bloddie/bun'
import { markup, type BuiltAnimation } from 'bloddie/markup'
import { optimize, type Optimized } from 'bloddie/optimize'
import { BloddiePlayer } from 'bloddie/optimized'
import hero from './hero.json?bloddie'
import door from './door.riv?bloddie'
import 'bloddie/riv'
const animation: BuiltAnimation = hero
export const all: [string, object, object, object, object, typeof Player] = [markup(animation, { loop: true }) + markup(door), vite({ images: 90 }), new BloddiePlugin({ css: false }), esbuild({ images: false }), bun({ render: 'engine' }), Player]
// @ts-expect-error
new BloddiePlugin({ images: 'yes' })
const optimized: Optimized = await optimize('https://example.com/hero.json', { allow: ['example.com'], attributes: { loop: true }, put: (name) => '/' + name })
export const late: [string, typeof BloddiePlayer] = [markup(optimized, { loop: true }), BloddiePlayer]
// @ts-expect-error
optimize({})
`
/** Runs the Worker of examples/endpoint as its tool has packed it, with a host that is not there. */
const WORKERD = `import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { convertV4MiniflareOptions, Miniflare, Response } = await import(createRequire(createRequire(import.meta.url).resolve('wrangler')).resolve('miniflare'))
const worker = new Miniflare(convertV4MiniflareOptions({
  modulesRoot: 'out', modules: ['lottie.js', ...readdirSync('out').filter((name) => name.endsWith('.wasm'))].map((name) => ({ type: name.endsWith('.js') ? 'ESModule' : 'CompiledWasm', path: 'out/' + name })),
  compatibilityDate: '2026-12-01', host: '127.0.0.1', port: 0,
  outboundService: ({ url }) => (['https://cdn.jsdelivr.net/hero.json', 'https://cdn.jsdelivr.net/door.riv'].includes(url) ? new Response(readFileSync(url.split('/').pop())) : new Response('no', { status: 404 })),
}))
// It would go on without this one.
process.on('SIGTERM', () => worker.dispose().then(() => process.exit()))
console.log(String(await worker.ready))
`
/** The same in Node. The image takes a codec from a file of its own. */
const NODE = `import { readFileSync } from 'node:fs'
import { optimize } from 'bloddie/optimize'
const hero = await optimize(readFileSync('hero.json'))
if (hero.player !== 'compiled' || hero.problem) throw new Error(hero.problem)
const door = await optimize(readFileSync('door.riv'), { attributes: { artboard: 'Board', 'state-machine': 'Door' } })
if (door.player !== 'program' || !door.still) throw new Error(JSON.stringify(door))
`

function run(cwd: string, command: string, args: string[]) {
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env, encoding: 'utf8', shell: windows })
  if (status !== 0) throw new Error(`${command} ${args.join(' ')} in ${cwd}\n${stdout}\n${stderr}`)
  return stdout + stderr
}

function write(at: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(at, name)), { recursive: true })
    writeFileSync(join(at, name), text)
  }
}

function install(at: string, manager: string, packages: string[], file: string) {
  const instead = list('WITH') ?? []
  const dependencies = Object.fromEntries([...packages, ...instead].map((each) => [each.replace(/(.)@.*/, '$1'), each.replace(/.+@/, '')]))
  write(at, { 'package.json': JSON.stringify({ name: 'site', private: true, type: 'module', dependencies: { ...dependencies, bloddie: `file:${file}` } }), 'pnpm-workspace.yaml': 'strictDepBuilds: false\npackageImportMethod: auto\nallowBuilds:\n  bun: true\n' })
  run(at, manager, manager === 'npm' ? ['install', '--no-audit', '--no-fund'] : ['install', '--no-frozen-lockfile'])
  if (!realpathSync(join(at, 'node_modules/bloddie')).startsWith(realpathSync(at))) throw new Error(`${at} has another bloddie`)
}

/** What became of each animation, once all are there and have moved. */
async function look(browser: Browser, url: string, shows: Record<string, string>) {
  const tab = await browser.newPage()
  const wrong: string[] = []
  tab.on('pageerror', (error) => wrong.push(error.message))
  tab.on('console', (message) => message.type() === 'error' && !/favicon/.test(message.text() + message.location().url) && wrong.push(message.text()))
  tab.on('response', (response) => response.status() >= 400 && !/favicon/.test(response.url()) && wrong.push(`${response.status()} ${response.url()}`))
  try {
    // Some say where they are before they are there.
    for (let tries = 20; ; tries--) {
      const error = await tab.goto(url).then(() => undefined, (error: Error) => error)
      if (!error) break
      if (!tries || !/ERR_CONNECTION_REFUSED/.test(error.message)) throw error
      await tab.waitForTimeout(250)
    }
    const found = () =>
      tab.evaluate(async () =>
        Object.fromEntries(await Promise.all([...document.querySelectorAll<HTMLElement & { player?: any }>('bloddie-player')].map(async (it) => {
          // Out of sight, nothing moves.
          it.scrollIntoView()
          await new Promise((done) => setTimeout(done, 100))
          if (it.hasAttribute('data-css')) return [it.id, it.getAnimations({ subtree: true }).some((each) => Number(each.currentTime) > 0) ? 'css' : 'still']
          if (!it.player?.info) return [it.id, 'nothing']
          if (/\.rivb?(\?|$)|^data:application\/x-rivb|\.acts-[\w-]+\.bin$/.test(it.getAttribute('src')!)) {
            const opens = new Promise((done) => (it.addEventListener('stateMachineCustomEvent', () => done('riv'), { once: true }), setTimeout(done, 2000, 'does not open')))
            for (const open of [false, true]) {
              it.player.stateMachineSetInput('open', open)
              await new Promise((done) => setTimeout(done, 100))
            }
            return [it.id, await opens]
          }
          const moves = await Promise.race([new Promise((done) => { let last: number; it.player.on('frame', (frame: number) => { if (last !== undefined && frame !== last) done(true); last = frame }) }), new Promise((done) => setTimeout(done, 2000))])
          return [it.id, !moves ? 'stands still' : /\.bin(\?|$)|^data:application\/octet-stream/.test(it.getAttribute('src')!) || (customElements.get('bloddie-player') as { compiled?: unknown } | undefined)?.compiled === true ? 'compiled' : 'engine']
        }))),
      ).catch(() => ({}))
    const wanted = JSON.stringify(shows)
    let last = ''
    for (const end = Date.now() + 30_000; Date.now() < end && last !== wanted; await tab.waitForTimeout(200)) {
      const now: Record<string, string> = await found()
      last = JSON.stringify(Object.fromEntries(Object.keys(shows).map((id) => [id, now[id]])))
    }
    if (last !== wanted) wrong.unshift(`shows ${last} instead of ${wanted}`)
    if (wrong.length) throw new Error(`${url}: ${wrong.join('\n')}`)
  } finally {
    await tab.close()
  }
}

/** A development server, until `use` is done with it. */
async function develop(at: string, manager: string, command: string[], use: (url: string) => Promise<void>, packages = at) {
  const own = command[0] === 'node'
  const server = spawn(own ? 'node' : windows ? 'npx.cmd' : join(packages, 'node_modules/.bin', command[0]!), windows && !own ? command : command.slice(1), { cwd: at, env, shell: windows, detached: !windows })
  let said = ''
  try {
    const url = await new Promise<string>((done, fail) => {
      const listen = (part: Buffer) => {
        said += part
        const found = /https?:\/\/(?:127\.0\.0\.1|localhost):[1-9]\d*/.exec(said.replace(/\x1b\[[\d;]*m/g, ''))
        if (found) done(`${found[0]}/`)
      }
      server.stdout.on('data', listen)
      server.stderr.on('data', listen)
      server.on('exit', () => fail(new Error('It has ended')))
      setTimeout(() => fail(new Error('It names no address')), 60_000).unref()
    })
    await use(url)
  } catch (error) {
    throw new Error(`${command.join(' ')} in ${at}, ${manager}: ${(error as Error).message}\n${said}`)
  } finally {
    if (windows) spawnSync('taskkill', ['/pid', `${server.pid}`, '/t', '/f'])
    else if (server.exitCode === null) process.kill(-server.pid!, 'SIGTERM')
  }
}

const file = readdirSync(join(root, 'dist')).find((name) => name.endsWith('.tgz'))
if (!file) throw new Error('Nothing is packed: node pack.ts')
const packed = join(root, 'dist', file)
const sites = mkdtempSync(join(tmpdir(), 'bloddie-sites-'))
for (let at = sites; at !== dirname(at); at = dirname(at)) if (existsSync(join(at, 'node_modules'))) throw new Error(`${at} has node_modules, which these projects would find. Set TMPDIR.`)
const wanted = list('ONLY')
const failed: string[] = []
const step = async (name: string, what: () => unknown) => {
  const start = Date.now()
  try {
    await what()
    console.log(`ok   ${name}, ${((Date.now() - start) / 1000).toFixed(1)} s`)
  } catch (error) {
    failed.push(name)
    console.log(`FAIL ${name}\n${(error as Error).message}`)
  }
}

if (!wanted || wanted.includes('package'))
  await step('package', () => {
    const at = join(sites, 'package')
    install(at, 'npm', ['publint@0.3.25', '@arethetypeswrong/cli@0.18.5', 'typescript@6.0.3'], packed)
    run(at, 'npx', ['publint', '--strict', packed])
    // Nobody imports files of the engine from a script, attw does not know .astro, and old resolution is not for packages with `exports`.
    run(at, 'npx', ['attw', packed, '--profile', 'esm-only', '--exclude-entrypoints', 'astro/Bloddie.astro', 'worker.js', 'riv-worker.js', 'fonts.js', 'images.js', 'score.js', 'clock.js'])
    write(at, { 'check.ts': TYPES, 'hero.json': '{}' })
    for (const how of ['nodenext', 'bundler']) {
      const compilerOptions = { noEmit: true, strict: true, skipLibCheck: true, types: [], target: 'es2022', lib: ['es2023', 'dom', 'dom.iterable'], module: how === 'bundler' ? 'esnext' : how, moduleResolution: how }
      write(at, { 'tsconfig.json': JSON.stringify({ compilerOptions, files: ['check.ts'] }) })
      run(at, 'npx', ['tsc'])
    }
  })

const browser = await chromium.launch()
try {
  for (const [name, code, shows] of [['cdn', example('cdn.jsdelivr.net'), 'engine'], ['cdn-riv', example('cdn.jsdelivr.net', '../rive'), 'riv']] as const) {
    if (wanted && !wanted.includes(name)) continue
    await step(name, async () => {
      const at = join(sites, name)
      const cdn = await serve(join(root, 'dist/package'), (_, response) => (response.setHeader('access-control-allow-origin', '*'), false))
      write(at, { 'index.html': page(code.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/bloddie@[^/]*\//, cdn.url)) })
      copyFileSync(join(root, '../vite/example/hero.json'), join(at, 'hello.json'))
      writeFileSync(join(at, 'toggle.riv'), door())
      const { url, close } = await serve(at)
      try {
        await look(browser, url, { '': shows })
      } finally {
        close()
        cdn.close()
      }
    })
  }
  if (!wanted || wanted.includes('optimize'))
    await step('optimize', async () => {
      const at = join(sites, 'optimize')
      cpSync(join(root, '../../examples/endpoint'), at, { recursive: true })
      copyFileSync(join(root, '../vite/example/hero.json'), join(at, 'hero.json'))
      writeFileSync(join(at, 'door.riv'), door())
      install(at, 'npm', ['wrangler@4.177.0'], packed)
      write(at, { 'node.mjs': NODE, 'workerd.mjs': WORKERD })
      run(at, 'node', ['node.mjs'])
      const said = run(at, 'npx', ['bloddie', 'optimize', 'hero.json', '--format', 'compiled'])
      if (!/hero\.json .*\d% +hero\.drawings\.bin/.test(said) || !existsSync(join(at, 'hero.drawings.bin'))) throw new Error(said)
      run(at, 'npx', ['bloddie', 'optimize', 'door.riv'])
      if (!existsSync(join(at, 'door.acts-shapes-core.bin'))) throw new Error('No program for door.riv')
      run(at, 'npx', ['wrangler', 'deploy', '--dry-run', '--outdir', 'out'])
      // The player comes from another host than the page, as in the example.
      const cdn = await serve(join(root, 'dist/package'), (_, response) => (response.setHeader('access-control-allow-origin', '*'), false))
      await develop(at, 'npm', ['node', 'workerd.mjs'], async (worker) => {
        for (const [file, kind] of [['hero.json', 'css'], ['door.riv', 'riv']] as const) {
          const answer = await fetch(`${worker}api/lottie?file=https://cdn.jsdelivr.net/${file}`)
          if (!answer.ok) throw new Error(await answer.text())
          const html = readFileSync(join(at, 'public/index.html'), 'utf8').replaceAll('https://cdn.jsdelivr.net/npm/bloddie/', cdn.url).replace('autoplay: true', "id: 'hero', autoplay: true")
          // `serve` only knows files, and takes this one for /api/lottie.
          write(at, { 'site/index.html': html, 'site/api/lottie.html': await answer.text() })
          const { url, close } = await serve(join(at, 'site'))
          await look(browser, url, { hero: kind }).finally(close)
        }
      }).finally(cdn.close)
    })
  // Servers that make their pages with optimize().
  for (const [name, packages, build, start] of [
    ['nextjs', ['next@16.5.3', 'react@19.2.3', 'react-dom@19.2.3'], ['next', 'build'], ['next', 'start', '-p', '0']],
    ['nextjs, webpack', ['next@16.5.3', 'react@19.2.3', 'react-dom@19.2.3'], ['next', 'build', '--webpack'], ['next', 'start', '-p', '0']],
    ['astro', ['astro@7.5.3', '@astrojs/node@11.2.2'], ['astro', 'build'], ['node', 'dist/server/entry.mjs']],
  ] as const) {
    if (wanted && !wanted.includes('examples')) continue
    await step(`examples/${name}`, async () => {
      const at = join(sites, `example-${name.replace(', ', '-')}`)
      cpSync(join(root, `../../examples/${name.split(',')[0]}`), at, { recursive: true })
      const page = join(at, name === 'astro' ? 'src/pages/index.astro' : 'app/page.jsx')
      writeFileSync(page, readFileSync(page, 'utf8')
        .replace('const hero =', `const door = await optimize(Buffer.from('${door().toString('base64')}', 'base64'))\n  const hero =`)
        .replace('<h1>Hello</h1>', '<Bloddie id="door" src={door} autoplay />'))
      install(at, 'npm', [...packages], packed)
      run(at, 'npx', [...build])
      env.PORT = '0'
      await develop(at, 'npm', [...start], (url) => look(browser, url, { hero: 'compiled', door: 'riv' })).finally(() => delete env.PORT)
    })
  }
  for (const [name, project] of Object.entries(projects)) {
    if (wanted && !wanted.includes(name)) continue
    for (const manager of list('MANAGERS') ?? ['npm', 'pnpm']) {
      const at = join(sites, `${name}-${manager}`)
      await step(`${name}, ${manager}`, async () => {
        write(at, project.files)
        mkdirSync(join(at, 'public/files'), { recursive: true })
        for (const each of ['hero', 'orbit']) copyFileSync(join(root, `../vite/example/${each}.json`), join(at, `${each}.json`))
        copyFileSync(join(at, 'hero.json'), join(at, 'public/files/hero.json'))
        if ('door' in project.shows) for (const each of ['', 'public/files/']) writeFileSync(join(at, each, 'door.riv'), door())
        install(at, manager, project.packages, packed)
        // There is a package of this name, too.
        if (project.build[0] === 'node') run(at, 'node', project.build.slice(1))
        else run(at, manager === 'npm' ? 'npx' : 'pnpm', manager === 'npm' ? project.build : ['exec', ...project.build])
        if (project.start) return develop(join(at, project.out), manager, project.start, (url) => look(browser, url, project.shows), at)
        const { url, close } = await serve(join(at, project.out))
        try {
          await look(browser, url, project.shows)
        } finally {
          close()
        }
        // Vite, Astro and Bun then play more with the engine, see their READMEs.
        if (project.dev) await develop(at, manager, project.dev, (url) => look(browser, url, project.develops ?? project.shows))
      })
    }
  }
} finally {
  await browser.close()
  if (KEEP) console.log(sites)
  else rmSync(sites, { recursive: true, force: true, maxRetries: 3 })
}
console.log(failed.length ? `Failed: ${failed.join('; ')}` : 'All of it works')
process.exit(failed.length ? 1 : 0)
