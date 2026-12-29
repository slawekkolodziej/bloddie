/** The pages that all adapters have to make the same of. */
import { readFileSync } from 'node:fs'

export interface Item {
  /** A .json, unless it says something else. */
  file: string
  attributes: Record<string, string>
  /** In a build, and in development where that knows all scripts of a page. */
  becomes: 'css' | 'compiled' | 'engine' | 'riv' | 'nothing'
}

export interface Case {
  /** A module of the page. */
  script?: string
  /** What that imports. */
  modules?: Record<string, string>
  /** What else is in the page. */
  body?: string
  items: Item[]
}

const item = (file: string, becomes: Item['becomes'], attributes: Record<string, string> = {}): Item => ({ file, becomes, attributes: { autoplay: '', loop: '', style: 'width:200px', ...attributes } })
const { loop: _, ...once } = item('orbit', 'css', { id: 'once', render: 'css' }).attributes

/** The colors of the four images of album.json. */
export const ALBUM = [[210, 60, 50], [60, 170, 70], [60, 90, 210], [220, 180, 40]]

/** A compiled file, and one for the engine. */
const OPTIMIZED = `data:application/octet-stream;base64,${readFileSync(new URL('formats/1.bin', import.meta.url)).toString('base64')}`
const PLAIN = JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 120, w: 100, h: 100, layers: [{ ty: 1, ip: 0, op: 120, st: 0, sw: 100, sh: 100, sc: '#00ff00', ks: { r: { a: 1, k: [{ t: 0, s: [0] }, { t: 120, s: [90] }] } } }] })

