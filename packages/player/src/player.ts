import { hurry, join, leave, loadSound, measure, prepare, send, start, unwatch, watch, workerFailure } from './page.ts'
import { Cmd, Listen, Op, type Options, type Source, type ToWorker } from './protocol.ts'
import type { Sound } from './sound.ts'
import type { AnimationInfo, LiveOptions, PlayerEvents, PlayerOptions } from './types.ts'

const VISIBLE = '0px'

/** Canvases already handed to the worker, which keeps its half: a transfer cannot be repeated. */
const keys = new WeakMap<HTMLCanvasElement, number>()
let lastKey = 0
let forget: FinalizationRegistry<number> | undefined
let sounds: typeof import('./sound.ts') | undefined
// Safari needs the hardware inside the gesture, even if the script is still on its way.
let pending: AudioContext | undefined
function unlock() {
  pending?.resume().catch(() => {})
}

/**
 * Fixes the layout the canvas has now. Its size attributes follow the backing store, so without this
 * a canvas sized by its attributes would grow every time it is resized to device pixels.
 */
function pin(canvas: HTMLCanvasElement) {
  const { style, width, height } = canvas
  style.aspectRatio = getComputedStyle(canvas).aspectRatio
  style.containIntrinsicSize = `${width}px ${height}px`
  style.contain = 'size'
}

/**
 * Plays one Lottie animation on a canvas. Creating it is free: nothing is downloaded until the canvas
 * comes near the viewport. Size the canvas with CSS; its resolution follows by itself.
 */
export class Player {
  readonly canvas: HTMLCanvasElement
  /** Size, length and markers of the animation. Set once `ready` fired. */
  info: AnimationInfo | undefined
  #options: PlayerOptions
  #sound: Sound | undefined
  #id: number
  #handlers: { [K in keyof PlayerEvents]?: Set<(detail: PlayerEvents[K]) => void> } = {}
  /** Messages from before the animation was handed to the worker; `undefined` from then on. */
  #waiting: ToWorker[] | undefined = []
  #visible = false
  #destroyed = false

