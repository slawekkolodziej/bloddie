/** One animation: its options, its place in the engine and its canvas. */
import { Cmd, type Source } from '../protocol.ts'
import type { AnimationInfo, PlayerOptions } from '../types.ts'
import type { Paced } from './budget.ts'
import { EngineError, TEXT, Tick, ZIP, type Engine } from './engine.ts'
import type { Letterer } from './fonts.ts'
import type { Album } from './images.ts'
import { acquire, loadFonts, loadImages, release } from './load.ts'

const fits = ['contain', 'cover', 'fill', 'none', 'scale-down']

/** The engine treats longer jumps as a pause, so a gap that has to count is ticked through in steps. */
const STEP_MS = 240
const MAX_STEPS = 100_000
/** Placing glyphs can show that others are missing, but not many times over. */
const MAX_ROUNDS = 4

/**
 * Measured with 30 small and 8 large canvases: the default context is the cheapest in Chrome, where a
 * CPU canvas costs 1.7 times as much in total, and makes no difference in Firefox. WebKit is the
 * exception: accelerated worker canvases crash WebKitGTK. ImageBitmaps are 3 to 10 times slower.
 */
const cpuCanvas = /AppleWebKit(?!.*Chrome)/.test(navigator.userAgent)

/** The canvas side of an animation, kept when a player is destroyed so that the next one can use it. */
export interface Surface {
  canvas: OffscreenCanvas | undefined
  context: OffscreenCanvasRenderingContext2D | undefined
}

export class Animation implements Paced {
  cost = 0
  every = 1
  phase = 0
  engine: Engine | undefined
  info: AnimationInfo | undefined
  listens = 0
  visible = false
  playing = false
  /** Needs drawing even if the clock does not move. */
  dirty = true
  failed = false
  /** Has shown something since it was loaded. */
  painted = false
  frame = 0
  loops = 0
  width = 0
  height = 0
  /** When it was last seen, for freeing its framebuffer. */
  seen = 0
  /** Timestamp of the last tick; 0 means the gap until the next one does not count. */
  last = 0
  /** Its images, if it has any. */
  album: Album | undefined
  /** Frames to try, best first, for a still that is not blank. */
  stills: number[] = []

  #handle = 0
  #time = 0
  #px = 0
  #pxSize = 0
  #image: ImageData | undefined
  #target = [0, 0, 1]
  #resized = false
  #slots = new Map<string, string>()
  /** Commands that arrived before there was an engine to give them to. */
  #early: [Cmd, number?][] = []
  #file: ReturnType<typeof acquire> | undefined
  /** Draws glyphs the file does not have. Loaded with the fonts when the first one is missing. */
  #letterer: Letterer | undefined
  #lettering = false
  /** Stands on a still, which is not where playing should start. */
  #posing = false
  /** Modules it asked for, so that a slot that changes all the time does not ask all the time. */
  #asked = 0
  /** Modules there were when it was last drawn. */
  #modules = 0

  constructor(
    readonly id: number,
    readonly key: number,
    readonly surface: Surface,
    readonly source: Source,
    public options: PlayerOptions,
    /** Asks for a frame when something arrived. */
    readonly wake: () => void,
  ) {}

  get framebuffer() {
    return this.#pxSize
  }

