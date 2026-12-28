/** Play the local file first. The compiler runs in its own worker after the player is ready. Then the stage has both versions. */
import { stats, type AnimationInfo, type Stats } from 'bloddie'
import 'bloddie/element'
import type { Report } from 'bloddie/optimize/browser'
import type { Parts } from '../../scripts/player-sizes.ts'
import { players as contenders } from './players.ts'
import type { Inside } from './xray.ts'
import { chosen as rival, load, onRival, ready, suggest, type Show, type Side } from './stage.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
type Tag = HTMLElementTagNameMap['bloddie-player']
// The menu has a player, too, and comes first.
const patient = by<Tag>('patient')
const bed = by('bed'), said = by('said'), save = by<HTMLAnchorElement>('save')

type Read = () => Promise<Stats | undefined>
let job: AbortController | undefined
const total = (parts: Parts) => parts.reduce((sum, [, bytes]) => sum + bytes, 0)
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`
const attributes = { autoplay: true, loop: true }
const { players, modules, preview: translator, previewModules, zip, rich } = JSON.parse(by('build').dataset.sizes!) as ReturnType<typeof import('../../scripts/player-sizes.ts').playerSizes>

/** The file as a visitor would get it, with all that it takes to play it. */
interface Version { parts?: Parts; note?: string; first?: { src: string; bytes: number }; save?: { url: string; name: string }; inside?: Inside }
type Name = 'original' | 'optimized'
let versions: Record<Name, Version> = { original: {}, optimized: {} }

function tell(name: Name, version: Version) {
  Object.assign(versions[name], version)
  panel()
}

/** What both versions load, side by side. What the optimized one replaces is crossed out. */
function rows(before: Parts, after?: Parts) {
  const names = new Set([...before.slice(1), ...after?.slice(1) ?? []].map(([name]) => name))
  const of = (parts: Parts | undefined, name: string) => parts?.slice(1).find(([it]) => it === name)?.[1]
  return [
    ['your file', before[0]![1], after?.[0]![1], ''],
    ['Bloddie player', total(before.slice(1)), after && total(after.slice(1)), ''],
    ...[...names].map((name) => [name, of(before, name), of(after, name), 'part'] as const),
    ['in total', total(before), after && total(after), 'total'],
  ] as const
}

function line(name: string, kind: string, ...cells: (string | Node)[]) {
  const row = document.createElement('tr')
  row.className = kind
  row.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: name }), ...cells.map((it) => { const cell = document.createElement('td'); cell.append(it); return cell }))
  return row
}

function panel() {
  const { original: { parts: before, note = '' }, optimized: { parts: after, note: more = '', first, save: file } } = versions, other = rival()
  by('sizes').hidden = !before
  by('parts').replaceChildren(...(before ? rows(before, after) : []).map(([name, was, is, kind]) => {
    const text = was ? kb(was) : '–', next = after && (is ? kb(is) : '–')
    return line(name, kind, next && next !== text && was ? Object.assign(document.createElement('del'), { textContent: text }) : text, next ?? '')
  }))
  const share = before && after ? total(after) / total(before) : 1
  by('share').textContent = share < 0.995 ? `${Math.max(1, Math.round(share * 100))}% of the base${total(after!) < before![0]![1] ? ',\nless than your file alone' : ''}` : ''
  by('note').textContent = [more, note].filter(Boolean).join('\n').trim()
  by('versus').hidden = !other || !before
  if (other && before) {
    const file = before[0]![1], whole = file + other.load, times = whole / total(after ?? before)
    const note = line(other.note, 'part')
    // It has no numbers, and some are long.
    note.querySelector('th')!.colSpan = 3
    by('versus').querySelector('tbody')!.replaceChildren(line('your file', '', kb(file), ''), line(other.title, '', kb(other.load), ''), note, line('in total', 'total', kb(whole), ''))
    by('versus').querySelector('.share')!.textContent = `${times.toFixed(times < 9.95 ? 1 : 0)}× Bloddie ${after ? 'optimized' : 'base'}`
  }
  by('first').hidden = !first
  if (first) {
    by('first').querySelector('img')!.src = first.src
    by('first').querySelector('span')!.textContent = kb(first.bytes)
  }
  look()
  save.hidden = !file
  if (file) Object.assign(save, { href: file.url, download: file.name })
}
onRival(panel)

/** What the page shows of the optimized file, and what ends that. Nothing of it loads before a visitor opens it. */
const box = by<HTMLDetailsElement>('inside')
let seen: Inside | undefined, leave: Promise<() => void> | undefined
function look() {
  const { inside } = versions.optimized, wanted = box.open ? inside : undefined
  box.hidden = !inside
  if (wanted === seen) return
  seen = wanted
  leave?.then((end) => end())
  leave = wanted && import('./xray.ts').then(({ xray }) => xray(wanted, box.querySelector('.xray')!, by<HTMLInputElement>('frame')))
}
box.ontoggle = look

/** Where the file begins, how many frames it has after that, and how many of them pass in a second. */
let time = { first: 0, frames: 1, rate: 60 }
/** What the stage has now. */
let show: Show

function seated(node: Tag, read: Read): Side {
  let now = 0
  node.addEventListener('frame', (event) => { now = (event as CustomEvent<number>).detail })
  return {
    node,
    ready: new Promise((done, lost) => {
      node.addEventListener('ready', done, { once: true })
      node.addEventListener('error', (event) => lost((event as CustomEvent<Error>).detail), { once: true })
    }),
    read: async () => { const it = await read(); return it && { frames: it.renders, many: 1, busy: it.busy } },
    seek: (part) => node.player?.seek(time.first + part * time.frames),
    run: (on) => on ? node.play() : node.pause(),
    at: () => (now - time.first) / time.frames,
  }
}
const blank = patient.cloneNode(false) as Tag
for (const name of ['src', 'width', 'height', 'autoplay', 'id']) blank.removeAttribute(name)

/** A worker owns its canvas for life, so each player has a new one. */
function seatedNew(id: 'patient' | 'result', src: string | ArrayBuffer, read: Read) {
  const node = blank.cloneNode(false) as Tag
  node.id = id
  node.addEventListener('error', (event) => { said.textContent = `No luck: ${(event as CustomEvent<Error>).detail.message}` })
  node.src = src
  return seated(node, read)
}

function sheet(html: string): Side {
  const node = document.createElement('iframe')
  // What only looks at the scroll position has no time to set.
  const all = () => node.contentDocument?.getAnimations().filter((it) => it.timeline === node.contentDocument!.timeline) ?? []
  node.title = 'CSS animation'
  node.sandbox.add('allow-same-origin')
  node.srcdoc = html
  return {
    node,
    // Its animations begin a moment after the page has loaded. Whoever pauses it before that pauses nothing.
    ready: new Promise((done) => { node.onload = done }).then(async () => { for (let i = 0; i < 60 && !all().length; i++) await new Promise(requestAnimationFrame) }),
    // The browser plays it, and doesn't say how often it draws.
    read: async () => undefined,
    seek: (part) => { for (const it of all()) it.currentTime = ((part * time.frames) / time.rate) * 1000 },
    run: (on) => { for (const it of all()) on ? it.play() : it.pause() },
    at: () => ((Number(all()[0]?.currentTime ?? 0) / 1000) * time.rate) % (time.frames + 1) / time.frames,
  }
}

/** What a data URL has in it. */
function inside(url: string) {
  const [header, body] = url.split(/,(.*)/s)
  return new Blob([header!.endsWith(';base64') ? Uint8Array.from(atob(body!), c => c.charCodeAt(0)) : decodeURIComponent(body!)])
}
const packed = async (blob: Blob) => (await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob()).size

// Compiler diagnostics can include paths, internal names and platform errors.
// Only use phrases that make a complete sentence after "because".
function reasonFor(text: string) {
  if (/^it would add [\d.]+ KB to the page$|^it takes \d+ elements$|^its layers cover \d+ times its size$/.test(text)) return text
  if (/^(a shape|a line|an image|a color or a width|a matte or an effect) changes$/.test(text)) return text
  if (/state machine/.test(text)) return 'a state machine controls the animation'
  if (/mask|matte|behind a shape/.test(text)) return 'the animation uses a mask that CSS cannot reproduce'
  if (/blend mode/.test(text)) return 'CSS cannot reproduce the way the layers blend'
  if (/effect|shadow|blur|soft edges|layer style|moves pixels/.test(text)) return 'CSS cannot reproduce an effect'
  if (/font|text|letters/.test(text)) return 'the text needs a player'
  if (/too many elements|too many parts/.test(text)) return 'the animation needs too many elements'
  if (/too large to compare|too much work|nested too deeply/.test(text)) return 'the animation is too complex to check every frame'
  if (/does not move|no animation/.test(text)) return 'the picture does not move'
  if (/sound/.test(text)) return 'the animation has sound'
  if (/plays only once/.test(text)) return 'the animation could finish before you see it'
  if (/no such file|another server/.test(text)) return 'a linked file is missing'
  if (/image|SVG/.test(text)) return 'an image needs a player'
  if (/gradient/.test(text)) return 'a gradient has no size'
  if (/too long/.test(text)) return 'the time limit ran out'
  if (/memory/.test(text)) return 'the file needs too much memory'
  return 'the result might look different'
}

function failure(message: string) {
  if (/too long/.test(message)) return 'Bloddie could not finish within two minutes.'
  if (/state machine/.test(message)) return 'Bloddie could not compile this state machine.'
  if (/memory/.test(message)) return 'The file needs more memory than the browser can use.'
  return 'Bloddie could not prepare this file. You can still watch the original.'
}

/** Why a build changes less than one would expect. */
function explain(problem: string | undefined) {
  const lines = (problem?.split('; ') ?? []).map(issue => {
    if (issue.startsWith('images not changed:')) return 'Bloddie kept the original images.'
    if (!issue.startsWith('not compiled:')) return 'Bloddie could not include every linked file.'
    const why = issue.slice('not compiled: '.length)
    const detail = /looks different|not valid/.test(why) ? 'the result might look different' :
      /mask|matte|blend|effect|shadow|blur|soft edges|style|moves pixels|image|SVG|font|text|letters/.test(why)
        ? 'only the full player can draw this file' : reasonFor(why)
    return `Bloddie kept the Lottie file because ${detail}.`
  })
  return [...new Set(lines)].join(' ')
}

type Preview = { build: string; mask: number }
const chosen = <T>(all: readonly T[], mask: number) => all.filter((_, i) => mask & (1 << i))

async function build(file: File, original: ArrayBuffer, signal: AbortSignal, preview?: Preview) {
  // Packed files already are what gets sent.
  const archive = /\.(lottie|tgs)$/i.test(file.name)
  const source = ['your file', archive ? file.size : await packed(file)] as const
  const needs = preview ? [...translator, ...chosen(previewModules, preview.mask), players[preview.build]!.at(-1)!] : [...players.engine!, ...chosen(modules, archive ? zip : 0)]
  signal.throwIfAborted()
  tell('original', { parts: [source, ...needs] })
  const { optimize } = await import('bloddie/optimize/browser')
  let report!: Report
  const files = new Map<string, Blob>()
  const result = await optimize(original, {
    attributes, signal, seconds: 120, report: value => { report = value },
    put(name, data, type) {
      const blob = new Blob([data.slice().buffer], { type })
      files.set(name, blob)
      if (!type.startsWith('image/')) return name
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
    },
  })
  signal.throwIfAborted()
  const { player, src } = result
  const variant = player === 'compiled' ? report.build! : /\.((?:acts|reel)-[\w-]+)\.bin$/.exec(src)?.[1] ?? player
  const engine: Parts = [...players.engine!, ...chosen(modules, report.modules | (archive ? zip : 0))]
  tell('original', { parts: [source, ...(preview ? needs : engine)], note: '' })
  // The small one of lottie-web has no effects and expressions.
  if (!preview && !archive) suggest(report.modules & rich ? 'lottie-svg' : 'lottie-light')
  const now = player === 'engine' ? engine : players[variant] ?? []
  let html = ''
  let blob: Blob
  if (player === 'css') {
    const { markup } = await import('bloddie/markup')
    html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:0}bloddie-player{display:block;width:100vw;height:100vh}</style>${markup(result, attributes)}`
    blob = new Blob([html], { type: 'text/html' })
  } else if (files.has(src)) blob = files.get(src)!
  else blob = inside(src.split('#')[0]!)
  const ext = html ? '.html' : player === 'engine' ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : `.${variant}.bin`
  const after = html || ext === '.json' ? await packed(blob) : blob.size
  const first = result.still ? { src: result.still, bytes: await packed(inside(result.still)) } : undefined
  signal.throwIfAborted()
  const url = URL.createObjectURL(blob)
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
  const readOptimized = html || player === 'engine' ? stats : (await import('bloddie/optimized')).stats
  signal.throwIfAborted()
  show.free = !!preview?.build.startsWith('acts')
  tell('optimized', {
    parts: [['your file', after], ...now],
    note: [html ? 'The optimized version is HTML and CSS. The browser plays it without a player.' : '', explain(result.problem)].filter(Boolean).join(' '),
    inside: html ? { code: html.slice(html.indexOf('<bloddie-player')) } : player === 'engine' ? undefined : { file: blob, build: variant },
    first, save: { url, name: file.name.replace(/\.[^.]+$/, '') + ext },
  })
  ready(() => html ? sheet(html) : seatedNew('result', url + '#' + ext, readOptimized))
}

