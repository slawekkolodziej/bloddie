/// <reference path="./build.d.ts" />
/** What the page and the worker say to each other. Both ship together, so there is no versioning. */
import type { AnimationInfo, MachineEvents, PlayerOptions, Stats } from './types.ts'

export type { MachineEvents }

const LINES = 1 << 21
const DRAWINGS = (1 << 19) | (1 << 20) | (1 << 23)
const IMAGES = 64 | (1 << 25)
const FX = 2 | (1 << 26)
const REEL = 1 << 28
const ACTS = 1 << 29
const ALL_RENDER = LINES | DRAWINGS | IMAGES | FX

const SHAPES: Record<string, number> = {
  lines: LINES,
  drawings: LINES | DRAWINGS,
  images: IMAGES,
  pictures: LINES | DRAWINGS | IMAGES,
  effects: LINES | DRAWINGS | FX,
  all: LINES | DRAWINGS | FX,
  full: ALL_RENDER,
}

/** Renderer and reader bitmask for a compiled build name (from `.name.bin` or `optimize()`). */
export function maskOfBuild(build: string): number {
  const prog = /^(acts|reel)-/.test(build)
  const shape = build.replace(/^(acts|reel)-/, '').replace(/-(core|mark|acts|slots)/g, '')
  let mask = (SHAPES[shape] ?? 0) | (prog ? REEL | (build.startsWith('acts-') ? ACTS : 0) : 0)
  if (!prog) {
    if (shape === 'all') mask |= IMAGES
    if (build.includes('-slots')) mask |= 128
    if (build.includes('-acts')) mask |= 512
  }
  return mask
}