  get #url() {
    return typeof this.source === 'string' && this.source[0] !== '{' && !/^\s/.test(this.source) ? this.source : undefined
  }

  bytes(): Promise<Uint8Array> {
    const { source } = this
    if (this.#url) return (this.#file ??= acquire(this.#url)).bytes
    if (typeof source === 'string') return Promise.resolve(new TextEncoder().encode(source))
    const view = ArrayBuffer.isView(source)
    return Promise.resolve(view ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source))
  }

  /** Parses the file in `engine`. Answers false if the animation was removed meanwhile. */
  async open(engine: Engine, bytes: Promise<Uint8Array>, alive: () => boolean): Promise<boolean> {
    // Saves a round trip, since the file itself may still be on its way.
    if (/\.lottie([?#]|$)/i.test(this.#url ?? '')) engine.extend(ZIP)
    const data = await bytes
    if (!alive()) return false
    const handle = (this.#handle = await engine.load(data))
    const { images, ...info } = engine.info(handle)
    this.info = info
    this.#asked = engine.needs(handle)
    // Most text needs both, and the second would otherwise wait for the first.
    if (this.#asked & TEXT) loadFonts().catch(() => {})
    const extending = engine.extend(this.#asked)
    if (images) {
      await loadImages()
        .then((it) => it.illustrate(this, engine, handle, images, data, this.#url, extending))
        .catch((error) => info.warnings.push(`Images were left out: ${error.message}`))
    }
    info.warnings.push(...(await extending).map((part) => `${part}.wasm could not be loaded, so some features are left out`))
    this.engine = engine
    if (!alive()) return this.close(), false
    this.#resized = true
    this.last = 0
    return true
  }

  /** Something arrived, so the frame may look different. */
  refresh() {
    this.dirty = true
    this.wake()
  }

  /** What makes a freshly opened file this animation. Separate steps, since one failing should not stop the rest. */
  setup(moved: boolean): (() => void)[] {
    const steps = [() => this.apply(this.options)]
    this.#slots.forEach((json, name) => steps.push(() => this.slot(name, json)))
    if (moved) {
      const { playing, frame } = this
      steps.push(() => this.command(Cmd.Seek, frame))
      if (playing) steps.push(() => this.command(Cmd.Play))
    }
    for (const [cmd, a] of this.#early.splice(0)) steps.push(() => this.command(cmd, a))
    return steps
  }

  command(cmd: Cmd, a = 0) {
    if (!this.engine) return void this.#early.push([cmd, a])
    if (cmd === Cmd.Play && this.#posing) this.engine.command(this.#handle, Cmd.Stop)
    this.engine.command(this.#handle, cmd, a)
    this.#posing = false
    this.stills = []
    this.dirty = true
    if (cmd === Cmd.Play) this.playing = true
    if (cmd === Cmd.Pause || cmd === Cmd.Stop) this.playing = false
    // Time between pausing and resuming is not animation time.
    if (!this.playing) this.last = 0
  }

  /** Changes options; ones that were never set are at the engine's own defaults already. */
  apply(options: Partial<PlayerOptions>) {
    Object.assign(this.options, options)
    if (!this.engine) return
    const { speed = 1, direction = 1, loop = false, segment, bounce, frameRate = 'display' } = this.options
    const run = (cmd: Cmd, a: number, b?: number) => this.engine!.command(this.#handle, cmd, a, b)
    if ('speed' in options || 'direction' in options) run(Cmd.Speed, speed * direction)
    if ('bounce' in options) run(Cmd.Bounce, bounce ? 1 : 0)
    if ('frameRate' in options) run(Cmd.FrameRate, frameRate === 'display' ? 0 : frameRate === 'file' ? -1 : frameRate)
    if ('loop' in options) run(Cmd.Loop, loop === true ? 0 : loop || 1)
    if ('fit' in options || 'align' in options || 'maxPixels' in options || 'maxPixelRatio' in options) this.#resized = true
    this.dirty = true
    // Last, because it is the one that can fail.
    if ('segment' in options) run(Cmd.Segment, ...this.#segment(segment))
  }

  slot(name: string, json: string) {
    if (json) this.#slots.set(name, json)
    else this.#slots.delete(name)
    this.dirty = true
    const { engine } = this
    if (!engine) return
    engine.slot(this.#handle, name, json)
    this.album?.resize()
    const needs = engine.needs(this.#handle)
    if (!(needs & ~this.#asked)) return
    this.#asked |= needs
    engine.extend(needs).then(() => this.refresh())
  }

  resize(width: number, height: number, ratio: number) {
    this.#target = [width, height, ratio]
    this.#resized = true
    this.dirty = true
  }

  /** Shows a frame that stands for the whole animation instead of playing it. */
  still() {
    const [start, end] = this.range()
    const marker = this.info!.markers.find(({ name }) => /^reduced.?motion$/i.test(name))
    const at = (part: number) => start + (end - start) * part
    this.command(Cmd.Pause)
    // A loop has no end worth showing; something that plays once was made to arrive somewhere.
    this.stills = this.options.loop ? [at(0.5), at(0.25), at(0.75), at(0)] : [at(1), at(0.5), at(0.75), at(0)]
    if (marker) this.stills.unshift(marker.start)
    this.#posing = true
  }

  /** Moves the clock to `now`. Answers `Tick` bits. */
  tick(now: number, counting: boolean): number {
    let gap = this.last ? now - this.last : 0
    this.last = now
    if (gap > STEP_MS) gap = counting ? this.#shorten(gap) : STEP_MS
    let bits = 0
    let steps = 0
    do {
      const step = Math.min(gap, STEP_MS)
      gap -= step
      this.#time += step
      bits = (bits & ~Tick.Playing) | this.engine!.tick(this.#handle, this.#time)
    } while (gap > 0 && bits & Tick.Playing && ++steps < MAX_STEPS)
    this.playing = !!(bits & Tick.Playing)
    this.frame = this.engine!.frame
    this.loops = this.engine!.loops
    return bits
  }

  /** Draws the current frame. Answers false if nothing was drawn. */
  draw(): boolean {
    this.dirty = false
    const engine = this.engine!
    if (this.#resized) this.fit(engine)
    // What is drawn already may lack something that came with a new module.
    if (this.#modules !== engine.modules) this.evict()
    this.#modules = engine.modules
    if (!this.width || !this.height) return false
    if (this.album?.holds(this.stills)) return false
    const fresh = !this.#px
    if (fresh) {
      this.#pxSize = this.width * this.height * 4
      this.#px = engine.alloc(this.#pxSize)
    }
    let changed: boolean
    if (this.stills.length) {
      let blank = true
      for (const frame of [...this.stills, this.stills[0]!]) {
        this.frame = frame
        engine.command(this.#handle, Cmd.Seek, frame)
        this.#render(engine, true)
        const pixels = new Uint32Array(engine.bytes.buffer, this.#px, this.#pxSize >> 2)
        blank = !pixels.some((pixel) => pixel !== 0)
        if (!blank) break
      }
      // Text may be all there is to see, so with fonts on their way the search is repeated.
      if (!blank || !this.#lettering) this.stills = []
      engine.rect.set([0, 0, this.width, this.height])
      changed = true
    } else {
      changed = this.#render(engine, fresh)
      // The canvas may still show an older frame outside of what a fresh one covers.
      if (fresh) engine.rect.set([0, 0, this.width, this.height])
    }
    if (changed || fresh) this.#present(engine)
    this.painted = true
    return changed || fresh
  }

  #render(engine: Engine, fresh: boolean): boolean {
    let changed = engine.render(this.#handle, fresh, this.#px, this.#pxSize)
    for (let i = 0; i < MAX_ROUNDS && !this.#lettering && engine.lacks(this.#handle); i++) {
      const got = this.#letterer ? this.#letterer.supply() : this.#hire(engine)
      if (got === true) changed = engine.render(this.#handle, false, this.#px, this.#pxSize) || changed
      else if (got) this.#await(got)
    }
    return changed
  }

  /** Until fonts are there the text is left out. */
  #await(loading: Promise<unknown>) {
    const { engine } = this
    this.#lettering = true
    loading.then(
      () => {
        if (this.engine !== engine) return
        this.#lettering = false
        this.refresh()
      },
      // Without the code for it, text stays out and nothing is asked again.
      (error) => console.warn(`bloddie: text was left out: ${error.message}`),
    )
  }

  async #hire(engine: Engine) {
    const { Letterer } = await loadFonts()
    if (this.engine !== engine) return
    const letterer = new Letterer(engine, this.#handle)
    await letterer.open(this.#url)
    if (this.engine === engine) this.#letterer = letterer
    else letterer.close()
  }

  /** Without an `engine` there is none any more to tell about it. */
  #dismiss(engine?: Engine) {
    this.album?.close(engine, this.failed)
    this.album = undefined
    this.#letterer?.close()
    this.#letterer = undefined
    this.#lettering = false
  }

  /** Frees the pixels. The canvas keeps showing them; the next draw starts over. */
  evict() {
    if (this.#px) this.engine!.free(this.#px, this.#pxSize)
    this.#px = this.#pxSize = 0
    this.#image = undefined
  }

  close() {
    if (this.#file) release(this.#url!, this.#file)
    this.#file = undefined
    const { engine } = this
    if (!engine) return
    this.#dismiss(engine)
    this.evict()
    this.engine = undefined
    engine.unload(this.#handle)
  }

  /** Forgets the engine without touching it: it is broken and about to be replaced. */
  abandon() {
    this.#dismiss()
    this.engine = undefined
    this.#px = this.#pxSize = 0
    this.#image = undefined
  }

  /** Throws if the engine cannot answer for this animation any more. */
  probe() {
    this.engine!.info(this.#handle)
  }

  #segment(segment: PlayerOptions['segment']): [number, number] {
    if (typeof segment === 'string') {
      const marker = this.info!.markers.find(({ name }) => name === segment)
      if (!marker) throw new EngineError(`There is no marker named "${segment}"`)
      return [marker.start, marker.start + marker.duration]
    }
    return segment ? [segment[0], segment[1]] : [0, 0]
  }

  /** The frames that play. */
  range(): [number, number] {
    const { firstFrame, lastFrame } = this.info!
    let [start, end] = [0, 0]
    try {
      ;[start, end] = this.#segment(this.options.segment)
    } catch {
      // Setting it has told about the unknown marker already.
    }
    return start === end ? [firstFrame, lastFrame] : [start, end]
  }

  /** Whole cycles of an endless loop change nothing, so a day in a hidden tab costs no more than a minute. */
  #shorten(gap: number) {
    const { loop, speed = 1 } = this.options
    const [start, end] = this.range()
    // Two iterations, because with `bounce` only every second one starts over.
    const cycle = (2000 * Math.abs(end - start)) / (this.info!.frameRate * Math.abs(speed))
    return loop === true && cycle > 0 ? gap % cycle : gap
  }

  fit(engine: Engine) {
    const { fit = 'contain', align = [0.5, 0.5], maxPixelRatio = 2, maxPixels = 2_073_600 } = this.options
    const [w, h, ratio] = this.#target as [number, number, number]
    const scale = Math.min(1, maxPixelRatio / ratio, Math.sqrt(maxPixels / (w * h || 1)))
    const width = w && Math.max(1, Math.round(w * scale))
    const height = h && Math.max(1, Math.round(h * scale))
    this.#resized = false
    if (!width || !height) return void (this.width = this.height = 0)
    this.evict()
    this.width = width
    this.height = height
    engine.view(this.#handle, width, height, Math.max(0, fits.indexOf(fit)), align[0], align[1])
  }

  #present(engine: Engine) {
    const { width, height, surface } = this
    const { canvas } = surface
    const { buffer } = engine.bytes
    // A view into wasm memory, so presenting copies the damage and nothing else.
    if (this.#image?.data.buffer !== buffer || this.#image.width !== width || this.#image.height !== height) {
      this.#image = new ImageData(new Uint8ClampedArray(buffer as ArrayBuffer, this.#px, this.#pxSize), width, height)
    }
    if (!canvas) return
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    surface.context ??= canvas.getContext('2d', { willReadFrequently: cpuCanvas })!
    const [x, y, w, h] = engine.rect as unknown as [number, number, number, number]
    surface.context.putImageData(this.#image, 0, 0, x, y, w, h)
  }

  /** The current pixels as a bitmap, for pages that cannot hand their canvas over. */
  bitmap(): Promise<ImageBitmap> {
    return createImageBitmap(this.#image!)
  }
}
