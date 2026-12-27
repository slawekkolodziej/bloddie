/** Play the local file first. The compiler runs in its own worker after the player is ready. Then both versions can play at the same moment. */
import { stats, type AnimationInfo, type Stats } from 'bloddie'
import 'bloddie/element'
import type { Report } from 'bloddie/optimize/browser'
import type { Parts } from '../../scripts/player-sizes.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
type Tag = HTMLElementTagNameMap['bloddie-player']
const patient = document.querySelector<Tag>('bloddie-player')!
const bed = by('bed'), said = by('said'), frame = by<HTMLInputElement>('frame'), toggle = by('toggle'), paper = by('paper')

type Read = () => Promise<Stats | undefined>
let counters: Read[] = [stats]
let job: AbortController | undefined
const tabs = { original: by<HTMLButtonElement>('original'), optimized: by<HTMLButtonElement>('optimized'), compare: by<HTMLButtonElement>('compare') }, save = by<HTMLAnchorElement>('save')
const total = (parts: Parts) => parts.reduce((sum, [, bytes]) => sum + bytes, 0)
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`
const attributes = { autoplay: true, loop: true }
const { players, modules, preview: translator, previewModules, others, zip, rich } = JSON.parse(by('build').dataset.sizes!) as ReturnType<typeof import('../../scripts/player-sizes.ts').playerSizes>

/** The file as a visitor would get it, with all that it takes to play it. */
interface Version { parts?: Parts; note?: string; other?: { name: string; bytes: number }; first?: { src: string; bytes: number }; save?: { url: string; name: string } }
type Name = 'original' | 'optimized'
let versions: Record<Name, Version> = { original: {}, optimized: {} }
let shown: keyof typeof tabs = 'original'

function tell(name: Name, version: Version) {
  Object.assign(versions[name], version)
  tabs[name].querySelector('small')!.textContent = version.parts ? kb(total(version.parts)) : name === 'optimized' && !version.note ? 'preparing' : '–'
  // Whoever presses one of them too early gets it as soon as it is there.
  if (name === 'optimized') tabs.optimized.disabled = tabs.compare.disabled = !version.parts && !!version.note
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

function panel() {
  const { original: { parts: before, note = '', other }, optimized: { parts: after, note: more = '', first, save: file } } = versions
  for (const [name, tab] of Object.entries(tabs)) tab.ariaPressed = `${name === shown}`
  by('sizes').hidden = !before
  by('parts').replaceChildren(...(before ? rows(before, after) : []).map(([name, was, is, kind]) => {
    const row = document.createElement('tr'), old = document.createElement('td'), now = document.createElement('td')
    row.className = kind
    const text = was ? kb(was) : '–', next = after && (is ? kb(is) : '–')
    old.append(next && next !== text && was ? Object.assign(document.createElement('del'), { textContent: text }) : text)
    now.append(next ?? '')
    row.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: name }), old, now)
    return row
  }))
  const share = before && after ? total(after) / total(before) : 1
  by('share').textContent = share < 0.995 ? `${Math.max(1, Math.round(share * 100))}% of the base${total(after!) < before![0]![1] ? ',\nless than your file alone' : ''}` : ''
  by('note').textContent = [more, note].filter(Boolean).join('\n').trim()
  by('versus').hidden = !other || !before
  if (other && before) {
    by('versus').querySelector('span')!.textContent = `Your file (${kb(before[0]![1])}) and ${other.name} (${kb(other.bytes)}) weigh `.replaceAll(' KB', '\u00a0KB')
    by('versus').querySelector('strong')!.textContent = `${kb(before[0]![1] + other.bytes)} in total`
  }
  by('first').hidden = !first
  if (first) {
    by('first').querySelector('img')!.src = first.src
    by('first').querySelector('span')!.textContent = kb(first.bytes)
  }
  save.hidden = !file
  if (file) Object.assign(save, { href: file.url, download: file.name })
}

/** One of the two on the bed, where they lie on top of each other. */
interface Side {
  node: HTMLElement
  ready: Promise<unknown>
  seek(frame: number): void
  run(on: boolean): void
  /** CSS has nobody to ask. */
  read?: Read
  /** Where it is, if it doesn't say so by itself. */
  at?(): number
}
let sides: Partial<Record<Name, Side>> = {}
let time = { first: 0, frames: 1, rate: 60 }
/** A state machine decides for itself what comes next, so nobody can seek in it. */
let free = false
let playing = true
let clock = 0

const seated = (node: Tag, read: Read): Side => ({
  node, read,
  ready: new Promise((done) => node.addEventListener('ready', done, { once: true })),
  seek: (frame) => node.player?.seek(frame),
  run: (on) => on ? node.play() : node.pause(),
})
const blank = patient.cloneNode(false) as Tag
for (const name of ['src', 'width', 'height', 'autoplay', 'id']) blank.removeAttribute(name)

function seat(name: Name, side?: Side) {
  sides[name]?.node.remove()
  delete sides[name]
  if (!side) return
  sides[name] = side
  bed.append(side.node)
}

/** A worker owns its canvas for life, so each player has a new one. */
function seatPlayer(name: Name, src: string | ArrayBuffer, read: Read) {
  const node = blank.cloneNode(false) as Tag
  node.id = name === 'original' ? 'patient' : 'result'
  node.addEventListener('frame', (event) => { if (shown === name && (document.activeElement !== frame || playing)) frame.value = `${(event as CustomEvent<number>).detail}` })
  node.addEventListener('error', (event) => { said.textContent = `No luck: ${(event as CustomEvent<Error>).detail.message}` })
  seat(name, seated(node, read))
  node.src = src
  return node
}

function seatSheet(html: string) {
  const node = document.createElement('iframe')
  // What only looks at the scroll position has no time to set.
  const all = () => node.contentDocument?.getAnimations().filter((it) => it.timeline === node.contentDocument!.timeline) ?? []
  node.title = 'CSS animation'
  node.sandbox.add('allow-same-origin')
  node.srcdoc = html
  seat('optimized', {
    node,
    ready: new Promise((done) => { node.onload = done }),
    seek: (at) => { for (const it of all()) it.currentTime = ((at - time.first) / time.rate) * 1000 },
    run: (on) => { for (const it of all()) on ? it.play() : it.pause() },
    at: () => time.first + ((Number(all()[0]?.currentTime ?? 0) / 1000) * time.rate) % time.frames,
  })
}

const seen = () => (shown === 'compare' ? ['original', 'optimized'] as const : [shown]).map((name) => sides[name]).filter((it) => it !== undefined)

function play(on: boolean) {
  playing = on
  toggle.textContent = on ? 'pause' : 'play'
  cancelAnimationFrame(clock)
  const all = seen(), together = shown === 'compare' && !free
  for (const side of all) side.run(on && !together)
  if (!on || !(together || all[0]?.at)) return
  // Both get the same moment from here, in each frame, so they can't drift apart.
  const from = Number(frame.value) - time.first, start = performance.now()
  const tick = () => {
    const now = together ? time.first + (from + ((performance.now() - start) / 1000) * time.rate) % time.frames : all[0]!.at!()
    if (together) for (const side of all) side.seek(now)
    frame.value = `${now}`
    clock = requestAnimationFrame(tick)
  }
  tick()
}

/** Shows what the chosen tab is about, at the frame where the last one was. */
async function arrange() {
  const now = shown, all = seen(), at = Number(frame.value)
  cancelAnimationFrame(clock)
  for (const side of Object.values(sides)) {
    side.node.style.visibility = all.includes(side) ? '' : 'hidden'
    if (!all.includes(side) || now === 'compare') side.run(false)
  }
  bed.classList.toggle('compare', now === 'compare')
  by('split').hidden = now !== 'compare'
  frame.disabled = free
  counters = all.map(({ read }) => read ?? (async () => undefined))
  before = []
  by('busy').textContent = by('rate').textContent = '–'
  await Promise.all(all.map(({ ready }) => ready))
  if (now !== shown || all.some((it) => !Object.values(sides).includes(it))) return
  if (!free) for (const side of all) side.seek(at)
  play(playing)
}

/** What each version needs to start again from its beginning. */
let restart: Partial<Record<Name, () => void>> = {}
/** The tab that waits for the optimized version. */
let wanted: keyof typeof tabs | undefined
function want(name?: keyof typeof tabs) {
  wanted = name
  for (const [it, tab] of Object.entries(tabs)) tab.ariaBusy = `${it === name}`
}
function show(name: keyof typeof tabs) {
  if (name !== 'original' && !versions.optimized.parts) {
    want(name)
    if (!job) practise()
    return
  }
  want()
  if (name === shown) return
  shown = name
  panel()
  // Two state machines are only the same if they start together.
  if (name === 'compare' && free) for (const again of Object.values(restart)) again()
  else if (name !== 'original' && !sides.optimized) restart.optimized?.()
  arrange()
}
for (const name of ['original', 'optimized', 'compare'] as const) tabs[name].onclick = () => show(name)

const split = by('split')
function cut(percent: number) {
  const at = Math.min(100, Math.max(0, percent))
  bed.style.setProperty('--at', `${at}%`)
  split.ariaValueNow = `${Math.round(at)}`
}
split.onpointerdown = (event) => { split.setPointerCapture(event.pointerId); event.preventDefault(); split.focus() }
split.onpointermove = (event) => {
  if (!split.hasPointerCapture(event.pointerId)) return
  const { left, width } = bed.getBoundingClientRect()
  cut(((event.clientX - left) / width) * 100)
}
split.onkeydown = ({ key }) => {
  const step = { ArrowLeft: -2, ArrowRight: 2, Home: -100, End: 100 }[key]
  if (step) cut(Number(split.ariaValueNow) + step)
}
// The hidden half of a state machine feels the same pointer.
for (const type of ['pointerdown', 'pointerup', 'pointermove', 'click']) bed.addEventListener(type, (event) => {
  if (shown !== 'compare' || !free || !event.isTrusted) return
  const target = event.target as Element, other = seen().find(({ node }) => !node.contains(target))
  if (seen().every(({ node }) => !node.contains(target))) return
  const Kind = event.constructor as typeof PointerEvent
  other?.node.querySelector('canvas')?.dispatchEvent(new Kind(type, event as PointerEvent))
}, { capture: true })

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
  const [name, bytes] = others[preview ? (preview.mask & 3 ? 'rive' : 'riveLite') : /\.lottie$/i.test(file.name) ? 'dotLottie' : report.modules & rich ? 'lottie' : 'light']
  tell('original', { parts: [source, ...(preview ? needs : engine)], note: '', other: { name, bytes } })
  const now = player === 'engine' ? engine : players[variant] ?? []
  let html = ''
  let blob: Blob
  if (player === 'css') {
    const { markup } = await import('bloddie/markup')
    html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:0}bloddie-player{display:block;width:100vw;height:100vh}</style>${markup(result, attributes)}`
    blob = new Blob([html], { type: 'text/html' })
  } else if (files.has(src)) blob = files.get(src)!
  else blob = inside(src.split('#')[0]!)
  const ext = html ? '.html' : player === 'engine' ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : player === 'program' ? `.${variant}.bin` : '.bin'
  const after = html || ext === '.json' ? await packed(blob) : blob.size
  const first = result.still ? { src: result.still, bytes: await packed(inside(result.still)) } : undefined
  signal.throwIfAborted()
  const url = URL.createObjectURL(blob)
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
  const readOriginal = preview ? (await import('bloddie/riv')).stats : stats
  const readOptimized = html || player === 'engine' ? stats : (await import('bloddie/optimized')).stats
  signal.throwIfAborted()
  free = !!preview?.build.startsWith('acts')
  restart = {
    original: () => seatPlayer('original', original, readOriginal),
    optimized: () => { if (html) seatSheet(html); else seatPlayer('optimized', url + '#' + ext, readOptimized) },
  }
  frame.disabled = free
  tell('optimized', {
    parts: [['your file', after], ...now],
    note: [html ? 'The optimized version is HTML and CSS. The browser plays it without a player.' : '', explain(result.problem)].filter(Boolean).join(' '),
    first, save: { url, name: file.name.replace(/\.[^.]+$/, '') + ext },
  })
  if (wanted) show(wanted)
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
  want()
  tell('optimized', { note })
}

