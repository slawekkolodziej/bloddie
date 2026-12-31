/** One animation: its options, its place in the engine and its canvas. */
import { Cmd, type Op, type Options, type Source, type ToWorker } from '../protocol.ts'
import type { AnimationInfo, PlayerOptions } from '../types.ts'
import { SMALLER, type Paced } from './budget.ts'
import { EngineError, Tick, type Engine } from './engine.ts'
import type { Letterer } from './fonts.ts'
import { acquire, loadFonts, loadImages, loadMachine, release } from './load.ts'
import type { Machine } from './machine.ts'

const fits = ['contain', 'cover', 'fill', 'none', 'scale-down']

/** Placing glyphs can show that others are missing, but not many times over. */
const MAX_ROUNDS = 4

/** What every device can draw and show soon. Larger canvases begin with it. */
const LARGE = 2_073_600

/**
 * Measured with 30 small and 8 large canvases: the default context is the cheapest in Chrome, where a CPU canvas costs
 * 1.7 times as much in total, and makes no difference in Firefox. In Safari it depends on the size, as it copies the
 * whole canvas after each frame: on a Mac, 40 small CPU canvases hold up the worker for half as long as others, but one
 * of 6.5 megapixels gets 33 frames a second instead of 74. ImageBitmaps are 3 to 10 times slower.
 */
export const cpuCanvas = /AppleWebKit(?!.*Chrome)/.test(navigator.userAgent)
/**
 * Whether large ones are the same: in WebKitGTK and WPE others crash in workers. Their user agent may say that it is a
 * Mac, but not their platform.
 */
export const cpuAlways = cpuCanvas && /^Linux/.test(navigator.platform)

/** What was drawn for this long and did not move can be sharp. */
const STILL_MS = 500

/** A frame that is drawn, but not shown yet. */
interface Ahead {
  bits: number
  frame: number
  loops: number
  playing: boolean
}

/** The canvas side of an animation, kept when a player is destroyed so that the next one can use it. */
export interface Surface {
  canvas: OffscreenCanvas
  context: OffscreenCanvasRenderingContext2D | undefined
  /** It is a CPU canvas because it was small in the beginning. */
  small?: boolean
}

export class Animation implements Paced {
  /** Whether it can draw what is shown only later. */
  static ahead = true
  // `declare` keeps those that get no value here out of the bundle.
  declare readonly id: number
  declare readonly surface: Surface
  declare readonly source: Source
  declare options: Options
  /**
   * Asks for a frame when something arrived. Can run something for this animation before, and put another one in its place.
   * Answers whether the user wants less motion.
   */
  declare readonly wake: (run?: () => void, instead?: Animation) => boolean
  declare machine: Machine | undefined
  /** What its state machine shows in its place now. */
  declare heir: Animation | undefined
  /** On the way from one state to the next, where frames mean nothing. */
  declare blends: boolean | undefined
  /** For its state machine, once that is there. */
  declare inputs: (ToWorker & { 0: Op.Input })[]
  cost = 0
  every = 1
  phase = 0
  patience = 1
  rest = 0
  scale = 1
  steps = 0
  level = 0
  strain = 0
  known: [number, number] = [0, 0]
  /** What it costs is known here, so it shows whether fewer pixels help. */
  measured = true
  /** The most pixels its canvas gets where the options say nothing. */
  most = 8_294_400
  /** The scale it is drawn at now. When it stands still that is always 1. */
  drawnAt = 1
  /** The last drawing began with a new size. */
  resized = false
  /** The refresh it last had a turn at. */
  drawn = 0
  /** Milliseconds it took since the last callback began. */
  took = 0
  /** Something other than the clock had changed it, or it drew nothing ahead: the last callback was not like others. */
  changed = false
  usual = false
  /** What the framebuffer has is for the next time. */
  next: Ahead | undefined
  declare engine: Engine | undefined
  declare info: AnimationInfo | undefined
  listens = 0
  visible = false
  playing = false
  /** Needs drawing even if the clock does not move. */
  dirty = true
  failed = false
  /** Whether `Engine.over` was seen, and one more once that is reported. */
  over = 0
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

