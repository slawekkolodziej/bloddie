/** What a Lottie file can become without the engine: a picture, elements that CSS moves, or a file for packages/tiny. Knows nothing about bundlers. */
import { createHash } from 'node:crypto'
import { soundtrack } from './score.ts'
import { tracking } from './progress.ts'
import type { Elements } from './elements.ts'
import type { Named } from '../../tiny/parts.ts'
import { lettered, type Lettered } from './letters.ts'
import { letter, type FontFile, type FontUse } from './letter.ts'

/** Those of blood/precompile. */
export interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  bc_open(ptr: number, len: number): bigint
  bc_sound(ptr: number, len: number, name: number, size: number, out: number, words: number): number
  bc_flac(ptr: number, len: number, out: number, size: number): number
  bc_problem(h: bigint): number
  bc_info(h: bigint, out: number, n: number): number
  bc_sources(h: bigint): number
  bc_markers(h: bigint): number
  bc_image(h: bigint, index: number, ptr: number, len: number): number
  bc_picture(h: bigint, frame: number): number
  bc_sheets(h: bigint, name: number, nameLen: number, first: number, last: number): number
  bc_film(h: bigint, slots: number): number
  bc_slots(h: bigint): number
  bc_tints(h: bigint): number
  bc_acts(h: bigint, src: number, srcLen: number, name: number, nameLen: number): number
  bc_image_file(h: bigint, index: number): number
  bc_paint(ptr: number, len: number, kind: number, numbers: number, count: number): number
  bc_theme(h: bigint, name: number, len: number): number
  bc_listing(h: bigint): number
  bc_fonts(h: bigint): number
  bc_enclosed(h: bigint, index: number): number
  bc_packed(h: bigint, ptr: number, len: number): number
  bc_card(h: bigint, ptr: number, len: number, unpacked: number, unpackedLen: number): number
  bc_pick(h: bigint, cards: number, cardsLen: number): number
  bc_used(h: bigint): number
  bc_font(h: bigint, index: number, which: number, name: number, nameLen: number, ptr: number, len: number, unpacked: number, unpackedLen: number): number
  bc_terms(h: bigint): number
  bc_letters(h: bigint, ptr: number, len: number): number
  bc_astray(h: bigint, ptr: number, len: number): number
  bc_out(h: bigint, ptr: number, len: number): number
}

export interface ConvertOptions {
  progress?: (share: number, detail: string) => void
  /** Font files to choose from for text without outlines; see fonts.ts. */
  fonts?: FontFile[]
  /** Reads those. */
  read?: (path: string) => Uint8Array
  /** Megabytes that the compiler may take. A file that needs more fails. */
  most?: number
  /** Finds the images and fonts that the file only refers to. */
  load?: (path: string) => Promise<Uint8Array | undefined> | Uint8Array | undefined
  /** Makes a copy of an image with other colors, for effects on it. Without it such a file is not compiled. */
  paint?: Paint
  /**
   * The frame to make a picture of, for before the engine is there. `'first'` is the one it starts with, or for
   * a loop that starts empty one from its middle.
   */
  still?: Moment
  /** Also as elements that only CSS moves: these frames, or all if it is empty. */
  elements?: readonly number[]
  /** Also as a file for packages/tiny, or with `'listing'` as text that says what would be in that. */
  film?: boolean | 'listing'
  /** Keep a score and the sounds it uses beside the picture. */
  sound?: boolean
  /** Colors in slots can change in that file. */
  slots?: boolean
  /** A number that the file has to have for a player to take it, see `FORMAT` in packages/tiny/format.ts. Files of a build come with their player. */
  format?: number
  /** The theme that everything has, if not the one that the file starts with. */
  theme?: string
  /**
   * For a .riv file: the state machine with this name instead of the one that it begins with, or none.
   * For a .lottie file: follow the manifest by default. `''` also accepts the first listed machine, `false` disables it.
   */
  machine?: string | false
  /** For a .riv file: use this artboard instead of the first. */
  artboard?: string
  /** With `film`: also the animation itself with the letters that it takes from fonts. */
  letters?: boolean
}