export const cases: Record<string, Case> = {
  // Without a state machine, .riv files are as others.
  slides: { items: [item('slide.riv', 'css', { id: 'slide' }), item('idle.riv', 'css', { id: 'idle' })] },
  slide: { items: [item('slide.riv', 'compiled', { id: 'slide', render: 'raster' })] },
  door: { items: [item('door.riv', 'riv', { id: 'door' }), item('slide.riv', 'riv', { id: 'beside', render: 'raster' }), item('words.riv', 'nothing', { id: 'words' })] },
  doorway: { items: [item('door.riv', 'riv', { id: 'door', render: 'canvas', priority: '' })] },
  // The player for them minds none of the others.
  neighbors: { items: [item('door.riv', 'riv', { id: 'door' }), item('line', 'compiled', { id: 'line' })] },
  // Theirs comes when the other is there.
  // What a script does with a state machine says nothing about files that cannot have one.
  feeding: {
    script: `const [door, line] = ['door', 'line'].map((id) => document.getElementById(id))
line.title = 'mine'
door.addEventListener('stateMachineCustomEvent', ({ detail }) => (line.title = detail.eventName))
document.querySelector('button').onclick = () => door.player.stateMachineSetInput('open', true)`,
    body: '<button>open</button>',
    items: [item('line', 'compiled', { id: 'line' }), item('door.riv', 'riv', { id: 'door' })],
  },
  // Nobody should pay for it who never gets there.
  far: { items: [item('line', 'compiled', { id: 'line' }), item('door.riv', 'riv', { id: 'door', style: 'width:200px;margin-top:4000px' })] },
  tenants: { items: [item('line', 'engine', { id: 'line', render: 'engine' }), item('door.riv', 'riv', { id: 'door' })] },
  // Each of the three can come first.
  arrivals: {
    script: `import { markup } from 'MARKUP'
import door from './door.riv?bloddie'
document.querySelector('#here').innerHTML = markup(door, { id: 'door', autoplay: true })
document.querySelector('button').onclick = () => import('./next.js')`,
    modules: { next: `import { markup } from 'MARKUP'
import line from './line.json?bloddie'
import slide from './slide.riv?bloddie&render=css'
import idle from './idle.riv?state-machine=State%20Machine%201&bloddie'
document.querySelector('#there').innerHTML = markup(line, { id: 'line', autoplay: true, loop: true }) + markup(slide, { id: 'slide', autoplay: true, loop: true }) + markup(idle, { id: 'idle' })` },
    body: '<button>next</button><div id="here" style="width:200px"></div><div id="there" style="width:200px"></div>',
    items: [],
  },
  css: { items: [item('orbit', 'css', { id: 'a' }), item('orbit', 'css', { id: 'b', fit: 'cover', align: '0 1', segment: '10,40' })] },
  mixed: {
    script: `document.querySelector('#script')?.pause?.(); document.querySelector('.named')?.pause?.(); document.querySelector('bloddie-player#script')`,
    items: [
      item('orbit', 'css', { id: 'a' }),
      item('line', 'engine', { id: 'line' }),
      item('orbit', 'engine', { id: 'script' }),
      item('orbit', 'engine', { id: 'class', class: 'other named' }),
      item('orbit', 'engine', { id: 'asked', render: 'engine' }),
      item('orbit', 'engine', { id: 'onclick', onclick: 'this.pause()' }),
    ],
  },
  // One that needs the engine takes all others there that are not CSS. Here is none.
  compiled: { items: [item('orbit', 'css', { id: 'a' }), item('line', 'compiled', { id: 'line' }), item('blur', 'compiled', { id: 'blur', render: 'raster' })] },
  canvas: { items: [item('line', 'compiled', { id: 'line', render: 'canvas' })] },
  handler: { body: `<button onclick="document.getElementById('held').pause()">x</button>`, items: [item('orbit', 'css', { id: 'held' })] },
  // Another player and a photo of the app get a new `src`, but the animation does not.
  library: {
    script: `import { photo } from './shop.js'
document.querySelector('#hero').title = 'ours'
document.body.append(photo)
document.querySelector('button').onclick = () => import('lottie-web').then(({ default: it }) => (document.body.id = typeof it.loadAnimation))`,
    modules: { shop: `export const photo = new Image()\nphoto.src = 'data:,'` },
    body: '<button>compare</button>',
    items: [item('line', 'compiled', { id: 'hero', class: 'type' })],
  },
  // Here it does, in a module that has never heard of it.
  swap: {
    script: `import { swap } from './change.js'\ndocument.querySelector('button').onclick = () => swap(document.querySelector('#swapped'))`,
    modules: { change: `// Shows another one.\n\nexport function swap(it) {\n  // It.src = its URL.\n  it.src = './other.json'\n}` },
    body: '<button>swap</button>',
    items: [item('line', 'engine', { id: 'swapped' })],
  },
  photo: { items: [item('photo', 'css', { id: 'css' }), item('photo', 'compiled', { id: 'compiled', render: 'raster' })] },
  // Its images come one after the other.
  album: { items: [item('album', 'compiled', { id: 'album', render: 'raster', priority: '' })] },
  gallery: { items: [item('album', 'compiled', { id: 'gallery', render: 'canvas' })] },
  // The first frame backwards, as the picture has it, and as the player has it by itself.
  backwards: { items: [item('album', 'compiled', { id: 'picture', render: 'raster', direction: '-1' }), item('album', 'compiled', { id: 'player', render: 'raster', direction: '-1', still: 'none', speed: '0.001' })] },
  // Their pictures have smaller ones than they do.
  poster: { items: [item('poster', 'compiled', { id: 'compiled', render: 'raster', priority: '' }), item('orbit', 'css', { id: 'css' })] },
  billboard: { items: [item('poster', 'engine', { id: 'engine', render: 'engine' })] },
  live: { items: [item('photo', 'engine', { id: 'engine', render: 'engine' })] },
  singing: {
    items: [item('beside', 'compiled', { id: 'singing', sound: '', render: 'raster' }), item('line', 'compiled', { id: 'neighbor', render: 'raster' })],
  },
  beside: {
    script: `import { markup } from 'MARKUP'
import loud from './beside.json?bloddie&sound'
import other from './beside.json?bloddie'
document.body.title = [loud.sound, other.sound].join()
document.querySelector('#here').innerHTML = markup(loud, { id: 'imported', autoplay: true, loop: true })`,
    body: '<div id="here" style="width:200px"></div>',
    items: [item('beside', 'engine', { id: 'heard', sound: '' }), item('beside', 'engine', { id: 'quiet', render: 'engine' })],
  },
  // What `optimize()` gives on a server is not in the build. `bloddie/optimized` then plays the imports, too.
  optimized: {
    script: `import { markup } from 'MARKUP'
import line from './line.json?bloddie&render=raster'
import door from './door.riv?bloddie'
import 'bloddie/optimized'
const how = { autoplay: true, loop: true }
document.querySelector('#here').innerHTML = markup(line, { id: 'line', ...how }) + markup(door, { id: 'door' }) + markup(${JSON.stringify({ src: OPTIMIZED, width: 100, height: 100 })}, { id: 'compiled', ...how }) + markup(${JSON.stringify({ src: `data:application/json,${encodeURIComponent(PLAIN)}`, width: 100, height: 100 })}, { id: 'engine', ...how })`,
    body: '<div id="here" style="width:200px"></div>',
    items: [],
  },
  forced: { items: [{ file: 'orbit', becomes: 'css', attributes: once }] },
  segment: { items: [item('line', 'compiled', { id: 'part', segment: '12,30' })] },
  priority: { items: [item('blur', 'engine', { id: 'first', priority: '', render: 'engine' })] },
  urgent: { items: [item('blur', 'compiled', { id: 'first', priority: '', render: 'raster' })] },
  imports: {
    script: `import 'bloddie/element'
import { markup } from 'MARKUP'
import line from './line.json?bloddie'
import orbit from './orbit.json?bloddie&render=css'
document.querySelector('#here').innerHTML = markup(line, { id: 'line', autoplay: true, loop: true }) + markup(orbit, { id: 'orbit', autoplay: true, loop: true })`,
    body: '<div id="here" style="width:200px"></div>',
    items: [],
  },
  // A chunk that loads later needs more of the player than what is there before, and the tag has the same. The components bring none.
  late: {
    script: `import { markup } from 'MARKUP'
import line from './line.json?bloddie&render=raster'
import { Bloddie } from 'bloddie/vue'
document.body.id = Bloddie.name
document.querySelector('#here').innerHTML = markup(line, { id: 'line', autoplay: true, loop: true })
document.querySelector('button').onclick = () => import('./later.js')`,
    modules: { later: `import { markup } from 'MARKUP'
import orbit from './orbit.json?bloddie&render=raster'
document.querySelector('#there').innerHTML = markup(orbit, { id: 'orbit', autoplay: true, loop: true })` },
    body: '<button>later</button><div id="here" style="width:200px"></div><div id="there" style="width:200px"></div>',
    items: [item('line', 'compiled', { id: 'tag' })],
  },
}

