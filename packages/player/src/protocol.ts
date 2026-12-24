/** What the page and the worker say to each other. Both ship together, so there is no versioning. */
import type { AnimationInfo, PlayerOptions, Stats } from './types.ts'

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
  Core,
  Early,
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
}

/** Events that cost a message each, so the worker only sends them when somebody listens. */
export const enum Listen {
  Frame = 1,
  Loop = 2,
}

export type Source = string | ArrayBuffer | ArrayBufferView

export type ToWorker =
  /** `lean`: the page gets the core without the parser. `early`: URLs that it has asked for already. */
  | [Op.Init, wasmUrl: string | undefined, lean?: boolean, early?: string[]]
  | [Op.Page, hidden: boolean, reducedMotion: boolean]
  /** `key` names the canvas: it can only be transferred once but may be used by several players in turn. */
  | [Op.Add, id: number, key: number, canvas: OffscreenCanvas | undefined, source: Source, options: PlayerOptions]
  | [Op.Set, id: number, options: Partial<PlayerOptions>]
  | [Op.Command, id: number, cmd: Cmd, a?: number]
  | [Op.Slot, id: number, name: string, json: string]
  | [Op.Visible, id: number, visible: boolean]
  /** Device pixels, not CSS pixels. */
  | [Op.Size, id: number, width: number, height: number, ratio: number]
  | [Op.Listen, id: number, mask: number]
  | [Op.Remove, id: number]
  | [Op.Forget, key: number]
  | [Op.Stats]
  /** The engine, or nothing if the page could not get it. */
  | [Op.Core, core: WebAssembly.Module | undefined]
  /** What came from one of those, or nothing if it failed. */
  | [Op.Early, url: string, data: ArrayBuffer | undefined]

/** The worker's own additions to the public events; they never reach user handlers. */
export interface WorkerEvents {
  /** The first frame is on the canvas. Only in the player for compiled animations. */
  shown: undefined
  ready: AnimationInfo
  loop: number
  complete: undefined
  frame: number
  error: string
  stats: Stats
}

export type FromWorker = {
  [K in keyof WorkerEvents]: [id: number, type: K, detail: WorkerEvents[K]]
}[keyof WorkerEvents]