/** What an effect does to colors, for `bc_paint`: which kind it is, and its numbers. */
export type Step = [kind: number, ...numbers: number[]]
export type Paint = (image: Uint8Array, steps: Step[]) => Promise<Uint8Array | undefined>

/** Which colors a compiled file has: those of a theme, if not of the one it starts with, and whether scripts can change them. And of a .riv file, which state machine. */
export type Colors = Pick<ConvertOptions, 'theme' | 'slots' | 'machine' | 'sound'>

/** `loop`: it repeats and does not have to start where it starts. */
export interface Moment {
  frame: number | 'first'
  loop?: boolean
  /** The first and last frame it plays, if not all, and whether it starts at the last. */
  segment?: readonly [number, number]
  backwards?: boolean
}

/** A frame as a picture that needs no engine. */
export interface Still {
  /** Empty when there is nothing to see in it. */
  svg: string
  frame: number
}

export interface Sheets extends Elements {
  /** How many elements there are. */
  count: number
  /** What they cover together, in times of the picture. Browsers keep the pixels of each. */
  area: number
  first: number
  last: number
  /** Frames in a second. */
  rate: number
  /** Slots that are more than plain colors, which a stylesheet cannot change, and those that it can. */
  stiff?: Film['stiff']
}

/** A file for packages/tiny. */
export interface Film {
  score?: Uint8Array
  audio?: { before: number; after: number }
  /** To be packed with raw deflate. */
  data: Uint8Array
  /** How often it has what, and how far off it is at worst, where 1 is the most that is allowed. */
  facts: Record<string, number>
  /** Why its state machine is not in it, if one was asked for: only the engine can run that one. */
  unacted?: string
  /** Slots and themes that change more than colors, and so stay as they are. Only if they were asked for. */
  stiff?: { slots: string[]; themes: string[]; /** The slots that can change. */ colors: string[] }
}

/** With `program`, a file for packages/rive. Its facts are those of a film, as far as they matter. */
export interface Riv {
  acts: boolean
  watermark?: boolean
  warning?: string
  program?: Film
  problem?: string
}

export interface Converted {
  still: Still | undefined
  /** Why there is no still, if one was asked for. */
  stillProblem: string | undefined
  elements: Sheets | undefined
  /** Why there are none, if they were asked for. */
  elementsProblem: string | undefined
  film: Film | undefined
  /** Why there is none, if it was asked for. */
  filmProblem: string | undefined
  /** What its text takes from `fonts`, or lacks. Nothing if it has none that needs any. */
  fonts: FontUse[] | undefined
  /** Whether it has slots. Without the engine they keep their values. */
  slots: boolean
  /** Whether anything in it sounds. */
  sounds: boolean
  lettered: Lettered | undefined
  /** For a .riv file: whether a state machine controls it, and what packages/rive plays of it, if that was asked for, or why it cannot. */
  riv?: Riv
  /** Bits of the engine's modules that it takes to draw it. */
  modules: number
  width: number
  height: number
  frameRate: number
  firstFrame: number
  lastFrame: number
}

const problems: Record<string, string> = { '-2': 'it is not a Lottie file', '-4': 'it is too large or too deeply nested' }

/** More than any file of the corpus needs. Without a limit a build could take all of the memory, and be killed. */
const MOST = 2048
const PAGES = 16

/** A compiler of its own, which leaves nothing behind when it traps, and whose memory is freed as a whole. */
export function instance(precompile: WebAssembly.Module, most = MOST, report?: ConvertOptions['progress']) {
  const memory = new WebAssembly.Memory({ initial: 2 * PAGES, maximum: most * PAGES })
  return new WebAssembly.Instance(precompile, { env: { memory, progress: tracking(report) } }).exports
}

