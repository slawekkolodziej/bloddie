/** Builds a small site with the plugin, as a user would. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const site = new URL('./.site/', import.meta.url)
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
  const red = { slots: { color: { p: { a: 0, k: [1, 0, 0, 1] } } } }
  write('slots.json', JSON.stringify({ ...freeze(hero), ...red }).replace('"ty":"fl"', '"ty":"fl","c":{"sid":"color"}').replace(/("c":{"sid":"color"}.*?),"c":{"a":0,"k":\[[^\]]*\]}/, '$1'))
  write('late.json', JSON.stringify({ ...hero, layers: hero.layers.map((layer: object) => ({ ...layer, ip: 60 })) }))
  const pages: Record<string, string> = {
    fits: page(grid(FITS)),
    // On dense screens the player counts the other two in device pixels, and CSS does not.
    dense: page(grid(FITS.slice(0, 3))),
    frozen: page('<bloddie-player src="./frozen.json" autoplay loop style="width:60%"></bloddie-player><p>below</p>'),
    moving: page('<bloddie-player src="./hero.json" autoplay loop></bloddie-player><p>below</p>'),
    ratio: page('<bloddie-player src="./hero.json" width="3" height="1"></bloddie-player><p>below</p>'),
    below: page('<div style="height:3000px"></div><bloddie-player src="./hero.json" autoplay loop></bloddie-player>'),
    both: page('<bloddie-player src="./hero.json" autoplay loop style="width:40%"></bloddie-player><bloddie-player src="./slots.json" autoplay loop style="width:40%"></bloddie-player>'),
    late: page('<bloddie-player src="./late.json" loop></bloddie-player><bloddie-player src="./late.json"></bloddie-player>'),
    priority: page('<bloddie-player src="./hero.json" autoplay loop priority></bloddie-player>'),
    mixed: page('<bloddie-player src="./hero.json" autoplay loop priority></bloddie-player><bloddie-player src="./slots.json" autoplay loop></bloddie-player>'),
    script: page('<div id="here"></div>', '<script type="module" src="./script.js"></script>'),
  }
  write('script.js', `import 'bloddie/element'
import { markup } from '@bloddie/vite/markup'
import hero from './hero.json?bloddie'
document.querySelector('#here').innerHTML = markup(hero, { autoplay: true, fit: 'cover' })`)
  for (const [name, html] of Object.entries(pages)) write(`${name}.html`, html)
  const { default: bloddie } = (await import('../dist/index.js' as string)) as typeof import('../src/plugin.ts')
  await build({
    root: fileURLToPath(site),
    base: './',
    logLevel: 'warn',
    build: { rollupOptions: { input: Object.keys(pages).map((name) => fileURLToPath(new URL(`${name}.html`, site))) } },
    plugins: [bloddie()],
  })
}