function prepare(file: File, bytes: ArrayBuffer, signal: AbortSignal, preview?: Preview) {
  const timer = setTimeout(() => {
    if (!signal.aborted) tell('original', { note: 'Large files take a while. You can keep watching or choose another file.' })
  }, 5000)
  return build(file, bytes, signal, preview).catch((error) => {
    if (!signal.aborted) none(failure(error.message))
  }).finally(() => clearTimeout(timer))
}

/** There will be no optimized version. */
function none(note: string) {
  tell('optimized', { note })
  ready()
}

/** The logo plays from the start, but only who wants to see more of it loads the builder. */
const logo = async () => new File([await (await fetch(patient.src as string)).blob()], 'logo.json')
async function practise() {
  const { signal } = job = new AbortController()
  try {
    const file = await logo(), bytes = await file.arrayBuffer()
    if (!signal.aborted) await prepare(file, bytes, signal)
  } catch (error) {
    if (!signal.aborted) none(failure((error as Error).message))
  }
}

const lottie = contenders.lottie.filter((it) => !it.ours)
/** Those that can open the file as it is. Only dotlottie-web reads the archive. */
const rivalsFor = (name: string) => /\.riv$/i.test(name) ? contenders.rive.filter((it) => !it.ours) : /\.lottie$/i.test(name) ? lottie.filter((it) => it.name.startsWith('dotlottie')) : lottie