export function start(precompile: WebAssembly.Module, most = MOST, progress?: ConvertOptions['progress']) {
  const x = instance(precompile, most, progress) as unknown as Exports
  const put = (data: Uint8Array): [ptr: number, len: number] => {
    const ptr = x.blood_alloc(data.length || 1, 16) >>> 0
    if (!ptr) throw new Error('out of memory')
    new Uint8Array(x.memory.buffer).set(data, ptr)
    return [ptr, data.length]
  }
  /** The answer of the last call. */
  const bytes = (h: bigint) => {
    const [ptr, length] = put(new Uint8Array(x.bc_out(h, 0, 0)))
    x.bc_out(h, ptr, length)
    return new Uint8Array(x.memory.buffer, ptr, length)
  }
  return { x, put, bytes, text: (h: bigint) => new TextDecoder().decode(bytes(h)) }
}

/** Reads the lines of blood/precompile/slots.blood. */
function slotsIn(text: string) {
  const named: Named = { slots: {}, wear: {} }
  const stiff = { slots: [] as string[], themes: [] as string[] }
  const color = (text: string) => text.split(',').map(Number) as [number, number, number]
  for (const [what, name, ...rest] of text.split('\n').slice(0, -1).map((line) => line.split('\t') as [string, string, string, string])) {
    if (what === 'slot') named.slots[name] = [color(rest[0]), ...(rest[1] ? rest[1].split(',').map(Number) : [])]
    else if (what === 'theme') named.wear[name] = {}
    else if (what === 'wear') named.wear[name]![rest[0]] = color(rest[1])
    else if (what === 'initial') named.theme = name
    else stiff[what === 'lost' ? 'themes' : 'slots'].push(name)
  }
  const [themes, colors] = [Object.keys(named.wear), Object.keys(named.slots)]
  return { ...((themes.length || colors.length) && { named, themes }), stiff: { ...stiff, colors } }
}

/** Bytes of images that a compiled file may have more than once, with other colors. With more the engine is less to load. */
const MOST_AGAIN = 40_000

/**
 * `film` as the players take it, or why it cannot be. Those that show images begin before all are there, so images are the
 * last, in the order in which they are needed, and `more` says which one is from when on, and how long. Behind the words
 * at the start, where blood/flat/write.blood has their lengths, is that of `more`: see packages/tiny/src/images.ts.
 */
async function finished({ x, bytes, text }: ReturnType<typeof start>, h: bigint, film: Uint8Array, more: object, firsts: Arrival[], paint: Paint | undefined) {
  const [count, ...streams] = new Uint32Array(film.slice(0, 20).buffer) as unknown as [number, ...number[]]
  const words = 40 + count * 4
  const end = streams.reduce((sum, n) => sum + n, words)
  let at = end
  const images: Uint8Array[] = [...new Uint32Array(film.slice(40, words).buffer)].map((length) => film.subarray(at, (at += length)))
  const shown = new Set<string>()
  let again = 0
  x.bc_tints(h)
  for (const line of text(h).split('\n').slice(0, -1)) {
    const [number, image, ...steps] = line.split(' ')
    x.bc_image_file(h, Number(image))
    const made = await paint?.(bytes(h).slice(), steps.map((step) => step.split(',').map(Number) as Step))
    if (!made) return 'it has an effect on the colors of an image that only browsers can read'
    if (shown.has(image!) || images[Number(image)]!.length) again += made.length
    shown.add(image!)
    images[Number(number)] = made
  }
  if (again > MOST_AGAIN) return 'it has a large image in several colors'
  const main = Buffer.from(film.subarray(0, end))
  return closed(firsts.length ? main.fill(0, 40, words) : main, more, images, firsts)
}

/** Puts `more` and the images behind the streams of a film or a program, and says in its first free word how long `more` is. */
export function closed(streams: Buffer, more: object, images: Uint8Array[], firsts: Arrival[]) {
  const order = firsts.sort(([, a], [, b]) => a - b).map(([index, first, ...size]) => [index, Math.floor(first * 100) / 100, images[index]!.length, ...size] as const)
  const all = { ...more, ...(order.length && { images: order }) }
  const tail = Buffer.from(Object.keys(all).length ? JSON.stringify(all) : '')
  if (order.length) streams.writeUInt32LE(tail.length, 40)
  return Buffer.concat([streams, tail, ...order.map(([index]) => images[index]!)])
}

type Arrival = [index: number, first: number, ...size: number[]]

