/** One animation: its options, its place in the engine and its canvas. */
import { Cmd, type Source } from '../protocol.ts'
import type { AnimationInfo, PlayerOptions } from '../types.ts'
import type { Paced } from './budget.ts'
import { EngineError, Tick, type Engine } from './engine.ts'
import type { Letterer } from './fonts.ts'
import { acquire, loadFonts, loadImages, release, unpack } from './load.ts'

const fits = ['contain', 'cover', 'fill', 'none', 'scale-down']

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
  canvas: OffscreenCanvas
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
  /** Where to look, best first, for a still that is not blank. */
  stills: [Cmd, number][] = []

  #handle = 0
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

  /** Where it comes from, if not from the page itself. */
  get url() {
    return typeof this.source === 'string' && this.source[0] !== '{' && !/^\s/.test(this.source) ? this.source : undefined
  }

  async bytes(): Promise<Uint8Array> {
    const { source } = this
    if (this.url) return (this.#file ??= acquire(this.url))
    if (typeof source === 'string') return new TextEncoder().encode(source)
    // A buffer has no buffer of its own and no offset, which stands for all of it.
    const { buffer = source, byteOffset, byteLength } = source as Uint8Array
    const bytes = new Uint8Array(buffer as ArrayBuffer, byteOffset, byteLength)
    return COMPILED ? unpack(bytes) : bytes
  }

  /** Parses the file in `engine`. Answers false if the animation was removed meanwhile. */
  async open(engine: Engine, bytes: Promise<Uint8Array>, alive: () => boolean): Promise<boolean> {
    const data = await bytes
    if (!alive()) return false
    const handle = (this.#handle = await engine.load(data))
    const { images, ...info } = engine.info(handle)
    this.#asked = engine.needs(handle)
    const loading = images && loadImages()
    info.warnings.push(...(await engine.extend(this.#asked)))
    if (loading) {
      const show = (it: Awaited<typeof loading>) => it.show(this, engine, handle, images, data, alive)
      info.warnings.push(...(await loading.then(show, (error) => [`images.js could not be loaded: ${error.message}`])))
    }
    if (!alive()) return engine.unload(handle), false
    this.engine = engine
    this.info = info
    this.options = { ...info.settings, ...this.options }
    this.#resized = true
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
  }

  /** Changes options. */
  apply(options: Partial<PlayerOptions>) {
    Object.assign(this.options, options)
    if (!this.engine) return
    const { speed = 1, direction = 1, loop = false, segment, bounce, frameRate = 'display' } = this.options
    const run = (cmd: Cmd, a: number, b?: number) => this.engine!.command(this.#handle, cmd, a, b)
    // Repeating what is so already changes nothing.
    run(Cmd.Speed, speed * direction)
    run(Cmd.Bounce, +!!bounce)
    run(Cmd.FrameRate, frameRate === 'display' ? 0 : frameRate === 'file' ? -1 : frameRate)
    run(Cmd.Loop, loop === true ? 0 : loop || 1)
    // `fit`, `align`, `maxPixels` and `maxPixelRatio`. The others must not make it draw everything again.
    if (/fit|align|max/.test(`${Object.keys(options)}`)) this.#resized = true
    this.dirty = true
    // Last, because these can fail, and one that does must not stop the other.
    try {
      if ('theme' in options) {
        this.engine.theme(this.#handle, options.theme ?? '')
        this.#gather()
      }
    } finally {
      if ('segment' in options) run(Cmd.Segment, ...this.#segment(segment))
    }
  }

  slot(name: string, json: string) {
    if (json) this.#slots.set(name, json)
    else this.#slots.delete(name)
    this.dirty = true
    const { engine } = this
    if (!engine) return
    engine.slot(this.#handle, name, json)
    this.#gather()
  }

  /** Gets the modules that a slot or a theme made necessary. */
  #gather() {
    const engine = this.engine!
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
    const marker = this.info!.markers.find(({ name }) => /^reduced.?motion$/i.test(name))
    this.command(Cmd.Pause)
    // A loop has no end worth showing; something that plays once was made to arrive somewhere.
    this.stills = (this.options.loop ? [0.5, 0.25, 0.75, 0] : [1, 0.5, 0.75, 0]).map((part) => [Cmd.SeekPart, part])
    if (marker) this.stills.unshift([Cmd.Seek, marker.start])
    this.#posing = true
  }

  /** Nothing moves it for a while, which counts as time or does not. */
  leave(counts: boolean) {
    this.engine?.command(this.#handle, Cmd.Leave, +counts)
  }

  /** Moves the clock to `now`. Answers `Tick` bits. */
  tick(now: number): number {
    const engine = this.engine!
    const bits = engine.tick(this.#handle, now)
    this.playing = !!(bits & Tick.Playing)
    this.frame = engine.frame
    this.loops = engine.loops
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
    if (!this.width) return false
    const fresh = !this.#px
    if (fresh) {
      this.#pxSize = this.width * this.height * 4
      this.#px = engine.alloc(this.#pxSize)
    }
    const posed = this.stills.length > 0
    let changed = posed
    let blank = true
    if (posed) {
      for (const still of [...this.stills, this.stills[0]!]) {
        engine.command(this.#handle, ...still)
        this.#render(engine, true)
        blank = !new Uint32Array(engine.bytes.buffer, this.#px, this.#pxSize >> 2).some(Boolean)
        if (engine.waits || !blank) break
      }
    } else changed = this.#render(engine, fresh)
    if (engine.waits) {
      // The canvas shows what it did until then. A new framebuffer has nothing to go on from.
      if (fresh) this.evict()
      return false
    }
    // Text may be all there is to see, so with fonts on their way the search is repeated.
    if (!blank || !this.#lettering) this.stills = []
    // It stands still, so this only asks for the frame.
    if (posed) this.tick(0)
    // The canvas may still show an older frame outside of what a fresh one covers.
    if (fresh || posed) engine.rect.set([0, 0, this.width, this.height])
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
    const letterer = await (await loadFonts()).hire(engine, this.#handle, this.url)
    if (this.engine === engine) this.#letterer = letterer
    else letterer.close()
  }

  #dismiss() {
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
    if (this.#file) release(this.url!)
    this.#file = undefined
    const { engine } = this
    this.#dismiss()
    if (!engine) return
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

  /** Takes the size of its canvas. */
  fit(engine: Engine) {
    const { fit = 'contain', align = [0.5, 0.5], maxPixelRatio = 2, maxPixels = 2_073_600 } = this.options
    const [w, h, ratio] = this.#target as [number, number, number]
    const scale = Math.min(1, maxPixelRatio / ratio, Math.sqrt(maxPixels / (w * h || 1)))
    const width = w && h && Math.max(1, Math.round(w * scale))
    const height = w && h && Math.max(1, Math.round(h * scale))
    this.#resized = false
    this.width = width
    this.height = height
    if (!width) return
    this.evict()
    engine.view(this.#handle, width, height, Math.max(0, fits.indexOf(fit)), align[0], align[1])
  }

  #present(engine: Engine) {
    const { width, height, surface } = this
    const { canvas } = surface
    const { buffer } = engine.bytes
    // A view into wasm memory, so presenting copies the damage and nothing else.
    if (this.#image?.data.buffer !== buffer) {
      this.#image = new ImageData(new Uint8ClampedArray(buffer as ArrayBuffer, this.#px, this.#pxSize), width, height)
    }
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    surface.context ??= canvas.getContext('2d', { willReadFrequently: cpuCanvas })!
    const [x, y, w, h] = engine.rect as unknown as [number, number, number, number]
    surface.context.putImageData(this.#image, 0, 0, x, y, w, h)
  }
}
