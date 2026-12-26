export type Fit = 'contain' | 'cover' | 'fill' | 'none' | 'scale-down'

export interface PlayerOptions {
  /**
   * What to play: a URL to a `.json` or `.lottie` file, Lottie JSON as a string or an object, or the
   * bytes of either format. A URL is the cheapest: it is downloaded and parsed off the main thread.
   */
  src: string | object | ArrayBuffer | ArrayBufferView
  /** Start as soon as it is loaded and visible. Default `false`. */
  autoplay?: boolean
  /** `true` repeats forever; a number plays that many times. Default `false`. */
  loop?: boolean | number
  /** Playback speed. Default `1`. */
  speed?: number
  /** `-1` plays backwards. Default `1`. */
  direction?: 1 | -1
  /** Play every other iteration backwards. Default `false`. */
  bounce?: boolean
  /** Play only these frames, or the marker with this name. `null` goes back to the whole animation. */
  segment?: readonly [start: number, end: number] | string | null
  /** A theme of a `.lottie` file, one of `info.themes`. `null` takes it off. Default: what the file starts with. */
  theme?: string | null
  /**
   * The state machine of a `.lottie` file that plays it from now on: its name, or `true` for the one the file starts with.
   * `null` for none. Default: the one that the file says it starts with, and most say nothing.
   */
  stateMachine?: string | boolean | null
  /**
   * Whether a state machine can open web pages when the user clicks: all of them, or only those on these hosts, such as
   * `['example.com']`. Default `false`.
   */
  openUrls?: boolean | string[]
  /** How the animation fills the canvas, like CSS `object-fit`. Default `'contain'`. */
  fit?: Fit
  /** Position of the animation in the canvas, `0..1` on each axis. Default `[0.5, 0.5]`. */
  align?: readonly [x: number, y: number]
  /**
   * `'display'` draws on every display refresh, `'file'` at the frame rate the animation was authored
   * in, a number caps it. Default `'display'`.
   */
  frameRate?: 'display' | 'file' | number
  /**
   * What happens while the canvas is scrolled out of view. `'pause'` stops the clock, `'continue'`
   * keeps it running without drawing, `'render'` keeps drawing. Default `'pause'`.
   */
  offscreen?: 'pause' | 'continue' | 'render'
  /** The same for a hidden browser tab, where nothing is ever drawn. Default `'pause'`. */
  hiddenTab?: 'pause' | 'continue'
  /**
   * `'respect'` shows a still frame instead of autoplaying when the user asked for reduced motion.
   * `play()` still plays, so a play button keeps working. Default `'respect'`.
   */
  reducedMotion?: 'respect' | 'ignore'
  /** Upper bound for canvas pixels per CSS pixel. Default `2`. */
  maxPixelRatio?: number
  /**
   * Upper bound for the pixels of the canvas; a larger canvas is scaled up by CSS. Default `8_294_400`,
   * which is 4K, or `2_073_600` in a compiled file that the browser's canvas draws.
   */
  maxPixels?: number
  /**
   * Plays the sounds of the file, in step with the picture and only while it plays forwards and is seen. Browsers allow
   * that once the visitor has clicked or typed something; until then the picture plays alone. Costs nothing if it is
   * left out. An explicit `false` loads what a later `true` needs. Default `false`.
   */
  sound?: boolean
  /** How loud, `0..1`. Default `1`. */
  volume?: number
  /**
   * Draws fewer pixels while the device cannot keep up otherwise, down to 0.7 of each side, before it draws fewer
   * frames. A canvas of more than 2 megapixels begins with 2, and gets down to about 1. Whatever stands still is sharp. Default `true`.
   */
  adaptiveResolution?: boolean
  /**
   * `'high'` downloads the player and this animation before the photos of the page, for an animation that matters
   * as much as they do. Default `'low'`: after everything else.
   */
  priority?: 'high' | 'low'
  /** How far from the viewport loading starts, as an `IntersectionObserver` margin. Default `'300px'`. */
  preload?: string
}

/** Options that can be changed while playing. */
export type LiveOptions = Omit<PlayerOptions, 'src' | 'preload' | 'priority' | 'autoplay'>

export interface Marker {
  name: string
  /** Frames. */
  start: number
  duration: number
}

export interface AnimationInfo {
  width: number
  height: number
  frameRate: number
  firstFrame: number
  lastFrame: number
  /** Seconds at speed 1. */
  duration: number
  markers: Marker[]
  /** Themes of a `.lottie` file, for the option `theme`. */
  themes: string[]
  /** How a `.lottie` file wants to be played. Counts for the options that were left out. */
  settings: Required<Pick<PlayerOptions, 'autoplay' | 'loop' | 'speed' | 'direction' | 'bounce'>> & { stateMachine: boolean }
  /** The CSS color a `.lottie` file wants behind it, for you to put there, or `undefined`. */
  background: string | undefined
  /** Features in the file that are not supported and were skipped. A frame that is too much work may add one later. */
  warnings: string[]
}

/** What state machines do, with the names and details of dotlottie-web. */
export interface MachineEvents {
  stateMachineStart: {}
  stateMachineStop: {}
  stateMachineTransition: { fromState: string; toState: string }
  stateMachineStateEntered: { state: string }
  stateMachineStateExit: { state: string }
  /** An action of the machine that is only there to tell you. */
  stateMachineCustomEvent: { eventName: string }
  stateMachineError: { error: string }
  stateMachineBooleanInputValueChange: { inputName: string; oldValue: boolean; newValue: boolean }
  stateMachineNumericInputValueChange: { inputName: string; oldValue: number; newValue: number }
  stateMachineStringInputValueChange: { inputName: string; oldValue: string; newValue: string }
  stateMachineInputFired: { inputName: string }
}

export interface PlayerEvents extends MachineEvents {
  /** Loaded and about to draw its first frame. */
  ready: AnimationInfo
  /** A new frame number was reached. Costs a message per frame, but only while somebody listens. */
  frame: number
  /** Starts another iteration; the detail is how many are finished. */
  loop: number
  /** Played to the end. */
  complete: undefined
  error: Error
}

/** Counters of the shared worker, for performance monitoring. */
export interface Stats {
  /** Times the worker woke up to draw. Does not move while nothing plays. */
  wakeups: number
  /** Animation frames drawn, over all animations. */
  renders: number
  /** Worker time spent evaluating, rasterizing and presenting, in milliseconds. */
  busy: number
  loaded: number
  visible: number
  playing: number
  /** Bytes held by the engine, framebuffers included. */
  memory: number
  framebuffers: number
  /** How sharp the least sharp animation is at the moment: 1, or 0.7 at the lowest, and 0.34 for one of 4K. See `adaptiveResolution`. */
  scale: number
}