  handle = 0
  /** When it was last drawn, and when that last changed its picture. Not the time now: with slow frames that is long ago. */
  #seen = 0
  #moved = 0
  /** What is in the framebuffer has another size. */
  #stale = false
  #px = 0
  #pxSize = 0
  #image: ImageData | undefined
  #memory: ArrayBufferLike | undefined
  target: [number, number, number] = [0, 0, 1]
  #large = false
  #resized = false
  slots = new Map<string, string>()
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
  /** What the framebuffer has and the canvas does not: left, top, right and bottom. */
  #owed: [number, number, number, number] | undefined

  constructor(id: number, surface: Surface, source: Source, options: Options, wake: Animation['wake']) {
    this.id = id
    this.surface = surface
    this.source = source
    this.options = options
    this.wake = wake
    if (ACTS) this.inputs = []
  }

  get framebuffer() {
    return this.#pxSize
  }

  /** Where it comes from, if not from the page itself. */
  get url() {
    return typeof this.source === 'string' && !/^[\s{]/.test(this.source) ? this.source : undefined
  }

  async bytes(): Promise<Uint8Array> {
    const { source } = this
    // A film may receive a Response. Its reader clones the stream in withImages.load.
    if (this.url) return (this.#file ??= acquire(this.url)) as Promise<Uint8Array>
    if (typeof source === 'string') return new TextEncoder().encode(source)
    // A buffer has no buffer of its own and no offset, which stands for all of it.
    const { buffer = source, byteOffset, byteLength } = source as Uint8Array
    return new Uint8Array(buffer as ArrayBuffer, byteOffset, byteLength)
  }

  /** Parses the file in `engine`. Answers false if the animation was removed meanwhile. */
  async open(engine: Engine, bytes: Promise<Uint8Array>, alive: () => boolean): Promise<boolean> {
    const [data, picked] = await Promise.all([bytes, MAIN ? engine.reader(this.url) : engine])
    if (!alive()) return false
    engine = MAIN && picked === engine && data instanceof Uint8Array && ((data[0] === 82 && data[1] === 73 && data[2] === 86 && data[3] === 69) || (!!this.url && /\.riv([?#]|$)/i.test(this.url)))
      ? await engine.riv(data, this.options.stateMachine, this.options.sound)
      : picked
    if (!alive()) return false
    const pre: [string[], number] = [[], 0]
    const handle = (this.handle = await engine.load(data, pre))
    const { images, ...info } = engine.info(handle)
    if (ENGINE) info.warnings.push(...pre[0])
    this.#asked = engine.needs(handle)
    const loading = images && (MAIN && typeof handle !== 'number' ? (engine as any).images : loadImages())
    info.warnings.push(...(await engine.extend(this.#asked & ~pre[1])))
    if (loading) {
      const show = (it: typeof import('./images.ts')) => it.show(this, engine, handle, images, data, alive)
      info.warnings.push(...(await loading.then(show, (error: Error) => [`images.js could not be loaded: ${error.message}`])))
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
    this.#touch()
    this.wake()
  }

  /** What makes a freshly opened file this animation. Separate steps, since one failing should not stop the rest. */
  setup(moved: boolean): (() => void)[] {
    const steps = [() => this.apply(this.options)]
    this.slots.forEach((json, name) => steps.push(() => this.slot(name, json)))
    if (moved) {
      const { playing, frame } = this
      steps.push(() => this.command(Cmd.Seek, frame))
      if (playing) steps.push(() => this.command(Cmd.Play))
    }
    for (const [cmd, a] of this.#early.splice(0)) steps.push(() => this.command(cmd, a))
    return steps
  }

  /** What waits is not what should come next any more. The canvas is still without it, so the clock has to be, too. */
  drop() {
    const { next } = this
    this.next = undefined
    if (next) this.engine?.command(this.handle, Cmd.Back)
  }

  #touch() {
    this.drop()
    this.dirty = true
  }

  command(cmd: Cmd, a = 0) {
    if (!this.engine) return void this.#early.push([cmd, a])
    this.#touch()
    if (cmd === Cmd.Play && this.#posing) this.engine.command(this.handle, Cmd.Stop)
    this.engine.command(this.handle, cmd, a)
    this.#posing = false
    this.stills = []
    // Pause, play and stop. The others leave it as it is.
    if (cmd <= Cmd.Stop) this.playing = cmd === Cmd.Play
  }

  /** Changes options. */
  apply(options: Partial<PlayerOptions>) {
    Object.assign(this.options, options)
    if (!this.engine) return
    this.#touch()
    const { speed = 1, direction = 1, loop = false, segment, bounce, frameRate = 'display' } = this.options
    const run = (cmd: Cmd, a: number, b?: number) => this.engine!.command(this.handle, cmd, a, b)
    // Repeating what is so already changes nothing.
    run(Cmd.Speed, speed * direction)
    run(Cmd.Bounce, +!!bounce)
    run(Cmd.FrameRate, frameRate === 'display' ? 0 : frameRate === 'file' ? -1 : frameRate)
    run(Cmd.Loop, loop === true ? 0 : loop || 1)
    // `fit`, `align`, `maxPixels` and `maxPixelRatio`. The others must not make it draw everything again.
    if (/fit|align|max/.test(`${Object.keys(options)}`)) this.#resized = true
    this.#allow()
    if ('stateMachine' in options) this.#act()
    // Last, because these can fail, and one that does must not stop the other.
    try {
      if ('theme' in options) {
        this.engine.theme(this.handle, options.theme ?? '')
        this.#gather()
      }
    } finally {
      if ('segment' in options) run(Cmd.Segment, ...this.#segment(segment))
    }
  }

  /** Starts the state machine it should have, and ends the one it has. */
  #act() {
    const { machine, options } = this
    if (ACTS) machine?.close(true)
    if (!options.stateMachine) return
    // Whether something moves is up to its states.
    if (ACTS) options.autoplay = false
    if (MAIN && typeof this.handle !== 'number') return void (this.engine as any).startMachine(this).catch(console.warn)
    loadMachine().then(({ run }) => run(this)).catch(console.warn)
  }

  /** Fewer pixels may help from now on, even if they did not at another size. */
  #allow() {
    this.steps = +(this.measured && this.options.adaptiveResolution !== false)
  }

  slot(name: string, json: string) {
    if (json) this.slots.set(name, json)
    else this.slots.delete(name)
    this.#touch()
    if (!this.engine) return
    this.engine.slot(this.handle, name, json)
    this.#gather()
  }

  /** Gets the modules that a slot or a theme made necessary. */
  #gather() {
    const engine = this.engine!
    const needs = engine.needs(this.handle)
    if (!(needs & ~this.#asked)) return
    this.#asked |= needs
    engine.extend(needs).then(() => this.refresh())
  }

  resize(width: number, height: number, ratio: number) {
    this.target = [width, height, ratio]
    this.#allow()
    this.#resized = true
    this.#touch()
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
    this.drop()
    this.engine?.command(this.handle, Cmd.Leave, +counts)
  }

  /** Moves the clock to `now`. Answers `Tick` bits. */
  intro = 0
  tick(now: number): number {
    const engine = this.engine!
    const bits = engine.tick(this.handle, now)
    this.intro = bits & 512
    if (ACTS && this.intro && !this.options.sound) (this.handle as unknown as { triggers?: number[] }).triggers = undefined
    this.playing = !!(bits & Tick.Playing)
    // On the way from one state to the next these are milliseconds.
    if (!ACTS || !this.blends) this.frame = engine.frame
    this.loops = engine.loops
    return bits
  }

  /** Rive state machines advance live events in tick(), so they cannot draw ahead. */
  get live() {
    return !!(ACTS && (this.intro || (this.machine && (this.handle as { names?: unknown })?.names)))
  }

  /** Draws what comes at `time`, for later. */
  prepare(time: number) {
    if (this.live) return
    const { frame, loops, playing } = this
    const bits = this.tick(time)
    this.next = { bits, frame: this.frame, loops: this.loops, playing: this.playing }
    Object.assign(this, { frame, loops, playing })
    if (!(bits & Tick.Draw)) return
    this.draw(true)
    // It lacks an image, which may be there when its time comes.
    if (this.engine!.waits) this.drop()
  }

  /** Shows what was drawn ahead. Answers what [[tick]] would have, with the bit for drawing only if there was any. */
  show(): number {
    const { bits, ...rest } = this.next!
    this.next = undefined
    Object.assign(this, rest)
    return (bits & ~Tick.Draw) | (this.#present(this.engine!) ? Tick.Draw : 0)
  }

  /** Draws the current frame, and shows it unless it is `ahead`. Answers false if there was nothing new. */
  draw(ahead = false): boolean {
    this.dirty = false
    const engine = this.engine!
    // Whoever stands still has time to be sharp.
    const scale = this.steps && this.playing && this.#seen - this.#moved < STILL_MS ? this.scale : 1
    if ((this.resized = this.#resized || scale !== this.drawnAt)) this.fit(engine, scale)
    // What is drawn already may lack something that came with a new module.
    if (this.#modules !== engine.modules) this.evict()
    this.#modules = engine.modules
    if (!this.width) return false
    const size = this.width * this.height * 4
    const fresh = this.#stale || !this.#px
    this.#stale = false
    if (!this.#px) this.#px = engine.alloc((this.#pxSize = size))
    const pose = this.stills[0]
    let changed = !!pose
    let blank = true
    if (pose) {
      for (const still of [...this.stills, pose]) {
        engine.command(this.handle, ...still)
        this.#render(engine, true)
        blank = !new Uint32Array(engine.bytes.buffer, this.#px, size >> 2).some(Boolean)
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
    if (pose) this.tick(0)
    // The canvas may still show an older frame outside of what a fresh one covers.
    if (fresh || pose) engine.rect.set([0, 0, this.width, this.height])
    // A new size changes all of it, moving or not, so that says nothing.
    if (!this.resized) {
      this.#seen = performance.now()
      if (changed) this.#moved = this.#seen
    }
    if (changed || fresh) {
      const [x, y, w, h] = engine.rect as unknown as [number, number, number, number]
      const [a, b, c, d] = this.#owed ?? [x, y, 0, 0]
      this.#owed = [Math.min(a, x), Math.min(b, y), Math.max(c, x + w), Math.max(d, y + h)]
    }
    return !ahead && this.#present(engine)
  }

  #render(engine: Engine, fresh: boolean): boolean {
    const size = this.width * this.height * 4
    let changed = engine.render(this.handle, fresh, this.#px, size)
    for (let i = 0; i < MAX_ROUNDS && !this.#lettering && engine.lacks(this.handle); i++) {
      const got = this.#letterer ? this.#letterer.supply() : this.#hire(engine)
      if (got === true) changed = engine.render(this.handle, false, this.#px, size) || changed
      else if (got) this.#await(got)
    }
    if (ENGINE) this.over |= engine.over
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
    const letterer = await (await loadFonts()).hire(engine, this.handle, this.url)
    if (this.engine === engine) this.#letterer = letterer
    else letterer.close()
  }

  /** Frees the pixels. The canvas keeps showing them; the next draw starts over. */
  evict() {
    this.#stale = false
    if (this.#px) this.engine?.free(this.#px, this.#pxSize)
    this.#px = this.#pxSize = 0
    this.#image = this.#owed = this.#memory = undefined
  }

  close() {
    if (this.#file) release(this.url!)
    this.#file = undefined
    const { engine } = this
    this.evict()
    this.abandon()
    engine?.unload(this.handle)
  }

  /** Forgets the engine without touching it: it is broken and about to be replaced. */
  abandon() {
    if (ACTS) this.machine?.close()
    this.#letterer?.close()
    this.#letterer = undefined
    this.#lettering = false
    this.engine = this.next = undefined
    this.evict()
  }

  /** Throws if the engine cannot answer for this animation any more. */
  probe() {
    this.engine!.info(this.handle)
  }

  #segment(segment: PlayerOptions['segment']): readonly [number, number] {
    if (typeof segment === 'string') {
      const marker = this.info!.markers.find(({ name }) => name === segment)
      if (!marker) throw new EngineError(`There is no marker named "${segment}"`)
      return [marker.start, marker.start + marker.duration]
    }
    return segment ?? [0, 0]
  }

  /** Takes the size of its canvas, or a part of that for a while. */
  fit(engine: Engine, part = 1) {
    this.drawnAt = part
    const { fit = 'contain', align = [0.5, 0.5], maxPixelRatio = 2, maxPixels = this.most } = this.options
    const [w, h, ratio] = this.target
    // In Safari a small canvas that is enlarged, as by a card that opens, loses frames with more than 2 megapixels. It has
    // no more when it stands still either: to tell the two apart would take more code than it is worth.
    const limit = this.steps && this.surface.small ? LARGE : maxPixels
    const scale = Math.min(1, maxPixelRatio / ratio, Math.sqrt(Math.min(maxPixels, limit) / (w * h)))
    let width = w && h && (Math.round(w * scale) || 1)
    let height = w && h && (Math.round(h * scale) || 1)
    const all = width
    this.#large = width * height > LARGE
    if (this.steps) {
      let more = 0
      while (width * height * 0.7 ** more > LARGE) more++
      // A larger one gets smaller more often, so that all of them can get down to 1 megapixel.
      this.steps = more + 2
      // It begins with 2, which every device can draw soon, and gets the others once it is known what a frame costs.
      if (this.playing && !this.cost) {
        this.level = -(this.strain = more)
        this.drawnAt = this.scale = part = SMALLER ** more
      }
    }
    if (part < 1) {
      // Both sides have to be whole. Of some sizes the one that keeps the shape best, or everything would move a little.
      const shape = height / width
      const most = width * (part + 0.04)
      let least = 1
      let side = (width = Math.ceil(width * part))
      do {
        const off = Math.abs(side * shape - Math.round(side * shape))
        if (off < least - 0.01) [least, width] = [off, side]
      } while (++side < most)
      height = Math.round(width * shape) || 1
    }
    const same = !this.#resized
    this.#resized = false
    this.width = width
    this.height = height
    if (!width) return
    // A smaller picture fits where the larger one was, and that one comes back.
    if (same && this.#px && width * height * 4 <= this.#pxSize) {
      this.#stale = true
      this.#image = this.#owed = undefined
    } else this.evict()
    engine.view(this.handle, width, height, Math.max(0, fits.indexOf(fit)), align[0], align[1], (ratio * scale * width) / all, width / all, same)
  }

  #present(engine: Engine): boolean {
    this.painted = true
    if (!this.#owed) return false
    const { width, height, surface } = this
    const { canvas } = surface
    const { buffer } = engine.bytes
    // A view into wasm memory, so presenting copies the damage and nothing else. When that has grown, Safari may throw
    // for asking the old image which memory it was.
    if (!this.#image || buffer !== this.#memory) {
      this.#memory = buffer
      this.#image = new ImageData(new Uint8ClampedArray(buffer as ArrayBuffer, this.#px, width * height * 4), width, height)
    }
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    // By the size it has with all its pixels, not by the one it begins with. It stays the same kind for good, and a canvas
    // can be handed over only once.
    surface.context ??= canvas.getContext('2d', { willReadFrequently: (surface.small = cpuCanvas && !this.#large) || cpuAlways })!
    const [x, y, right, bottom] = this.#owed
    this.#owed = undefined
    surface.context.putImageData(this.#image, 0, 0, x, y, right - x, bottom - y)
    return true
  }
}