  constructor(canvas: HTMLCanvasElement, options: PlayerOptions) {
    this.canvas = canvas
    this.#options = options
    this.#id = join({
      canvas,
      seen: (margin, near, empty) => this.#seen(margin, near, empty),
      resized: (width, height) => this.#send([Op.Size, this.#id, width, height, devicePixelRatio]),
      receive: (type, detail) => this.#receive(type, detail),
    })
    if (options.priority === 'high') hurry()
    watch(options.preload ?? '300px', canvas)
    watch(VISIBLE, canvas)
  }

  /** Starts or resumes. After the end it starts over. */
  play() {
    this.#command(Cmd.Play)
  }

  pause() {
    this.#command(Cmd.Pause)
  }

  /** Pauses and goes back to the first frame. */
  stop() {
    this.#command(Cmd.Stop)
  }

  /** Jumps to a frame; fractions are fine. Keeps playing if it was playing. */
  seek(frame: number) {
    this.#command(Cmd.Seek, frame)
  }

  /** Changes any of the options that can change while playing. */
  set(options: Partial<LiveOptions>) {
    if (!FINISHED || COMPILED_SOUND) {
      const { sound = this.#options.sound, volume = this.#options.volume } = options
      this.#options = { ...this.#options, sound, volume }
      this.#hear()
    }
    this.#send([Op.Set, this.#id, options])
  }

  setSpeed(speed: number) {
    this.set({ speed })
  }

  /** Plays only these frames or the marker with this name; `null` plays everything again. */
  setSegment(segment: PlayerOptions['segment']) {
    this.set({ segment })
  }

  /** Overrides a slot of the file with a Lottie property value such as `{ k: [1, 0, 0] }`; `null` resets it. */
  setSlot(name: string, value: object | null) {
    this.#send([Op.Slot, this.#id, name, value ? JSON.stringify(value) : ''])
  }

  /** Starts a state machine of the file, by default the one it starts with. The same as the option `stateMachine`. */
  stateMachineStart(name: string | boolean = true) {
    this.set({ stateMachine: name })
  }

  /** Goes on without the state machine. */
  stateMachineStop() {
    this.set({ stateMachine: false })
  }

  /** Sets an input of the state machine, which has to be of the type of `value`. */
  stateMachineSetInput(name: string, value: boolean | number | string) {
    if (ACTS) this.#send([Op.Input, this.#id, name, value])
    // Whoever plays compiled files says that it cannot.
    else this.stateMachineStart()
  }

  /** Fires an event of the state machine. */
  stateMachineFireEvent(name: string) {
    if (ACTS) this.#send([Op.Input, this.#id, name, undefined, performance.timeOrigin + performance.now()])
    else this.stateMachineStart()
  }

  /** Listens to an event. Returns a function that stops listening. */
  on<K extends keyof PlayerEvents>(type: K, handler: (detail: PlayerEvents[K]) => void): () => void {
    const handlers: Set<(detail: PlayerEvents[K]) => void> = ((this.#handlers[type] as any) ??= new Set())
    handlers.add(handler)
    this.#listen()
    return () => {
      handlers.delete(handler)
      this.#listen()
    }
  }

  /** Stops the animation and frees its memory. The canvas can be given to a new player. */
  destroy() {
    if (this.#destroyed) return
    this.#send([Op.Remove, this.#id])
    this.#destroyed = true
    if (!FINISHED || COMPILED_SOUND) this.#sound?.close()
    leave(this.#id, this.canvas)
  }

  #send(message: ToWorker, transfer?: Transferable) {
    if (this.#destroyed) return
    if (this.#waiting) this.#waiting.push(message)
    else send(message, transfer)
  }

  /** Loads what plays sounds, once the page has said whether it wants any. After that it does not wait, for the sake of clicks. */
  #hear() {
    if ((!FINISHED || COMPILED_SOUND) && this.#options.sound !== undefined && !this.#waiting && !this.#destroyed) {
      if (sounds) (this.#sound ??= new sounds.Sound((port) => this.#send([Op.Sound, this.#id, port], port))).set(this.#options)
      else {
        if (this.#options.sound) {
          pending ??= new AudioContext()
          unlock()
          addEventListener('click', unlock, { capture: true, once: true })
        }
        loadSound().then(
          (it) => {
            if (pending) {
              it.open(pending)
              pending = undefined
            }
            sounds = it
            this.#hear()
          },
          error => {
            void pending?.close()
            pending = undefined
            console.warn(error)
          },
        )
      }
    }
  }

  #command(cmd: Cmd, a?: number) {
    this.#send([Op.Command, this.#id, cmd, a])
  }

  #listen() {
    let mask = 0
    for (const type in this.#handlers) {
      if (this.#handlers[type as 'loop']!.size) mask |= { frame: Listen.Frame, loop: Listen.Loop }[type] ?? (ACTS && type[5] === 'M' ? Listen.Machine : 0)
    }
    this.#send([Op.Listen, this.#id, mask])
  }

  #seen(margin: string, near: boolean, empty: boolean) {
    if (near) this.#load(empty)
    if (margin !== VISIBLE) {
      if (near) unwatch(margin, this.canvas)
    } else if (near !== this.#visible) {
      this.#visible = near
      this.#send([Op.Visible, this.#id, near])
      if (near && document.readyState === 'complete') start()
    }
  }

  #load(empty: boolean) {
    const waiting = this.#waiting
    if (!waiting) return
    if (workerFailure()) return this.#receive('error', workerFailure())
    const { canvas } = this
    const { src, ...options } = this.#options
    let key = keys.get(canvas)
    let offscreen: OffscreenCanvas | undefined
    if (!key) {
      pin(canvas)
      key = ++lastKey
      try {
        offscreen = canvas.transferControlToOffscreen()
      } catch {
        return this.#receive('error', new Error('This canvas already has a context, other code transferred it, or the browser is too old'))
      }
      keys.set(canvas, key)
      forget ??= new FinalizationRegistry((key) => send([Op.Forget, key]))
      forget.register(canvas, key)
    }
    let source = src as Source
    let url: string | undefined
    if (typeof src === 'string') {
      if (!/^\s*\{/.test(src)) {
        source = url = new URL(src, document.baseURI).href
        // A relative score URL belongs to the page, even when the worker lives under assets/.
        if (MAIN || COMPILED_SOUND) source = url = url.replace(/#sound=(.+)/, (_, path) => '#sound=' + new URL(path, document.baseURI).href)
      }
    } else if (!(src instanceof ArrayBuffer || ArrayBuffer.isView(src))) source = JSON.stringify(src)

    this.#waiting = undefined
    this.#send([Op.Add, this.#id, key, offscreen, source, { ...options, empty } as Options], offscreen)
    waiting.forEach((message) => this.#send(message))
    measure(canvas)
    this.#hear()
    prepare(url, this.#options.priority)
  }

  #receive(type: string, detail: any) {
    if (this.#destroyed) return
    if (type === 'ready') this.info = detail
    if (ACTS && type === 'warning') this.info!.warnings.push(detail)
    if (type === 'error') {
      if (!(detail instanceof Error)) detail = new Error(detail)
      if (!this.#handlers.error?.size) console.error('bloddie:', detail)
    }
    this.#handlers[type as 'frame']?.forEach((handler) => handler(detail))
  }
}
