/** Builds a small site with the plugin, as a user would. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { crossing } from './crossing.ts'
import { PLAYERS } from './players.ts'

// The shared adapter tests serve other folders under .site/ while this suite builds.
const site = new URL('./.site/standalone/', import.meta.url)
const page = (body: string, head = '') => `<!doctype html><html><head><meta charset="utf-8"><title>test</title>
<style>body { margin: 0 }</style>${head}</head><body>${body}</body></html>`

/** The same animation without its motion, so that every frame has to look like the picture. */
const freeze = (value: any): any => {
  if (!value || typeof value !== 'object') return value
  if (value.a === 1) return { a: 0, k: value.k[0].s.length > 1 ? value.k[0].s : value.k[0].s[0] }
  return Array.isArray(value) ? value.map(freeze) : Object.fromEntries(Object.entries(value).map(([key, v]) => [key, freeze(v)]))
}

const FITS = ['contain', 'cover', 'fill', 'none', 'scale-down']
const boxes = [['0 0', '30%', 120], ['0.5 0.5', '14%', 200], ['1 0.25', '45%', 90]] as const

const grid = (fits: string[]) =>
  fits.map((fit) => boxes.map(([align, width, height]) => `<bloddie-player src="./hero.json" fit="${fit}" align="${align}" style="float:left;background:#eee;margin:3px;width:${width};height:${height}px"></bloddie-player>`).join('')).join('')

