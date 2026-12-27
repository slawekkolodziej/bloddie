/** Play the local file first. The compiler runs in its own worker after the player is ready. */
import { stats, type AnimationInfo, type Stats } from 'bloddie'
import 'bloddie/element'
import type { Report } from 'bloddie/optimize/browser'
import type { Parts } from '../../scripts/player-sizes.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
let patient = document.querySelector<HTMLElementTagNameMap['bloddie-player']>('bloddie-player')!
const bed = by('bed'), said = by('said'), frame = by<HTMLInputElement>('frame'), toggle = by('toggle'), paper = by('paper')

let counters = stats
let job: AbortController | undefined
let sheet: HTMLIFrameElement | undefined
const actions = by('actions'), swap = by<HTMLButtonElement>('switch'), save = by<HTMLAnchorElement>('save')
const summary = by('summary'), why = by('why'), weights = by('weights'), loads = by<HTMLDetailsElement>('loads')
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`
const attributes = { autoplay: true, loop: true }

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
const total = (parts: Parts) => parts.reduce((sum, [, bytes]) => sum + bytes, 0)

async function build(file: File, original: ArrayBuffer, signal: AbortSignal, preview?: Preview) {
  summary.textContent = 'Bloddie is compiling your file.'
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
  const { players, modules, preview: translator, previewModules, others, zip, rich } = JSON.parse(by('build').dataset.sizes!) as ReturnType<typeof import('../../scripts/player-sizes.ts').playerSizes>
  // The compiler reports drawing modules after the archive has been opened.
  const archive = /\.(lottie|tgs)$/i.test(file.name)
  const engine: Parts = [...players.engine!, ...chosen(modules, report.modules | (archive ? zip : 0))]
  const before: Parts = preview ? [...translator, ...chosen(previewModules, preview.mask), players[preview.build]!.at(-1)!] : engine
  const now = player === 'engine' ? engine : players[variant] ?? []
  let html = ''
  let blob: Blob
  if (player === 'css') {
    const { markup } = await import('bloddie/markup')
    html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:0}bloddie-player{display:block;width:100vw;height:100vh}</style>${markup(result, attributes)}`
    blob = new Blob([html], { type: 'text/html' })
  } else if (files.has(src)) blob = files.get(src)!
  else {
    const [header, body] = src.split('#')[0]!.split(/,(.*)/s)
    blob = new Blob([header!.endsWith(';base64') ? Uint8Array.from(atob(body!), c => c.charCodeAt(0)) : decodeURIComponent(body!)])
  }
  const ext = html ? '.html' : player === 'engine' ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : player === 'program' ? `.${variant}.bin` : '.bin'
  const after = html || ext === '.json' ? (await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob()).size : blob.size
  signal.throwIfAborted()
  const url = URL.createObjectURL(blob)
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
  save.href = url
  save.download = file.name.replace(/\.[^.]+$/, '') + ext
  const [name, bytes] = others[preview ? (preview.mask & 3 ? 'rive' : 'riveLite') : /\.lottie$/i.test(file.name) ? 'dotLottie' : report.modules & rich ? 'lottie' : 'light']
  by('original').textContent = `${kb(archive ? file.size : report.before)} + player (${kb(total(before))} Bloddie or ${kb(bytes)} ${name})`
  by('after').textContent = `${html ? 'HTML and CSS' : 'Animation file'}: ${kb(after)}`
  loads.hidden = !!html
  loads.open = false
  by('player').textContent = `Player: ${kb(total(now))}`
  by('parts').replaceChildren(...now.map(([part, size]) => {
    const row = document.createElement('tr')
    row.append(...[part, kb(size)].map(text => Object.assign(document.createElement('td'), { textContent: text })))
    return row
  }))
  if (html) by('after').textContent += '\nPlayer: not needed'
  summary.textContent = ''
  weights.hidden = false
  why.textContent = explain(result.problem)
  actions.hidden = false
  let showing = false
  swap.textContent = 'Play result'
  swap.onclick = async () => {
    if (!showing && !html && player !== 'engine') await import('bloddie/optimized')
    if (signal.aborted) return
    showing = !showing
    swap.textContent = showing ? 'Play original' : 'Play result'
    if (html && showing) {
      patient.pause()
      patient.style.visibility = 'hidden'
      frame.disabled = true
      sheet = document.createElement('iframe')
      sheet.title = 'CSS animation'
      sheet.sandbox.add('allow-same-origin')
      sheet.srcdoc = html
      bed.append(sheet)
    } else if (html) clearSheet()
    else {
      replacePlayer()
      patient.src = showing ? url + '#' + ext : original
    }
    play(true)
  }
}

async function admit(file: File) {
  job?.abort()
  const { signal } = job = new AbortController()
  clearSheet()
  actions.hidden = true
  swap.onclick = null
  summary.textContent = why.textContent = ''
  weights.hidden = true
  said.textContent = ''
  if (file.size > 60e6) return void (said.textContent = 'Please choose a file of up to 60 MB.')
  const rive = /\.riv$/i.test(file.name)
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
    if (rive && new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIVE') throw new Error('This is not a Rive file.')
    const read = rive ? (await import('bloddie/riv')).stats : stats
    if (signal.aborted) return
    counters = read
    before = undefined
    by('busy').textContent = by('rate').textContent = '–'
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
        if (!signal.aborted) summary.textContent = 'Large files take a while. You can keep watching or choose another file.'
      }, 5000)
      build(file, bytes, signal, preview).catch(error => {
        if (!signal.aborted) summary.textContent = failure(error.message)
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
  if (sheet) for (const animation of sheet.contentDocument?.getAnimations() ?? []) on ? animation.play() : animation.pause()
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