/** Compiled Lottie film mask (`#film=N` or non-program `.bin` / `data:application/octet-stream`), or `undefined` if not one. */
export function filmMask(url: string): number | undefined {
  const sound = url.includes('#sound=') ? 256 : 0
  const base = url.split('#sound=')[0]!
  const explicit = /#film=(\d+)/.exec(base)
  if (explicit) return +explicit[1]! | sound
  if (!/^data:application\/octet-stream|\.bin([?#]|$)/.test(base)) return undefined
  const build = /\.([a-z-]+)\.bin(?:[?#]|$)/.exec(base)?.[1]
  if (build && /^(acts|reel)-/.test(build)) return undefined
  return (build ? maskOfBuild(build) : ALL_RENDER | 128 | 512) | sound
}

/** Compiled Rive program mask (`#riv=N`, `.rivb`, `data:application/x-rivb`, or `.(acts|reel)-*.bin`), or `undefined` if not one. */
export function rivMask(url: string): number | undefined {
  const base = url.split('#sound=')[0]!
  const explicit = /#riv=(\d+)/.exec(base)
  if (explicit) return +explicit[1]!
  const build = /\.((?:acts|reel)-[a-z-]+)\.bin(?:[?#]|$)/.exec(base)?.[1]
  if (build) return maskOfBuild(build)
  if (/^data:application\/x-rivb|\.rivb([?#]|$)/.test(base)) return REEL | ACTS | ALL_RENDER
  return undefined
}

export const enum Op {
  Init,
  Page,
  Add,
  Set,
  Command,
  Slot,
  Visible,
  Size,
  Listen,
  Remove,
  Forget,
  Stats,
  Given,
  Calls,
  Sound,
  Input,
}

/** Commands of `bl_command`. */
export const enum Cmd {
  Pause,
  Play,
  Stop,
  Seek,
  Speed,
  Loop,
  Segment,
  Bounce,
  FrameRate,
  Leave,
  SeekPart,
  Back,
  Rescale,
}

/** Events that cost a message each, so the worker only sends them when somebody listens. */
export const enum Listen {
  Frame = 1,
  Loop = 2,
  Machine = 4,
}

/** The engine, whose URL is empty, or an animation, for compiled ones as packages/tiny/src/download.ts sends it. */
export type Given = WebAssembly.Module | ArrayBuffer | MessagePort

/** `empty`: the canvas has no size, about which nobody else would say anything. */
export type Options = PlayerOptions & { empty?: boolean }

export type Source = string | ArrayBuffer | ArrayBufferView

export type ToWorker =
  /** `coming`: what the page downloads for the worker. */
  | [Op.Init, wasmUrl: string | undefined, coming: string[]]
  | [Op.Page, hidden: boolean, reducedMotion: boolean]
  /** `key` names the canvas: it can only be transferred once but may be used by several players in turn. */
  | [Op.Add, id: number, key: number, canvas: OffscreenCanvas | undefined, source: Source, options: Options]
  | [Op.Set, id: number, options: Partial<PlayerOptions>]
  | [Op.Command, id: number, cmd: Cmd, a?: number]
  | [Op.Slot, id: number, name: string, json: string]
  /** For its state machine. Without a value it is an event, which happens `at` milliseconds since 1970. */
  | [Op.Input, id: number, name: string, value?: boolean | number | string, at?: number]
  | [Op.Visible, id: number, visible: boolean]
  /** Device pixels, not CSS pixels. */
  | [Op.Size, id: number, width: number, height: number, ratio: number]
  | [Op.Listen, id: number, mask: number]
  | [Op.Remove, id: number]
  | [Op.Forget, key: number]
  | [Op.Stats]
  /** One of those, or nothing if the page could not get it. */
  | [Op.Given, url: string, what: Given | undefined]
  /**
   * When `requestAnimationFrame` called the page, in milliseconds since 1970: clocks of workers start later. `late` is how
   * many milliseconds other things waited for the page meanwhile, at worst.
   */
  | [Op.Calls, times: number[], late: number]
  /** Asks for the sounds of an animation. From then on the worker talks as in `FromScore`, until it gets any answer. */
  | [Op.Sound, id: number, port: MessagePort]

/** Where the picture was at a time, in milliseconds since 1970, and how many frames it moves in one of them. */
export interface Anchor {
  frame: number
  time: number
  speed: number
  /** After the frame before `to` comes `from` again, so many times. */
  from: number
  to: number
  left: number
  /** The picture was there anyway, and only what comes next has changed. */
  smooth: boolean
}

/**
 * A piece of a sound during which it keeps its speed and its volume changes evenly. It can go on with the piece before.
 * `at` is where in the sound it starts, in seconds, and a negative rate is backwards.
 */
export type Note = [file: number, joined: boolean, from: number, to: number, at: number, rate: number, gain: number, gainTo: number]

export type FromScore =
  | { trigger: number | null }
  | { rate: number; notes: Note[]; events?: true }
  | { file: number; data: ArrayBuffer }
  /** Nothing if there should be silence. */
  | { anchor: Anchor | undefined }

/**
 * Scripts for rare things that only a page can do, each in a file of its own. They export `serve(port)`; what they and the
 * worker then say to each other is up to them. If one cannot be loaded, the error comes out of the port instead.
 */
export type Helper = 'svg' | 'interact'

/** What a state machine tells `interact.js`; `null` is the end. */
export interface Told {
  /** What to listen to, as bits: down, up, move, enter, leave, click. */
  cues?: number
  /** A CSS color, or nothing for what was there before. */
  background?: string | 0
  url?: string
  target?: string
  allowed?: PlayerOptions['openUrls']
}

/** The answer: which of those it was, and where, from 0 to 1 across the canvas. */
export type Clicked = [cue: number, x: number, y: number]

/** The worker's own additions to the public events; they never reach user handlers. */
export interface WorkerEvents extends MachineEvents {
  ready: AnimationInfo
  loop: number
  complete: undefined
  frame: number
  error: string
  /** One more for `AnimationInfo.warnings`, which the page has already. */
  warning: string
  stats: Stats
  /** Asks for the times of so many calls, and says when: in milliseconds since 1970. */
  calls: [count: number, asked: number]
  /** Wants the page to load one of its scripts, and to give it this end of a channel. */
  helper: [name: Helper, port: MessagePort]
}

export type FromWorker = {
  [K in keyof WorkerEvents]: [id: number, type: K, detail: WorkerEvents[K]]
}[keyof WorkerEvents]
