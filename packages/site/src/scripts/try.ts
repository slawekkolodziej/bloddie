/** Play the local file first. The compiler runs in its own worker after the player is ready. Then the stage has both versions. */
import { stats, type AnimationInfo } from 'bloddie'
import 'bloddie/element'
import type { Report } from 'bloddie/optimize/browser'
import type { Parts } from '../../scripts/player-sizes.ts'
import { players as contenders, type Player } from './players.ts'
import { samples } from '../data/samples.ts'
import type { Machines, Value } from './machines.ts'
import { change, chosen as rival, load, onRival, ready, rivals, suggest, tell as steer, type Show, type Side } from './stage.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
type Tag = HTMLElementTagNameMap['bloddie-player']
// The menu has a player, too, and comes first.
const patient = by<Tag>('patient')
const bed = by('bed'), said = by('said'), save = by<HTMLAnchorElement>('save')
const listen = by<HTMLInputElement>('listen'), score = by<HTMLAnchorElement>('score')

/** Each kind of file has its own player with a worker. Which one draws depends on what came before, and only one is ever seen, so all count. */
const counters = new Set([stats])
async function count() {
  const all = (await Promise.all([...counters].map((it) => it()))).filter((it) => it !== undefined)
  return all.length ? { frames: all.reduce((sum, it) => sum + it.renders, 0), many: 1, busy: all.reduce((sum, it) => sum + it.busy, 0) } : undefined
}
let job: AbortController | undefined
const total = (parts: Parts) => parts.reduce((sum, [, bytes]) => sum + bytes, 0)
/** Whether a player can open a file as it is. Only dotlottie-web reads the archive. */
const opens = ({ name }: Player, file: string) => !/\.lottie$/i.test(file) || name.startsWith('dotlottie')
/** Those that can show a file, and for a state machine in an archive only those that know what that is. */
const rivalsFor = (name: string, acts = false) => contenders[/\.riv$/i.test(name) ? 'rive' : 'lottie'].filter((it) => !it.ours && (!acts || opens(it, name)))
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`
const attributes = { autoplay: true, loop: true }
/** The state machine that the visitor has chosen, or empty for none. Without a choice, it is as the file says. */
let acting: string | undefined
/** The file is not as the visitor has it: it begins in another state. */
let moved = false
/** The state machine that plays, and the one that the numbers on the page are about. Another state of it changes none of them. */
let acts = '', counted: string | undefined
/** What the player said about the file with each of its state machines. The next state needs not wait for it. */
let known = new Map<string, Preview | undefined>()
/** The address of the optimized file that one can download. */
let kept = ''
function keep(url = '') {
  URL.revokeObjectURL(kept)
  kept = url
}
const asked = () => ({ ...(acting !== undefined && { 'state-machine': acting || 'false' }), ...(listen.checked && { sound: '' }) })
const { players, modules, preview: translator, previewModules, zip, sound: soundModule, rich } = JSON.parse(by('build').dataset.sizes!) as ReturnType<typeof import('../../scripts/player-sizes.ts').playerSizes>

/** The file as a visitor would get it, with all that it takes to play it. */
interface Version { parts?: Parts; note?: string; /** What the build has made of it. */ became?: string; first?: { src: string; bytes: number }; save?: { url: string; name: string } }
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

/** Bytes of what a player gets that cannot open the file as it is, if that is another one. */
let loose: number | undefined

function line(name: string, kind: string, ...cells: (string | Node)[]) {
  const row = document.createElement('tr')
  row.className = kind
  row.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: name }), ...cells.map((it) => { const cell = document.createElement('td'); cell.append(it); return cell }))
  return row
}

function panel() {
  const { original: { parts: before, note = '' }, optimized: { parts: after, note: more = '', became, first, save: file } } = versions, others = rivals()
  by('became').querySelector('em')!.textContent = became ?? 'not known yet'
  by('became').classList.toggle('known', !!became)
  // Below what is still to come it would only be pushed down.
  by('sizes').hidden = by('use').hidden = !before
  by('parts').replaceChildren(...(before ? rows(before, after) : []).map(([name, was, is, kind]) => {
    const text = was ? kb(was) : '–', next = after && (is ? kb(is) : '–')
    return line(name, kind, next && next !== text && was ? Object.assign(document.createElement('del'), { textContent: text }) : text, next ?? '')
  }))
  const share = before && after ? total(after) / total(before) : 1
  by('share').textContent = share < 0.995 ? `${Math.max(1, Math.round(share * 100))}% of the base${total(after!) < before![0]![1] ? ',\nless than your file alone' : ''}` : ''
  by('note').textContent = [more, note].filter(Boolean).join('\n').trim()
  by('versus').hidden = !others.length || !before
  if (before) by('versus').querySelector('tbody')!.replaceChildren(...others.map((it) => {
    const whole = (loose === undefined || opens(it, '.lottie') ? before[0]![1] : loose) + it.load, times = whole / total(after ?? before)
    const row = line(it.title, it === rival() ? 'chosen' : '', kb(whole), `${times.toFixed(times < 9.95 ? 1 : 0)}×`)
    row.querySelector('th')!.append(Object.assign(document.createElement('small'), { textContent: it.note }))
    return row
  }))
  by('first').hidden = !first
  if (first) {
    by('first').querySelector('img')!.src = first.src
    by('first').querySelector('span')!.textContent = kb(first.bytes)
  }
  save.hidden = !file
  if (file) Object.assign(save, { href: file.url, download: file.name })
}
onRival(panel)

/** Where the file begins, how many frames it has after that, and how many of them pass in a second. */
let time = { first: 0, frames: 1, rate: 60 }
/** What the stage has now. */
let show: Show

function seated(node: Tag): Side {
  let now = 0
  node.addEventListener('frame', (event) => { now = (event as CustomEvent<number>).detail })
  return {
    node,
    ready: new Promise((done, lost) => {
      node.addEventListener('ready', done, { once: true })
      node.addEventListener('error', (event) => lost((event as CustomEvent<Error>).detail), { once: true })
    }),
    read: count,
    seek: (part) => node.player?.seek(time.first + part * time.frames),
    run: (on) => on ? node.play() : node.pause(),
    at: () => (now - time.first) / time.frames,
    set: (name, value) => value === undefined ? node.player?.stateMachineFireEvent(name) : node.player?.stateMachineSetInput(name, value),
  }
}
const blank = patient.cloneNode(false) as Tag
for (const name of ['src', 'width', 'height', 'autoplay', 'id']) blank.removeAttribute(name)

/** A worker owns its canvas for life, so each player has a new one. */
function seatedNew(id: 'patient' | 'result', src: string | ArrayBuffer) {
  const node = blank.cloneNode(false) as Tag
  node.id = id
  node.addEventListener('error', (event) => { said.textContent = `No luck: ${(event as CustomEvent<Error>).detail.message}` })
  for (const [name, value] of Object.entries(asked())) node.setAttribute(name, value)
  hear(node)
  node.src = src
  return seated(node)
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
  if (/sound/.test(text)) return 'the build could not include a sound'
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
    const detail = /sound/.test(why) ? reasonFor(why) : /looks different|not valid/.test(why) ? 'the result might look different' :
      /mask|matte|blend|effect|shadow|blur|soft edges|style|moves pixels|image|SVG|font|text|letters/.test(why)
        ? 'only the full player can draw this file' : reasonFor(why)
    return `Bloddie kept the Lottie file because ${detail}.`
  })
  return [...new Set(lines)].join(' ')
}

type Preview = { build: string; mask: number }
const chosen = <T>(all: readonly T[], mask: number) => all.filter((_, i) => mask & (1 << i))

async function build(file: File, original: ArrayBuffer, signal: AbortSignal, progress: (share: number) => void, preview?: Preview) {
  // Packed files already are what gets sent.
  const archive = /\.(lottie|tgs)$/i.test(file.name)
  const source = ['your file', archive ? file.size : await packed(file)] as const
  const needs = preview ? [...translator, ...chosen(previewModules, preview.mask), players[preview.build]!.at(-1)!] : [...players.engine!, ...chosen(modules, archive ? zip : 0)]
  signal.throwIfAborted()
  const again = moved && counted === acts
  if (!versions.original.parts) tell('original', { parts: [source, ...needs] })
  const { optimize } = await import('bloddie/optimize/browser')
  let report!: Report
  const files = new Map<string, Blob>()
  const result = await optimize(original, {
    attributes: { ...attributes, ...asked() }, signal, seconds: 120, progress, report: value => { report = value },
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
  heard(report.sounds)
  const { player } = result
  const [src = '', sound] = result.src.split('#sound=')
  const audio = sound && files.get(sound)
  const variant = player === 'compiled' ? report.build! : /\.((?:acts|reel)-[\w-]+)\.bin$/.exec(src)?.[1] ?? player
  const engine: Parts = [...players.engine!, ...chosen(modules, report.modules | (archive ? zip : 0) | (result.sound ? soundModule : 0))]
  if (!again) tell('original', { parts: [source, ...(preview ? needs : engine)], note: '' })
  // The small one of lottie-web has no effects and expressions.
  if (!preview && !archive) suggest(report.modules & rich ? 'lottie-svg' : 'lottie-light')
  const now = player === 'engine' ? engine : players[variant + (audio ? '-sound' : '')] ?? []
  let html = ''
  let blob: Blob
  if (player === 'css') {
    const { markup } = await import('bloddie/markup')
    html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:0}bloddie-player{display:block;width:100vw;height:100vh}</style>${markup(result, attributes)}`
    blob = new Blob([html], { type: 'text/html' })
  } else if (files.has(src.split('#')[0]!)) blob = files.get(src.split('#')[0]!)!
  else blob = inside(src.split('#')[0]!)
  const ext = html ? '.html' : player === 'engine' ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : `.${variant}.bin`
  const after = html || ext === '.json' ? await packed(blob) : blob.size
  const first = result.still ? { src: result.still, bytes: await packed(inside(result.still)) } : undefined
  signal.throwIfAborted()
  const url = URL.createObjectURL(blob)
  let suffix = ''
  if (audio) {
    const address = URL.createObjectURL(audio)
    signal.addEventListener('abort', () => URL.revokeObjectURL(address), { once: true })
    suffix = '#sound=' + address
    score.href = address
    score.download = sound!
    score.hidden = false
  }
  if (moved) signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
  else keep(url)
  if (!html && player !== 'engine') counters.add((await import('bloddie/optimized')).stats)
  signal.throwIfAborted()
  show.free ||= !!preview?.build.startsWith('acts')
  counted = acts
  if (!again) tell('optimized', {
    became: html ? 'pure css' : player === 'engine' ? 'original' : 'compiled',
    parts: [['your file', after], ...now, ...(audio ? [['sound', audio.size] as const] : [])],
    note: [html ? 'The optimized version is HTML and CSS. The browser plays it without a player.' : '', explain(result.problem)].filter(Boolean).join(' '),
    first, save: moved ? undefined : { url, name: file.name.replace(/\.[^.]+$/, '') + ext },
  })
  ready(() => html ? sheet(html) : seatedNew('result', url + '#' + ext + suffix))
}