async function admit(file: File) {
  job?.abort()
  const { signal } = job = new AbortController()
  versions = { original: {}, optimized: {} }
  for (const name of ['original', 'optimized'] as const) tell(name, {})
  said.textContent = ''
  const refuse = (why: string) => { none(' '); said.textContent = why }
  if (file.size > 60e6) return refuse('Please choose a file of up to 60 MB.')
  const rive = /\.riv$/i.test(file.name)
  let bytes: ArrayBuffer, read: Read, plain: Blob
  try {
    bytes = await file.arrayBuffer()
    if (rive && new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIVE') throw new Error('This is not a Rive file.')
    read = rive ? (await import('bloddie/riv')).stats : stats
    // A sticker of Telegram is JSON with gzip, which only we open.
    plain = /\.tgs$/i.test(file.name) ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : file
    if (signal.aborted) return
  } catch (error) {
    if (!signal.aborted) refuse((error as Error).message)
    return
  }
  by('name').textContent = file.name
  // The file stays here: the other players get an address that only this browser knows.
  const address = URL.createObjectURL(new Blob([plain], { type: rive ? 'application/octet-stream' : /\.lottie$/i.test(file.name) ? 'application/zip' : 'application/json' }))
  signal.addEventListener('abort', () => URL.revokeObjectURL(address), { once: true })
  let begun = false
  show = {
    original() {
      const side = seatedNew('patient', bytes, read)
      side.node.addEventListener('ready', (event) => {
        about(event as CustomEvent<AnimationInfo>)
        if (begun) return
        begun = true
        const { preview } = (event as CustomEvent<{ preview?: Preview }>).detail
        requestAnimationFrame(() => { if (!signal.aborted) prepare(file, bytes, signal, preview) })
      }, { once: true, signal })
      side.node.addEventListener('error', () => { if (!versions.original.parts) none(' ') }, { once: true, signal })
      return side
    },
    films: [{ name: file.name, file: address, tag: '' }], many: 1, rivals: rivalsFor(file.name),
  }
  load(show, true)
}

function about({ detail }: CustomEvent<AnimationInfo>) {
  const { width, height, duration, frameRate, firstFrame, lastFrame, warnings } = detail
  by('info').textContent = `${width} × ${height}, ${duration.toFixed(1)} s, ${Math.round(frameRate)} fps`
  time = { first: firstFrame, frames: lastFrame - firstFrame || 1, rate: frameRate }
  const others = warnings.filter((it) => !/^Image \d+ was skipped/.test(it)), images = warnings.length - others.length
  if (images) others.push(`${images === 1 ? 'an image' : `${images} images`} could not be loaded. Choose a file with the images inside`)
  said.textContent = others.length ? `It plays, but ${others.join(', ')}.` : ''
}

// The first one is in the page already.
patient.addEventListener('ready', async (event) => {
  about(event as CustomEvent<AnimationInfo>)
  const size = await packed(await logo())
  if (!job) tell('original', { parts: [['your file', size], ...players.engine!] })
}, { once: true })
show = { original: () => seated(patient, stats), prepare: practise, films: [{ name: 'logo', file: patient.src as string, tag: '' }], many: 1, rivals: rivalsFor('logo.json') }
load(show)

by<HTMLInputElement>('file').onchange = ({ target }) => { const file = (target as HTMLInputElement).files?.[0]; if (file) admit(file) }
addEventListener('dragover', (event) => { event.preventDefault(); bed.classList.add('over') })
addEventListener('dragleave', (event) => { if (!event.relatedTarget) bed.classList.remove('over') })
addEventListener('drop', (event) => {
  event.preventDefault()
  bed.classList.remove('over')
  const file = event.dataTransfer?.files[0]
  if (file) admit(file)
})