export default async function setup() {
  rmSync(site, { recursive: true, force: true })
  mkdirSync(site, { recursive: true })
  const write = (name: string, content: string) => writeFileSync(new URL(name, site), content)
  const hero = JSON.parse(readFileSync(new URL('../example/hero.json', import.meta.url), 'utf8'))
  write('hero.json', JSON.stringify(hero))
  write('frozen.json', JSON.stringify(freeze(hero)))
  // A shadow, which is darker as soon as it is there twice.
  const still = (k: unknown) => ({ a: 0, k })
  const place = { p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100) }
  const shadow = [{ ty: 'el', p: still([150, 100]), s: still([260, 120]) }, { ty: 'fl', c: still([0, 0, 0, 1]), o: still(34) }, { ty: 'tr', ...place }]
  write('shadow.json', JSON.stringify({ v: '5.7.0', fr: 60, ip: 0, op: 120, w: 300, h: 200, layers: [{ ty: 4, ip: 0, op: 120, st: 0, ks: place, shapes: [{ ty: 'gr', it: shadow }] }] }))
  // A blur takes a module.
  write('blur.json', JSON.stringify({ ...hero, layers: hero.layers.map((layer: object, i: number) => (i ? layer : { ...layer, ef: [{ ty: 29, ef: [{ v: { a: 0, k: 4 } }, { v: { a: 0, k: 1 } }, { v: { a: 0, k: 0 } }] }] })) }))
  write('late.json', JSON.stringify({ ...hero, layers: hero.layers.map((layer: object) => ({ ...layer, ip: 60 })) }))
  const pages: Record<string, string> = {
    fits: page(grid(FITS)),
    frozen: page('<bloddie-player src="./frozen.json" autoplay loop style="width:60%"></bloddie-player><p>below</p>'),
    shadow: page('<bloddie-player src="./shadow.json" autoplay loop style="width:300px"></bloddie-player><p>below</p>'),
    moving: page('<bloddie-player src="./hero.json" autoplay loop></bloddie-player><p>below</p>'),
    ratio: page('<bloddie-player src="./hero.json" width="3" height="1"></bloddie-player><p>below</p>'),
    below: page('<div style="height:3000px"></div><bloddie-player src="./hero.json" autoplay loop></bloddie-player>'),
    late: page('<bloddie-player src="./late.json" loop></bloddie-player><bloddie-player src="./late.json"></bloddie-player>'),
    priority: page('<bloddie-player src="./blur.json" autoplay loop priority></bloddie-player>'),
    speed: page('<bloddie-player src="./hero.json" autoplay loop speed="0.5"></bloddie-player>'),
    script: page('<div id="here"></div>', '<script type="module" src="./script.js"></script>'),
    api: page('<bloddie-player id="api" src="./marked.json" autoplay loop="2" speed="2" style="width:400px"></bloddie-player>'),
  }
  // With names for some of its frames.
  write('marked.json', JSON.stringify({ ...hero, op: 60, markers: [{ cm: 'middle "part"', tm: 20, dr: 10 }] }))
  write('script.js', `import 'bloddie/element'
import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie'
document.querySelector('#here').innerHTML = markup(hero, { autoplay: true, fit: 'cover' })`)
  // The same without any choice but the default, in a folder of its own.
  const css = (id: string, attributes: string, style = '', file = 'crossing') => `<bloddie-player id="${id}" src="./${file}.json" autoplay ${attributes} style="${style}"></bloddie-player>`
  const size = (width: number, height: number) => `width:${width}px;height:${height}px`
  const small = 'width:200px'
  const cssPages: Record<string, string> = {
    plain: page([
      css('wide', 'loop', size(500, 100)), css('tall', 'loop align="0 1"', size(100, 300)), css('cover', 'loop fit="cover" align="1 0.5"', size(100, 300)),
      css('none', 'loop fit="none"', size(300, 300)), css('down', 'loop fit="scale-down"', size(100, 100)), css('ignore', 'loop reduced-motion="ignore"', small),
      css('bounce', 'loop="3" bounce speed="2" direction="-1" render="css"', small), css('part', 'loop segment="15,45"', small),
    ].join('')),
    below: page(css('top', 'loop', small) + '<div style="height:6000px"></div>' + css('once', 'render="css"', small) + '<div style="height:3000px"></div>'),
    mixed: page(css('wide', 'loop', small) + css('engine', 'loop', small, 'line') + css('script', 'loop', small) + css('asked', 'loop render="engine"', small) + css('once', '', small), `<script type="module">import './reach.js'</script>`),
    // Each once as CSS and once with the engine.
    layout: page([
      ['display:grid;grid-template-columns:1fr 1fr 5fr;width:300px', ''], ['display:flex;width:300px', 'flex:1;min-width:0'], ['display:flex;width:100px;height:150px', 'width:100%'],
      ['width:120px;height:90px', 'height:100%'], ['width:33%', ''], ['width:300px', 'width:50%;height:40px'],
    ].map(([outside, own]) => `<section style="${outside}">${css('', 'loop', own)}${css('', 'loop render="engine"', own)}</section>`).join('')),
    script: page('<div id="here" style="width:300px"></div>', '<script type="module" src="./css.js"></script>'),
    stands: page('<div id="here" style="width:200px"></div>', '<script type="module" src="./stands.js"></script>'),
  }
  mkdirSync(new URL('css/', site))
  write('css/crossing.json', JSON.stringify(crossing))
  write('css/line.json', readFileSync(new URL('../example/check.json', import.meta.url), 'utf8'))
  write('css/reach.js', `document.querySelector('#script')?.pause?.()`)
  write('css/css.js', `import { markup } from 'bloddie/markup'
import crossing from './crossing.json?bloddie&render=css'
document.querySelector('#here').innerHTML = markup(crossing, { autoplay: true, loop: true })`)
  write('css/stands.js', `import { markup } from 'bloddie/markup'
import css from './crossing.json?bloddie&render=css'
import engine from './crossing.json?bloddie&still=none'
document.querySelector('#here').innerHTML = [{}, { direction: -1 }, { loop: 2, bounce: true, direction: -1 }].map((options) => markup(css, { ...options, autoplay: false }) + markup(engine, options)).join('')`)
  for (const [name, html] of Object.entries(pages)) write(`${name}.html`, html)
  for (const [name, html] of Object.entries(cssPages)) write(`css/${name}.html`, html)
  const { default: bloddie } = await import('bloddie/vite')
  const make = (root: URL, outDir: string, names: string[], options?: Parameters<typeof bloddie>[0]) =>
    build({
      root: fileURLToPath(root),
      base: './',
      logLevel: 'warn',
      build: { rollupOptions: { input: names.map((name) => fileURLToPath(new URL(`${name}.html`, root))) }, outDir, emptyOutDir: true },
      plugins: [bloddie(options)],
    })
  for (const render of PLAYERS) await make(site, `dist/${render}`, Object.keys(pages), { css: false, render })
  await make(new URL('css/', site), '../dist/css', Object.keys(cssPages))
}