/** The logo plays from the start, but only who wants to see more of it loads the builder. */
const logo = async () => new File([await (await fetch(patient.src as string)).blob()], 'logo.json')
async function practise() {
  const { signal } = job = new AbortController()
  tell('optimized', {})
  try {
    const file = await logo(), bytes = await file.arrayBuffer()
    if (!signal.aborted) await prepare(file, bytes, signal)
  } catch (error) {
    if (!signal.aborted) none(failure((error as Error).message))
  }
}

async function admit(file: File) {
  job?.abort()
  const { signal } = job = new AbortController()
  seat('optimized')
  restart = {}
  free = false
  versions = { original: {}, optimized: {} }
  shown = 'original'
  want()
  for (const name of ['original', 'optimized'] as const) tell(name, {})
  said.textContent = ''
  const refuse = (why: string) => { none(' '); said.textContent = why }
  if (file.size > 60e6) return refuse('Please choose a file of up to 60 MB.')
  const rive = /\.riv$/i.test(file.name)
  let bytes: ArrayBuffer, read: Read
  try {
    bytes = await file.arrayBuffer()
    if (rive && new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIVE') throw new Error('This is not a Rive file.')
    read = rive ? (await import('bloddie/riv')).stats : stats
    if (signal.aborted) return
  } catch (error) {
    if (!signal.aborted) refuse((error as Error).message)
    return
  }
  by('name').textContent = file.name
  frame.value = '0'
  const node = seatPlayer('original', bytes, read)
  node.addEventListener('ready', event => {
    const { preview } = (event as CustomEvent<{ preview?: Preview }>).detail
    about(event as CustomEvent<AnimationInfo>)
    requestAnimationFrame(() => { if (!signal.aborted) prepare(file, bytes, signal, preview) })
  }, { once: true, signal })
  node.addEventListener('error', () => { if (!versions.original.parts) none(' ') }, { once: true, signal })
  playing = true
  arrange()
}

function about({ detail }: CustomEvent<AnimationInfo>) {
  const { width, height, duration, frameRate, firstFrame, lastFrame, warnings } = detail
  by('info').textContent = `${width} × ${height}, ${duration.toFixed(1)} s, ${Math.round(frameRate)} fps`
  Object.assign(frame, { min: firstFrame, max: lastFrame })
  time = { first: firstFrame, frames: duration * frameRate || 1, rate: frameRate }
  const others = warnings.filter((it) => !/^Image \d+ was skipped/.test(it)), images = warnings.length - others.length
  if (images) others.push(`${images === 1 ? 'an image' : `${images} images`} could not be loaded. Choose a file with the images inside`)
  said.textContent = others.length ? `It plays, but ${others.join(', ')}.` : ''
}

// The first one is in the page already.
tabs.optimized.disabled = tabs.compare.disabled = false
sides.original = seated(patient, stats)
patient.addEventListener('ready', async (event) => {
  about(event as CustomEvent<AnimationInfo>)
  const size = await packed(await logo())
  if (!job) tell('original', { parts: [['your file', size], ...players.engine!] })
}, { once: true })
patient.addEventListener('frame', (event) => { if (document.activeElement !== frame || playing) frame.value = `${(event as CustomEvent<number>).detail}` })
toggle.onclick = () => play(!playing)
frame.oninput = () => { const at = Number(frame.value); play(false); for (const side of seen()) side.seek(at) }
// It says what it would do.
paper.onclick = () => { paper.textContent = bed.classList.toggle('paper') ? 'on black' : 'on white' }

by<HTMLInputElement>('file').onchange = ({ target }) => { const file = (target as HTMLInputElement).files?.[0]; if (file) admit(file) }
addEventListener('dragover', (event) => { event.preventDefault(); bed.classList.add('over') })
addEventListener('dragleave', (event) => { if (!event.relatedTarget) bed.classList.remove('over') })
addEventListener('drop', (event) => {
  event.preventDefault()
  bed.classList.remove('over')
  const file = event.dataTransfer?.files[0]
  if (file) admit(file)
})

let before: ([Stats, number] | undefined)[] = []
setInterval(async () => {
  const reads = counters
  if (document.hidden) return
  const now = await Promise.all(reads.map((read) => read())), time = performance.now()
  if (reads !== counters) return
  const all = now.map((it, i) => {
    const last = before[i]
    if (!it || !last || it.renders <= last[0].renders) return
    const frames = it.renders - last[0].renders
    return { rate: `${Math.round((frames * 1000) / (time - last[1]))}`, busy: ((it.busy - last[0].busy) / frames).toFixed(2) }
  })
  if (all.some(Boolean)) for (const name of ['rate', 'busy'] as const) by(name).textContent = all.map((it) => it?.[name] ?? '–').join(' / ')
  before = now.map((it) => it && [it, time])
}, 1000)
