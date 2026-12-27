/** Play the local file first. The compiler runs in its own worker after the player is ready. */
import { stats, type AnimationInfo, type Stats } from 'bloddie'
import 'bloddie/element'
import type { Report } from 'bloddie/optimize/browser'
import type { Parts } from '../../scripts/player-sizes.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
let patient = document.querySelector<HTMLElementTagNameMap['bloddie-player']>('bloddie-player')!
const bed = by('bed'), said = by('said'), frame = by<HTMLInputElement>('frame'), toggle = by('toggle'), paper = by('paper')

let counters: () => Promise<Stats | undefined> = stats
let job: AbortController | undefined
let sheet: HTMLIFrameElement | undefined
const tabs = { original: by<HTMLButtonElement>('original'), optimized: by<HTMLButtonElement>('optimized') }, save = by<HTMLAnchorElement>('save')
const total = (parts: Parts) => parts.reduce((sum, [, bytes]) => sum + bytes, 0)
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`
const attributes = { autoplay: true, loop: true }
const { players, modules, preview: translator, previewModules, others, zip, rich } = JSON.parse(by('build').dataset.sizes!) as ReturnType<typeof import('../../scripts/player-sizes.ts').playerSizes>

/** The file as a visitor would get it, with all that it takes to play it. */
interface Version { parts?: Parts; note?: string; first?: { src: string; bytes: number }; save?: { url: string; name: string }; play?: () => unknown }
type Name = keyof typeof tabs
let versions: Record<Name, Version> = { original: {}, optimized: {} }
let shown: Name = 'original'

function tell(name: Name, version: Version) {
  Object.assign(versions[name], version)
  tabs[name].querySelector('small')!.textContent = version.parts ? kb(total(version.parts)) : name === 'optimized' && !version.note ? 'preparing' : ''
  if (name === 'optimized') tabs.optimized.disabled = !version.parts && !version.note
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
  const { original: { parts: before, note = '' }, optimized: { parts: after, note: more = '', first, save: file } } = versions
  for (const name of ['original', 'optimized'] as const) tabs[name].ariaPressed = `${name === shown}`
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
  by('share').textContent = share < 0.995 ? `${Math.max(1, Math.round(share * 100))}% of the original${total(after!) < before![0]![1] ? ',\nand less than your file alone' : ''}` : ''
  by('note').textContent = [more, note].filter(Boolean).join('\n')
  by('first').hidden = !first
  if (first) {
    by('first').querySelector('img')!.src = first.src
    by('first').querySelector('span')!.textContent = kb(first.bytes)
  }
  save.hidden = !file
  if (file) Object.assign(save, { href: file.url, download: file.name })
}

/** From here on, by what this gives. CSS has nobody to ask. */
function count(read: () => Promise<Stats | undefined> = async () => undefined) {
  counters = read
  before = undefined
  by('busy').textContent = by('rate').textContent = '–'
}

function show(name: Name) {
  if (name === shown) return
  shown = name
  panel()
  count()
  versions[name].play?.()
}
for (const name of ['original', 'optimized'] as const) tabs[name].onclick = () => show(name)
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

// A worker owns its canvas for life. Give each new player a fresh canvas.
function replacePlayer() {
  const next = patient.cloneNode(false) as typeof patient
  for (const name of ['src', 'width', 'height']) next.removeAttribute(name)
  patient.replaceWith(next)
  patient = next
  listen(next)
}

function clearSheet() {
  sheet?.remove()
  sheet = undefined
  patient.style.visibility = ''
  frame.disabled = false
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
  tell('original', { parts: [source, ...(preview ? needs : engine)], note: `For comparison, the ${name} player is ${kb(bytes)}.` })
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
  const swap = (src: string | ArrayBuffer) => {
    clearSheet()
    replacePlayer()
    patient.src = src
    play(true)
  }
  versions.original.play = async () => {
    const read = preview ? (await import('bloddie/riv')).stats : stats
    if (signal.aborted || shown !== 'original') return
    count(read)
    swap(original)
  }
  tell('optimized', {
    parts: [['your file', after], ...now],
    note: [html ? 'The optimized version is HTML and CSS. The browser plays it without a player.' : '', explain(result.problem)].filter(Boolean).join(' '),
    first, save: { url, name: file.name.replace(/\.[^.]+$/, '') + ext },
    async play() {
      if (!html) {
        const read = player === 'engine' ? stats : (await import('bloddie/optimized')).stats
        if (signal.aborted || shown !== 'optimized') return
        count(read)
        swap(url + '#' + ext)
        return
      }
      patient.pause()
      patient.style.visibility = 'hidden'
      frame.disabled = true
      sheet = document.createElement('iframe')
      sheet.title = 'CSS animation'
      sheet.sandbox.add('allow-same-origin')
      sheet.srcdoc = html
      sheet.onload = () => play(playing)
      bed.append(sheet)
      play(true)
    },
  })
}

async function admit(file: File) {
  job?.abort()
  const { signal } = job = new AbortController()
  clearSheet()
  versions = { original: {}, optimized: {} }
  shown = 'original'
  for (const name of ['original', 'optimized'] as const) tell(name, {})
  said.textContent = ''
  if (file.size > 60e6) return void (said.textContent = 'Please choose a file of up to 60 MB.')
  const rive = /\.riv$/i.test(file.name)
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
    if (rive && new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIVE') throw new Error('This is not a Rive file.')
    const read = rive ? (await import('bloddie/riv')).stats : stats
    if (signal.aborted) return
    count(read)
  } catch (error) {
    if (!signal.aborted) said.textContent = (error as Error).message
    return
  }
  by('name').textContent = file.name
  replacePlayer()
  patient.addEventListener('ready', event => {
    const { preview } = (event as CustomEvent<{ preview?: Preview }>).detail
    requestAnimationFrame(() => {
      if (signal.aborted) return
      const timer = setTimeout(() => {
        if (!signal.aborted) tell('original', { note: 'Large files take a while. You can keep watching or choose another file.' })
      }, 5000)
      build(file, bytes, signal, preview).catch(error => {
        if (!signal.aborted) tell('optimized', { note: failure(error.message) })
      }).finally(() => clearTimeout(timer))
    })
  }, { once: true, signal })
  patient.src = bytes
  play(true)
}
let playing = true
const play = (on: boolean) => {
  playing = on
  toggle.textContent = on ? 'pause' : 'play'
  // While it loads, its onload does this.
  if (sheet) for (const animation of sheet.contentDocument?.readyState === 'complete' ? sheet.contentDocument.getAnimations() : []) on ? animation.play() : animation.pause()
  else if (on) patient.play()
  else patient.pause()
}

function listen(element: typeof patient) {
  element.addEventListener('ready', (event) => {
    const { width, height, duration, frameRate, firstFrame, lastFrame, warnings } = (event as CustomEvent<AnimationInfo>).detail
    by('info').textContent = `${width} × ${height}, ${duration.toFixed(1)} s, ${Math.round(frameRate)} fps`
    Object.assign(frame, { min: firstFrame, max: lastFrame })
    const others = warnings.filter((it) => !/^Image \d+ was skipped/.test(it)), images = warnings.length - others.length
    if (images) others.push(`${images === 1 ? 'an image' : `${images} images`} could not be loaded. Choose a file with the images inside`)
    said.textContent = others.length ? `It plays, but ${others.join(', ')}.` : ''
  })
  element.addEventListener('error', (event) => { said.textContent = `No luck: ${(event as CustomEvent<Error>).detail.message}` })
  element.addEventListener('frame', (event) => { if (document.activeElement !== frame || playing) frame.value = `${(event as CustomEvent<number>).detail}` })
}
listen(patient)
toggle.onclick = () => play(!playing)
frame.oninput = () => { play(false); patient.player?.seek(Number(frame.value)) }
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

let before: [Stats, number] | undefined
setInterval(async () => {
  const read = counters
  const now = document.hidden ? undefined : await read(), time = performance.now()
  if (read !== counters) return
  if (!now) return
  if (before && now.renders > before[0].renders) {
    const frames = now.renders - before[0].renders
    by('rate').textContent = `${Math.round((frames * 1000) / (time - before[1]))}`
    by('busy').textContent = ((now.busy - before[0].busy) / frames).toFixed(2)
  }
  before = [now, time]
}, 1000)