/** For somebody who edits its animations. */
export const hot: Case = {
  script: `import { markup } from 'MARKUP'
import line from './line.json?bloddie&render=raster'
document.querySelector('#here').innerHTML = markup(line, { id: 'line', autoplay: true, loop: true })`,
  body: '<div id="here" style="width:200px"></div>',
  items: [item('orbit', 'css', { id: 'css', render: 'css' }), item('line', 'compiled', { id: 'tag' })],
}

const asks = (file: string, render: string) => `import { markup } from 'MARKUP'
import it from './${file}.json?bloddie&render=${render}'
document.querySelector('#here').innerHTML += markup(it, { id: '${file}', autoplay: true, loop: true })`
/** What draws the imports of an app, by what they ask for. */
export const canvas: [Case, string[]][] = [
  [{ script: asks('line', 'canvas'), body: '<div id="here" style="width:200px"></div>', items: [] }, ['canvas.js', 'clock.wasm']],
  // One is enough: there is one player for all.
  [{ script: `${asks('line', 'canvas')}\nimport './other.js'`, modules: { other: asks('orbit', 'raster') }, body: '<div id="here" style="width:200px"></div>', items: [] }, ['drawings.wasm', 'raster.js']],
]

const paint = (slot: string, value: string) => `const paint = (player) => player.setSlot('${slot}', { a: 0, k: ${value} })
export const go = () => { const it = document.querySelector('#inked'); it.player?.info ? paint(it.player) : it.addEventListener('ready', () => paint(it.player)) }`
/** An app that changes a color, in code that comes later than its import. Nobody has to say so. */
export const painted: Case = { script: `${asks('inked', 'raster')}\nimport('./paint.js').then(({ go }) => go())`, modules: { paint: paint('ink', '[0, 0.5, 0.2]') }, body: '<div id="here" style="width:200px"></div>', items: [] }