/** A film knows how large it shows each image. A program can change with user input. */
export function arrivals(facts: [string, string | number][]): Arrival[] {
  const all = Object.fromEntries(facts)
  return facts.filter(([name]) => /^@\d/.test(name)).map(([name, first]) => {
    const i = Number(name.slice(1))
    const w = Math.ceil(Number(all[`@w${i}`]))
    const h = Math.ceil(Number(all[`@h${i}`]))
    return [i, Number(first), ...(w && h ? [w, h] : [])]
  })
}

/**
 * Fails if it is no Lottie file, or one that the player would not take either. Nothing else runs meanwhile, which can
 * be seconds: builds use `convert` of apart.ts.
 */
export async function convertHere(source: Uint8Array, { load, paint, fonts, read, most, progress, still: moment, elements: segment, film: wanted, sound, slots: open, format, theme, letters, machine }: ConvertOptions, precompile: WebAssembly.Module): Promise<Converted> {
  const own = start(precompile, most, progress)
  const { x, put } = own
  const h = x.bc_open(...put(source))
  const bytes = () => own.bytes(h)
  const output = () => own.text(h)
  const problem = x.bc_problem(h)
  if (problem) throw new Error(problems[problem] ?? 'it cannot be read')
  const themeless = theme && x.bc_theme(h, ...put(new TextEncoder().encode(theme))) < 0 ? output() : undefined
  if (load) {
    x.bc_sources(h)
    for (const line of output().split('\n')) {
      const [, index, path] = /^(\d+) (.+)/.exec(line) ?? []
      const data = path && !/^data:/.test(path) && (await load(path))
      if (data) x.bc_image(h, Number(index), ...put(data))
    }
  }
  const used = moment || segment || wanted ? await letter(own, h, precompile, load, fonts, read) : undefined
  const [info] = put(new Uint8Array(52))
  x.bc_info(h, info, 13)
  const [width, height, frameRate, firstFrame, lastFrame, modules, loops, speed, ways, autoplay, , slots, sounds] = new Float32Array(x.memory.buffer, info, 13)
  const bounce = !!(ways! & 1)
  /** It starts with a state machine. */
  const acts = ways! > 1
  if (slots && machine !== false && (acts || machine !== undefined)) open = true
  const background = new Uint32Array(x.memory.buffer, info, 11)[10]!
  // First, because scripts of the animation leave traces when it is drawn.
  let film: Film | undefined
  let filmProblem: string | undefined
  if (wanted) {
    const length = wanted === 'listing' ? x.bc_listing(h) : x.bc_film(h, +!!open)
    const all = bytes().slice()
    // The first line says what is in the rest.
    const start = wanted === 'listing' || length < 0 ? 0 : all.indexOf(10) + 1
    const text = (part: Uint8Array) => new TextDecoder().decode(part)
    x.bc_markers(h)
    const markers = output().split('\n').slice(0, -1).map((line) => {
      const [, start, duration, name] = /^(\S+) (\S+) (.*)/.exec(line)!
      return { name, start: Number(start), duration: Number(duration) }
    })
    const { named, themes, stiff } = open && length >= 0 ? (x.bc_slots(h), slotsIn(output())) : {}
    // What blood/rig plays of its state machine, or why only the engine can.
    let part: string | undefined
    let unacted: string | undefined
    if (wanted !== 'listing' && length >= 0 && machine !== false && (acts || machine !== undefined)) {
      const size = x.bc_acts(h, ...put(source), ...put(new TextEncoder().encode(machine ?? '')))
      // As hex: deflate makes less of that than of base64.
      if (size > 0) part = Buffer.from(bytes()).toString('hex')
      else unacted = size < 0 ? output() : 'the file has no such state machine'
    }
    const starts = part && (machine || true)
    /** What of the player's `info` is not as for most files, and what packages/tiny/src/slots.ts and acts.ts need. */
    const more = {
      ...(format && { format }),
      ...(markers.length && { markers }),
      ...((loops !== 1 || speed !== 1 || bounce || autoplay || starts) && { settings: { autoplay: !!autoplay, loop: loops! > 1 ? loops! : !loops, speed: Math.abs(speed!), direction: speed! < 0 ? -1 : 1, bounce, ...(starts && { stateMachine: starts }) } }),
      ...(part && { acts: [machine || '', part] }),
      ...(named && { named }),
      ...(themes?.length && { themes }),
      ...(background && { background: `#${background.toString(16).padStart(8, '0')}` }),
    }
    const facts = text(all.subarray(0, start)).trim().split(' ').filter(Boolean).map((fact) => [fact.split('=')[0]!, Number(fact.split('=')[1])] as [string, number])
    const firsts = arrivals(facts)
    const data = length < 0 ? text(all) : wanted === 'listing' ? all : await finished(own, h, all.subarray(start), more, firsts, paint)
    if (typeof data === 'string') filmProblem = data
    else film = { ...(stiff && { stiff }), ...(unacted && { unacted }), data, facts: Object.fromEntries([...(named ? [['slots', 1]] : []), ...(acts ? [['acts', 1]] : []), ...(part ? [['acted', 1]] : []), ...facts.filter(([name]) => name[0] !== '@')]) }
  }
  if (film && sounds && sound) {
    const audio = { before: 0, after: 0 }
    film.score = await soundtrack(own, source, load, audio)
    if (audio.after < audio.before) film.audio = audio
  }
  const inside = letters ? (film ? await lettered(own, h, source, (data) => convertHere(data, { film: true, ...(load && { load }), ...(paint && { paint }) }, precompile)) : { problem: filmProblem!, terms: [] }) : undefined
  let still: Still | undefined
  let stillProblem: string | undefined
  if (moment) {
    const [first, last] = moment.segment ?? [firstFrame!, lastFrame!]
    // At the end itself all layers are over, so the player begins one frame before it, see blood/playback.
    const begin = typeof moment.frame === 'number' ? moment.frame : moment.backwards ? Math.max(first!, Math.min(last!, lastFrame!) - 1) : first!
    const frames = [begin]
    // Only what repeats can start anywhere without skipping something.
    if (moment.frame === 'first' && moment.loop) for (const part of [0.5, 0.25, 0.75]) frames.push(first! + (last! - first!) * part)
    for (const frame of frames) {
      const length = x.bc_picture(h, frame)
      const svg = output()
      if (length < 0) stillProblem = svg
      else if (svg || !still) still = { svg, frame }
      if (length) break
    }
  }
  let elements: Sheets | undefined
  let elementsProblem: string | undefined
  if (segment) {
    const [from, to] = segment.length ? [Math.max(segment[0]!, firstFrame!), Math.min(segment[1]!, lastFrame!)] : [firstFrame!, lastFrame!]
    // Two animations on one page must not share names, and one that is there twice should.
    const name = `b${createHash('sha256').update(source).update(`${from} ${to}`).digest('hex').slice(0, 6)}_`
    const length = x.bc_sheets(h, ...put(new TextEncoder().encode(name)), from, to)
    const text = output()
    if (length < 0) elementsProblem = text
    else {
      x.bc_slots(h)
      const { stiff } = slotsIn(output())
      const [head, html, css] = text.split('\n') as [string, string, string]
      const [count, area, ...rests] = head.split(' ').map(Number)
      elements = { html, css, width: width!, height: height!, seconds: (to - from) / frameRate!, rests: rests as [number, number], settings: { loops: loops!, speed: speed!, bounce, ...(acts && { acts }) }, count: count!, area: area!, first: from, last: to, rate: frameRate!, ...(slots && { stiff }) }
    }
  }
  // Only the engine knows what to do then.
  if (themeless) [still, elements, film, stillProblem, elementsProblem, filmProblem] = [undefined, undefined, undefined, themeless, themeless, themeless]
  return { still, stillProblem, elements, elementsProblem, film, filmProblem, fonts: used?.(), slots: !!slots, sounds: !!sounds, lettered: inside, modules: modules!, width: width!, height: height!, frameRate: frameRate!, firstFrame: firstFrame!, lastFrame: lastFrame! }
}