function prepare(file: File, bytes: ArrayBuffer, signal: AbortSignal, preview?: Preview) {
  const bar = by('compiling')
  const progress = (share: number) => {
    if (signal.aborted) return
    const percent = Math.round(share * 100)
    bar.style.setProperty('--share', String(share))
    bar.setAttribute('aria-valuenow', String(percent))
    bar.querySelector('span')!.textContent = `Optimizing… ${percent}%`
  }
  progress(0)
  bar.hidden = false
  const timer = setTimeout(() => bar.classList.add('show'), 5000)
  const hide = () => {
    clearTimeout(timer)
    bar.hidden = true
    bar.classList.remove('show')
  }
  signal.addEventListener('abort', hide, { once: true })
  return build(file, bytes, signal, progress, preview).catch((error) => {
    if (!signal.aborted) none(failure(error.message))
  }).finally(() => {
    signal.removeEventListener('abort', hide)
    if (!signal.aborted) hide()
  })
}

/** There will be no optimized version. */
function none(note: string) {
  counted = undefined
  versions.optimized = {}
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


/** The machines of the file that plays, and what the visitor has chosen of them. */
let machines: Machines | undefined
interface Pick { machine: string; layer?: number; state?: string }
const which = by<HTMLSelectElement>('machine'), goto = by<HTMLSelectElement>('goto')

/** Everything that one can choose is in the file. */
function offer(file: File, { machine, layer: on, state: now }: Pick, values?: ReadonlyMap<string, Value>) {
  by('acts').hidden = !machines
  if (!machines) return
  which.replaceChildren(...['', ...machines.names].map((name) => new Option(name || 'none', name, false, name === machine)))
  which.onchange = () => admit(file, { machine: which.value })
  const layers = machine ? machines.layers(machine) : []
  goto.parentElement!.hidden = !layers.length
  goto.replaceChildren(...layers.flatMap(({ id, states, initial }, layer) => {
    // Nobody can stay in those that Rive's editor adds.
    const all = states.filter(({ says, global, final }) => !says || !(global || final || says === 'entry')).map(({ name }) => new Option(name, `${layer} ${name}`, false, layers.length === 1 ? name === (now ?? initial) : layer === on && name === now))
    if (layers.length === 1) return all
    const group = Object.assign(document.createElement('optgroup'), { label: id })
    group.append(...all)
    return group
  }))
  // Its layers are all somewhere, or it has not said yet where it is.
  if (now === undefined && (layers.length > 1 || layers[0]?.layer)) goto.prepend(new Option('choose one', '', true, true))
  goto.onchange = () => { const [, layer, state] = /^(\d+) (.*)$/s.exec(goto.value)!; void admit(file, { machine, layer: Number(layer), state }) }
  by('inputs').replaceChildren(...(layers[0]?.inputs ?? []).map(({ name, type, value }) => {
    if (type === 'Event') return Object.assign(document.createElement('button'), { type: 'button', className: 'push quiet', textContent: name, onclick: () => steer(name) })
    const input = document.createElement('input'), label = document.createElement('label'), is = values?.get(name) ?? value!
    Object.assign(input, { type: { Boolean: 'checkbox', Numeric: 'number' }[type as string] ?? 'text', name, step: 'any' })
    enter(input, is)
    input.onchange = () => steer(name, type === 'Boolean' ? input.checked : type === 'Numeric' ? input.valueAsNumber || 0 : input.value)
    label.append(name, input)
    return label
  }))
}
const enter = (input: HTMLInputElement, value: Value) => { if (typeof value === 'boolean') input.checked = value; else input.value = `${value}` }

/** The pointer and time change a machine, too. */
function hear(node: Tag) {
  const on = <T>(name: string, call: (detail: T) => void) => node.addEventListener(`stateMachine${name}`, (event) => { if (node.style.visibility !== 'hidden') call((event as CustomEvent<T>).detail) })
  // The states of several layers can have the same name, so nobody knows which one it was.
  on<{ state: string }>('StateEntered', ({ state }) => { const it = goto.querySelector('optgroup') ? undefined : [...goto.options].find(({ value }) => value === `0 ${state}`); if (it) it.selected = true })
  for (const type of ['Boolean', 'Numeric', 'String']) on<{ inputName: string; newValue: Value }>(`${type}InputValueChange`, ({ inputName, newValue }) => {
    const input = [...by('inputs').querySelectorAll('input')].find(({ name }) => name === inputName)
    if (input && input !== document.activeElement) enter(input, newValue)
  })
}

/** Whether the file has sounds. Nobody knows before it was read. */
function heard(has?: boolean) {
  const [none, choice] = by('heard').children as unknown as [HTMLElement, HTMLElement]
  none.textContent = has === undefined ? '–' : 'none'
  none.hidden = !!has
  choice.hidden = !has
}

let admitted: File | undefined
/** `pick`: the same file with another state machine, or in another state. */
async function admit(file: File, pick?: Pick) {
  job?.abort()
  score.hidden = true
  // The same file again, with its sound or without.
  if (file !== admitted) {
    heard()
    listen.checked = false
  }
  admitted = file
  listen.onchange = () => void admit(file, pick)
  const { signal } = job = new AbortController()
  acting = pick?.machine
  moved = pick?.state !== undefined
  // With the same file, all that is on the page stays until there is something else to say.
  if (!moved) {
    keep()
    delete versions.optimized.save
  }
  if (!pick) {
    versions = { original: {}, optimized: {} }
    machines = counted = undefined
    known = new Map()
    by('acts').hidden = true
    panel()
    said.textContent = ''
  }
  const refuse = (why: string) => { none(' '); said.textContent = why }
  if (file.size > 60e6) return refuse('Please choose a file of up to 60 MB.')
  const rive = /\.riv$/i.test(file.name)
  let bytes: ArrayBuffer, plain: Blob, machine = pick?.machine ?? '', other: Blob | undefined
  const archive = /\.lottie$/i.test(file.name)
  try {
    if (!pick) loose = undefined
    bytes = await file.arrayBuffer()
    if (rive && new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIVE') throw new Error('This is not a Rive file.')
    if (rive) counters.add((await import('bloddie/riv')).stats)
    if (rive || archive) {
      const { machinesIn, animationIn } = await import('./machines.ts')
      // Whatever is wrong with them, the file may still play.
      if (!pick) machines = await machinesIn(bytes, rive).catch(() => undefined)
      if (signal.aborted) return
      machine = pick?.machine ?? machines?.starts ?? ''
      const copy = pick?.state === undefined ? undefined : machines!.copy(machine, pick.layer!, pick.state)
      if (copy) bytes = copy.bytes
      offer(file, { ...pick, machine }, copy?.values)
      if (archive && !machine) other = await animationIn(bytes).catch(() => undefined)
      const size = other && await packed(other)
      if (signal.aborted) return
      loose = size
    }
    // A sticker of Telegram is JSON with gzip, which only we open.
    plain = /\.tgs$/i.test(file.name) ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : new Blob([bytes])
    if (signal.aborted) return
  } catch (error) {
    if (!signal.aborted) refuse((error as Error).message)
    return
  }
  acts = machine
  by('name').textContent = file.name
  if (!moved) recipe(file.name)
  // The file stays here: the other players get an address that only this browser knows.
  const addressOf = (blob: Blob, type = 'application/json') => {
    const url = URL.createObjectURL(new Blob([blob], { type }))
    signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
    return url
  }
  const address = addressOf(plain, rive ? 'application/octet-stream' : archive ? 'application/zip' : undefined), second = other && addressOf(other)
  // A file that begins without a choice has the machine it names itself, and the page says so in the same way.
  let begun = known.has(machine)
  show = {
    original() {
      const side = seatedNew('patient', bytes)
      side.node.addEventListener('ready', (event) => {
        about(event as CustomEvent<AnimationInfo>)
        if (begun) return
        begun = true
        const { preview } = (event as CustomEvent<{ preview?: Preview }>).detail
        known.set(machine, preview)
        requestAnimationFrame(() => { if (!signal.aborted) prepare(file, bytes, signal, preview) })
      }, { once: true, signal })
      side.node.addEventListener('error', () => { if (!begun) none(' ') }, { once: true, signal })
      return side
    },
    films: (it) => [{ name: file.name, file: second && !opens(it, file.name) ? second : address, tag: '', machine }], many: 1, free: !!machine,
    rivals: rivalsFor(file.name, !!machine).filter((it) => second || opens(it, file.name)),
  }
  if (!pick) return load(show, true)
  change(show, begun)
  if (!moved) panel()
  if (begun) void prepare(file, bytes, signal, known.get(machine))
}

/** What one writes to have the same on a page. */
function recipe(name: string) {
  const plain = /^[\w.@-]+$/.test(name) ? name : `animation${name.slice(name.lastIndexOf('.')).toLowerCase()}`
  const machine = acting === undefined || acting === machines?.starts ? '' : ` state-machine="${acting || 'false'}"`
  by('recipe').textContent = `<bloddie-player src="./${plain}"${machine}\n  autoplay loop${listen.checked ? ' sound' : ''}></bloddie-player>`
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
show = { original: () => seated(patient), prepare: practise, films: () => [{ name: 'logo', file: patient.src as string, tag: '' }], many: 1, rivals: rivalsFor('logo.json') }
load(show)

by<HTMLInputElement>('file').onchange = ({ target }) => { const file = (target as HTMLInputElement).files?.[0]; if (file) admit(file) }
// Whoever comes from the front page has a file, or has chosen one of ours.
async function arrive() {
  const wanted = location.hash.slice(1), one = samples[wanted as keyof typeof samples] as { file: string } | undefined
  if (wanted === 'mine') {
    const file = await (await import('./carry.ts')).take().catch(() => undefined)
    // Loading the page again would find nothing.
    history.replaceState(null, '', location.pathname)
    if (file) await admit(file)
  } else if (one) {
    const answer = await fetch(new URL(`samples/${one.file}`, location.href))
    if (answer.ok) await admit(new File([await answer.blob()], one.file))
  }
}
addEventListener('hashchange', arrive)
void arrive()
addEventListener('dragover', (event) => { event.preventDefault(); bed.classList.add('over') })
addEventListener('dragleave', (event) => { if (!event.relatedTarget) bed.classList.remove('over') })
addEventListener('drop', (event) => {
  event.preventDefault()
  bed.classList.remove('over')
  const file = event.dataTransfer?.files[0]
  if (file) admit(file)
})