const raster = `import line from './line.json?bloddie&render=raster'\nconsole.log(line)`
/** Sites that no build may finish, and what it says. */
const shows = (id: string, file = id, query = '') => `import { markup } from 'MARKUP'
import ${id} from './${file}.json?bloddie${query}'
const div = document.createElement('div')
div.innerHTML = markup(${id}, { id: '${id}', autoplay: true, loop: true })
div.style.width = '200px'
document.body.append(div)
// Whoever wants the file gets it, whatever plays it here.
${query ? '' : `fetch(${id}.src).then((it) => it.json()).then(({ layers }) => (div.title = layers.length > 0))`}`
const noCss = `import odd from './odd.json?bloddie&render=css'\nconsole.log(odd)`
export const NO_CSS = /odd\.json can't become CSS: \w.* Remove "render=css" from its import, and the build chooses/
/** The same while somebody works on it. The rest of the page has to go on. */
export const halfBroken: Case = { script: `${shows('line')}\nimport('./later.js')`, modules: { later: noCss }, items: [] }
export const broken: Record<string, [Case, RegExp]> = {
  'an import that cannot be compiled': [{ script: `import odd from './odd.json?bloddie&render=raster'\nconsole.log(odd)`, items: [] }, /odd\.json can't be compiled: \w.* Remove "render=raster" from its import/],
  'an import that cannot be CSS': [{ script: noCss, items: [] }, NO_CSS],
  'a .riv file that nothing can play': [{ script: `import words from './words.riv?bloddie'\nconsole.log(words)`, items: [] }, /words\.riv can't be played: it has special text features, which Bloddie can't play yet\./],
  'a state machine as CSS': [{ script: `import door from './door.riv?bloddie&render=css'\nconsole.log(door)`, items: [] }, /door\.riv can't become CSS: a state machine controls it\. Remove "render=css" from its import/],
  'a script that changes more than a color': [{ ...painted, modules: { paint: paint('size', '20') } }, /inked\.json is imported as a compiled file, but a script changes its slot "size", and compiled files can only change solid colors that are not animated\. Remove "render=raster" from the import/],
  'a compiled import, and one for the engine in a later chunk': [
    { script: `${raster}\nimport('./later.js')`, modules: { later: `import orbit from './orbit.json?bloddie&render=engine'\nconsole.log(orbit)` }, items: [] },
    /A page can only have one player\. .*line\.json with "render=raster", but \S*later\.js imports \S*orbit\.json, which needs the engine/,
  ],
  "a compiled import, and the player's own class": [
    { script: `${raster}\nimport('./later.js')`, modules: { later: `import { Player } from 'bloddie'\nconsole.log(new Player(document.createElement('canvas'), { src: '/a.json' }))` }, items: [] },
    /A page can only have one player\. .*line\.json with "render=raster", but \S*later\.js imports the player, which needs the engine/,
  ],
  'a compiled import, and one that needs the engine without having said so': [
    { script: `${raster}\nimport odd from './odd.json?bloddie'\nconsole.log(odd)`, items: [] },
    /A page can only have one player\. .*line\.json with "render=raster", but \S*index\.js imports \S*odd\.json, which needs the engine: \w/,
  ],
  'a compiled import, and a tag that needs the engine': [{ script: raster, items: [item('orbit', 'engine', { id: 'tag', render: 'engine' })] }, /A page can only have one player\. .*line\.json with "render=raster", but the animations in the HTML .*: you asked for engine/],
}

/** What becomes of it is up to the build, also where a script has to import it: see `asks` in adapters.ts. */
const beside = [item('line', 'engine', { id: 'tag' })]
/** Apps whose imports do not say what plays them, by what makes a difference, and what the report has to say. */
export const free: Record<string, { app: Case; becomes: 'css' | 'compiled' | 'engine'; ids: string[]; says: RegExp[] }> = {
  'a sound button': {
    app: { items: [], script: `${shows('orbit', 'beside', '&sound')}
div.title = orbit.sound
div.onclick = () => div.firstChild.player.set({ sound: true })` },
    becomes: 'compiled', ids: ['orbit'], says: [/beside\.json: compiled for raster, .*sounds 31\.3 KB -> \d+\.\d KB, sound .* separately/],
  },
  nothing: {
    app: { script: `${shows('line')}\nimport('./later.js')`, modules: { later: shows('orbit') }, items: beside }, becomes: 'compiled', ids: ['tag', 'line', 'orbit'],
    says: [/line\.json: compiled for raster, .*; not CSS: a (line changes|tag on the page needs a player)/, /orbit\.json: compiled for raster, .*; not CSS: (\S*line\.json: a line changes|a tag on the page needs a player)/],
  },
  // The tag plays by itself, and a script controls the others.
  'only what CSS can show': {
    app: {
      script: `${shows('orbit')}\nimport('./later.js')`,
      modules: { later: `${shows('photo')}\ndocument.querySelector('#photo').addEventListener('ready', ({ target }) => (target.pause(), target.player.seek(30)))` }, items: [item('orbit', 'css', { id: 'tag' })],
    }, becomes: 'css', ids: ['tag', 'orbit', 'photo'],
    says: [/orbit\.json: CSS, .* in the page, 5 elements, a script of 4\.\d KB for all of them/, /photo\.json: CSS, .*, a script of/],
  },
  'only what CSS can show, and a player for something else': {
    app: { script: `${shows('orbit')}\nimport door from './door.riv?bloddie'\nconsole.log(door)`, items: [] }, becomes: 'compiled', ids: ['orbit'],
    says: [/orbit\.json: compiled for raster, .*; not CSS: the app has a player anyway/],
  },
  // It has a player of its own, and what a script does with its state machine says nothing about the others.
  'a .riv file that comes first': {
    app: {
      script: `import { markup } from 'MARKUP'
import door from './door.riv?bloddie'
const div = document.createElement('div')
div.innerHTML = markup(door, { id: 'door', autoplay: true })
document.body.append(div)
div.firstChild.player.stateMachineSetInput('open', true)
import('./later.js')`,
      modules: { later: shows('line') }, items: [],
    },
    becomes: 'compiled', ids: ['door', 'line'], says: [/line\.json: compiled for raster/, /door\.riv: /],
  },
  'an import that asks to be compiled': {
    app: { script: `${shows('line')}\nimport('./later.js')`, modules: { later: shows('orbit', 'orbit', '&render=raster') }, items: [] }, becomes: 'compiled', ids: ['line', 'orbit'],
    says: [/line\.json: compiled for raster/, /orbit\.json: compiled for raster/],
  },
  // It brings a player for everything, before or after the one for imports.
  ...Object.fromEntries(['first', 'later'].map((when) => [`the player for what optimize() gives, which comes ${when}`, {
    app: {
      script: `${when === 'first' ? `import 'bloddie/optimized'\n` : ''}${shows('line')}\nimport('./later.js')`,
      modules: { later: `${when === 'first' ? '' : `import 'bloddie/optimized'\n`}import { markup } from 'MARKUP'
const div = document.createElement('div')
div.innerHTML = markup(${JSON.stringify({ src: OPTIMIZED, width: 100, height: 100 })}, { id: 'optimized', autoplay: true, loop: true })
document.body.append(div)` }, items: [],
    },
    becomes: 'compiled' as const, ids: ['line', 'optimized'], says: [/line\.json: compiled for raster/],
  }])),
  "the player's own element in a later chunk": {
    app: { script: `${shows('line')}\nimport('./later.js')`, modules: { later: `import 'bloddie/element'\n${shows('orbit')}` }, items: beside }, becomes: 'engine', ids: ['tag', 'line', 'orbit'],
    says: [/line\.json: engine, .*; not compiled: a script needs the engine: \S*later\.js imports the player; not CSS/],
  },
  'a file that cannot be compiled': {
    app: { script: `${shows('line')}\n${shows('odd').replace(/^.*\n/, '').replaceAll('div', 'other')}`, items: beside }, becomes: 'engine', ids: ['tag', 'line', 'odd'],
    says: [/odd\.json: engine, .*; not compiled: \w/, /line\.json: engine, .*; not compiled: \S*odd\.json in the same app needs the engine: \w/],
  },
  'a tag that needs the engine': {
    app: { script: shows('line'), items: [item('orbit', 'engine', { id: 'tag', render: 'engine' })] }, becomes: 'engine', ids: ['tag', 'line'],
    says: [/line\.json: engine, .*; not compiled: (\S*orbit\.json on the same page needs the engine: you asked for engine|a script needs the engine: \S*page\.js imports orbit\.json)/],
  },
}

/** A URL that only exists once the script runs. The engine of a development server plays it, but the player that a build may choose does not know it. */
export const stray = (more = ''): Case => ({
  script: `${more}import { markup } from 'MARKUP'
import line from './line.json?bloddie'
const at = document.createElement('astro-island')
const src = line.src + (line.src.includes('?') ? '&' : '?') + 'later'
at.innerHTML = markup({ src, width: 200, height: 200 }, { id: 'stray', autoplay: true, style: 'width:200px' })
document.body.append(at)`,
  items: [],
})

export const attributesText = (attributes: Record<string, string>) => Object.entries(attributes).map(([name, value]) => (value ? ` ${name}="${value}"` : ` ${name}`)).join('')

export const tag = ({ file, attributes }: Item) => `<bloddie-player src="./${/\./.test(file) ? file : `${file}.json`}"${attributesText(attributes)}></bloddie-player>`

/** `script`: how the bundler gets it. */
export const html = ({ items, body = '' }: Case, script = '') =>
  `<!doctype html><html><head><meta charset="utf-8"><title>test</title>${script}</head><body>${items.map(tag).join('\n')}${body}</body></html>`
