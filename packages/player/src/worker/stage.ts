/** Owns the engine and all animations: takes the page's messages, runs the one frame loop, answers with events. */
import { Cmd, filmMask, Listen, Op, rivMask, type FromWorker, type ToWorker, type WorkerEvents } from '../protocol.ts'
import { Animation, type Surface } from './animation.ts'
import { learn, pace } from './budget.ts'
import { Clock as FullClock } from './clock.ts'
import { Clock as LazyClock } from './ticker.ts'
import { Engine, EngineError, FULL, LostError, Tick, type Core } from './engine.ts'
import { expect, foresee, give, loadFilm, loadReel, loadScore } from './load.ts'

/** Framebuffers of animations nobody has seen for this long are freed. */
const EVICT_MS = 5000
/** Wasm memory never shrinks, so an engine without animations is dropped instead. */
const DROP_MS = 10_000
/** With more memory in use than this, a trap most likely means that there was no more, which on a phone comes early. */
const LARGE = 2 ** 27
/** Every trap leaks a little of the engine's stack and memory, so it is replaced after this many. */
const MAX_TRAPS = 5

export class Stage {
  #create: (wasmUrl: string | undefined) => Promise<Core>
  #wasmUrl: string | undefined
  #engine: Promise<Engine> | undefined
  /** The same once it is there. */
  #current: Engine | undefined
  #animations = new Map<number, Animation>()
  #surfaces = new Map<number, Surface>()
  #hidden = false
  #reduced = false
  #scheduled = false
  #events: FromWorker[] = []
  #sweeping = false
  #traps = 0
  /** Tells the page where the pictures are that it plays sounds for. */
  #hear: ((hidden: boolean, time: number) => void) | undefined
  #dropTimer: ReturnType<typeof setTimeout> | undefined
  #clock = new (FINISHED ? FullClock : LazyClock)((calls) => postMessage([[0, 'calls', [calls, performance.timeOrigin + performance.now()]]] satisfies FromWorker[]))
  #previous = 0
  /** Refreshes that went by, with those that were missed. */
  #ticks = 0
  /** Milliseconds of work in the last callback, or infinite if it was the last for now. */
  #worked = Infinity
  /** How much of that comes before frames are shown. */
  #cost = 0
  #wakeups = 0
  #renders = 0
  #busy = 0

  constructor(create: (wasmUrl: string | undefined) => Promise<Core>) {
    this.#create = create
    self.onmessage = ({ data }: MessageEvent<ToWorker[]>) => {
      for (const message of data) this.#handle(message)
      this.#wake()
      this.#flush()
    }
    // The page waits for a word from it.
    postMessage([])
  }

  #handle(message: ToWorker) {
    switch (message[0]) {
      case Op.Init:
        this.#wasmUrl = message[1]
        message[2].forEach(expect)
        // Downloads next to the first animation instead of after it.
        this.#load().catch(() => {})
        return
      case Op.Given:
        return give(message[1], message[2])
      case Op.Page:
        return this.#page(message[1], message[2])
      case Op.Add:
        return this.#add(message)
      case Op.Forget:
        return void this.#surfaces.delete(message[1])
      case Op.Calls:
        return this.#clock.heard(message[1].map((time) => time - performance.timeOrigin), message[2])
      case Op.Stats:
        return this.#stats()
    }
    const animation = this.#animations.get(message[1])
    if (!animation) return
    switch (message[0]) {
      case Op.Visible:
        animation.visible = message[2]
        return this.#moved(animation)
      case Op.Size:
        return this.#guard(animation, () => animation.resize(message[2], message[3], message[4]))
      case Op.Input:
        if (!ACTS) return
        // Without a machine nobody would ever take them out.
        if (!animation.engine || animation.options.stateMachine) animation.inputs.push(message)
        return animation.machine?.input()
      case Op.Listen:
        animation.listens = message[2]
        return
      case Op.Remove:
        return this.#remove(animation)
      case Op.Sound:
        if (FINISHED && !COMPILED_SOUND) return
        return void loadScore().then(({ follow }) => {
          this.#hear = follow(animation, message[2])
          this.#flush()
        })
    }
    if (animation.failed) return
    this.#guard(animation, () => {
      if (message[0] === Op.Command) animation.command(message[2], message[3])
      else if (message[0] === Op.Set) animation.apply(message[2])
      else animation.slot(message[2], message[3])
    })
  }

  #load(): Promise<Engine> {
    clearTimeout(this.#dropTimer)
    if (this.#engine) return this.#engine
    const loading = this.#create(this.#wasmUrl).then((core) => (this.#current = new Engine(core)))
    // A failed download may work for the next animation.
    loading.catch(() => {
      if (this.#engine === loading) this.#engine = undefined
    })
    return (this.#engine = loading)
  }

  #add([, id, key, canvas, source, options]: ToWorker & { 0: Op.Add }) {
    // Start the reader alongside the page audio script. Only Op.Sound opens a port.
    if (FINISHED && COMPILED_SOUND && options.sound) loadScore().catch(() => {})
    let surface = this.#surfaces.get(key)
    if (!surface) this.#surfaces.set(key, (surface = { canvas: canvas!, context: undefined }))
    let animation = new Animation(id, surface, source, options, (run, instead) => {
      if (ACTS && instead) {
        this.#animations.set(id, (animation = instead))
        this.#moved(animation)
      }
      if (run) this.#guard(animation, run)
      this.#wake()
      this.#flush()
      return this.#reduced
    })
    this.#animations.set(id, animation)
    const bytes = animation.bytes()
    const url = animation.url
    const riv = MAIN && url ? rivMask(url) : undefined
    const film = MAIN && url && riv === undefined ? filmMask(url) : undefined
    if (riv !== undefined) loadReel().catch(() => {})
    else if (film !== undefined) {
      if (film & (64 | 128 | 256)) loadFilm().catch(() => {})
    } else {
      const look = (content: string) => foresee(content, this.#wasmUrl)
      look(url ?? '')
      bytes.then((data) => data instanceof Uint8Array && look(new TextDecoder('latin1').decode(data))).catch(() => {})
    }
    this.#open(animation, bytes, this.#load())
  }

  /** Loads an animation into an engine, the first one or a replacement. */
  async #open(animation: Animation, bytes: Promise<Uint8Array>, loading: Promise<Engine>) {
    const current = () => this.#animations.get(animation.id) === animation && this.#engine === loading && !animation.failed
    const moved = !!animation.info
    try {
      const engine = await loading
      if (!current() || !(await animation.open(engine, bytes, current))) return
    } catch (error) {
      // An animation that was moved to a newer engine has nothing to say about the old one.
      if (this.#animations.get(animation.id) === animation && (this.#engine === loading || !this.#engine)) this.#fail(animation, error)
      return this.#flush()
    }
    if (!moved) this.#emit(animation, 'ready', animation.info!)
    // Before the commands that arrived while it was loading: those were given later.
    const begin = () => (this.#reduced && this.#respects(animation) ? animation.still() : animation.options.autoplay && animation.command(Cmd.Play))
    const steps = animation.setup(moved)
    if (!moved) steps.splice(1, 0, begin)
    for (const step of steps) if (!animation.failed) this.#guard(animation, step)
    // Those nobody sees come after all others.
    this.#moved(animation)
    this.#wake()
    this.#flush()
  }

  /** Whether it has to stand still for a user who wants less motion. */
  #respects({ options }: Animation) {
    return options.autoplay && options.reducedMotion !== 'ignore'
  }

  #page(hidden: boolean, reduced: boolean) {
    const changed = reduced !== this.#reduced
    this.#hidden = hidden
    this.#reduced = reduced
    for (const animation of this.#animations.values()) {
      this.#moved(animation)
      if (!changed || !animation.engine || animation.failed || !this.#respects(animation)) continue
      this.#guard(animation, () => (reduced ? animation.still() : animation.command(Cmd.Play)))
    }
  }

  /** Whether an animation may use time now. */
  #active({ visible, options }: Animation) {
    return !this.#hidden && (visible || options.offscreen === 'render')
  }

  /** The canvas or the whole page went in or out of view. */
  #moved(animation: Animation) {
    const active = this.#active(animation)
    if (ACTS) animation.machine?.awaken(active)
    if (active) return
    const { visible, options } = animation
    const { offscreen = 'pause', hiddenTab = 'pause' } = options
    this.#guard(animation, () => animation.leave(!(this.#hidden && hiddenTab === 'pause') && (visible || offscreen !== 'pause')))
    animation.seen = performance.now()
    this.#sweep()
  }

  #sweep() {
    if (this.#sweeping) return
    this.#sweeping = true
    setTimeout(() => {
      this.#sweeping = false
      for (const animation of this.#animations.values()) {
        if (!animation.framebuffer || this.#active(animation)) continue
        if (performance.now() - animation.seen >= EVICT_MS) animation.evict()
        else this.#sweep()
      }
    }, EVICT_MS + 100)
  }

  #remove(animation: Animation) {
    this.#animations.delete(animation.id)
    this.#guard(animation, () => animation.close())
    const { canvas } = animation.surface
    // Releases the backing store; the canvas itself stays for the next player.
    canvas.width = canvas.height = 1
    if (!this.#animations.size) {
      this.#dropTimer = setTimeout(() => (this.#engine = this.#current = undefined), DROP_MS)
    }
  }

  /** Something may have to be drawn. */
  #wake() {
    if (this.#scheduled) return
    for (const animation of this.#animations.values()) {
      if (this.#wants(animation)) {
        this.#scheduled = true
        this.#clock.request((now) => this.#frame(now), this.#previous, this.#cost)
        return
      }
    }
    this.#worked = Infinity
  }

  #wants(animation: Animation) {
    return (
      animation.engine &&
      !animation.failed &&
      // Preloaded animations draw one frame, so that they never scroll in empty.
      (this.#active(animation) ? animation.playing || animation.dirty : !this.#hidden && !animation.painted && animation.dirty)
    )
  }

  #frame(now: number) {
    this.#scheduled = false
    this.#wakeups++
    const passed = now - this.#previous
    // After a pause or much work, how long it took says nothing about the display.
    if (this.#worked < this.#clock.refresh / 2) this.#clock.passed(passed)
    const { refresh } = this.#clock
    const step = Math.round(passed / refresh) || 1
    // A turn may have come at any of the refreshes that went by. But if everybody always made up for that, all would
    // draw at once, miss the next refresh with that, and never begin to take turns.
    const late = this.#wakeups & 1 ? step : 1
    this.#ticks += step
    this.#previous = now
    // About twice a second, also where most refreshes get no frame.
    if (this.#ticks >> 5 > (this.#ticks - step) >> 5) {
      pace([...this.#animations.values()].filter((a) => a.playing && this.#active(a)), refresh, Animation.ahead ? 0.1 : 0.25)
    }
    const due: Animation[] = []
    for (const animation of this.#animations.values()) {
      animation.took = 0
      // Two that take longer than a refresh can miss the turns of one again and again.
      const starved = this.#ticks - animation.drawn >= animation.every * 2
      if (this.#wants(animation) && (animation.dirty || starved || (this.#ticks + animation.phase) % animation.every < late)) {
        animation.drawn = this.#ticks
        due.push(animation)
      }
    }
    const began = performance.now()
    let from = began
    const each = (animation: Animation, run: () => void) => {
      // A trap in one before may have taken its engine.
      if (animation.engine && !animation.failed) this.#guard(animation, run)
      if (ENGINE && animation.over === 8) {
        animation.over++
        this.#emit(animation, 'warning', 'Too much to draw: part of it was left out')
      }
      const until = performance.now()
      animation.took += until - from
      from = until
    }
    // First all that is shown now, at the same early moment of every refresh. Then there is time for the next frames.
    for (const animation of due) {
      const { dirty, next } = animation
      each(animation, () => this.#advance(animation, now))
      // First frames and new sizes are like no others, and what had none waiting draws two.
      animation.usual = !dirty && !animation.resized && (!!next || !Animation.ahead)
    }
    if (from - began > 0.1) this.#cost = learn(this.#cost, from - began, refresh)
    for (const animation of due) {
      // While something changes it all the time, what was drawn ahead would never be shown.
      if (Animation.ahead && animation.playing && this.#active(animation) && !animation.changed) {
        each(animation, () => animation.prepare(now + animation.every * refresh))
        animation.usual &&= !animation.resized
      }
      // More pixels take longer, and are found to be too much as soon as 2 megapixels are.
      if (animation.usual) animation.cost = learn(animation.cost, animation.took, refresh * Math.max(1, (animation.width * animation.height) / 2_073_600))
    }
    this.#busy += this.#worked = from - began
    this.#wake()
    this.#flush()
  }

  #advance(animation: Animation, now: number) {
    const { frame, loops, dirty, listens } = animation
    let bits = 0
    animation.changed = dirty
    if (animation.next) bits = animation.show()
    else {
      // What stands still only says where, since that may be another frame.
      if (!animation.playing || this.#active(animation)) bits = animation.tick(now)
      if (bits & Tick.Draw || dirty) bits = (bits & ~Tick.Draw) | (animation.draw() ? Tick.Draw : 0)
    }
    if (ACTS && bits & (Tick.Looped | Tick.Completed) && animation.machine) bits = animation.machine.played(bits)
    if (listens & Listen.Frame && animation.frame !== frame) this.#emit(animation, 'frame', animation.frame)
    if (listens & Listen.Loop && bits & Tick.Looped && animation.loops !== loops) this.#emit(animation, 'loop', animation.loops)
    if (bits & Tick.Draw) this.#renders++
    if (bits & Tick.Completed) this.#emit(animation, 'complete', undefined)
    // It stands still from now on, so it has to be sharp.
    if (!animation.playing && animation.drawnAt < 1) animation.dirty = true
  }

  /** Runs engine code for one animation, so that whatever goes wrong stays with it. */
  #guard(animation: Animation, run: () => void) {
    try {
      run()
    } catch (error) {
      // The engine said no to one request, such as an unknown slot. The animation itself is fine.
      if (error instanceof EngineError) this.#emit(animation, 'error', error.message)
      else this.#fail(animation, error)
    }
  }

  #fail(animation: Animation, error: unknown) {
    animation.failed = true
    animation.playing = false
    const trap = error instanceof WebAssembly.RuntimeError
    const full = trap && this.#current?.bytes.length! > LARGE
    this.#emit(animation, 'error', full ? FULL : (error as Error).message)
    if (trap || error instanceof LostError) this.#recover(animation, error, full)
  }

  /** After a trap: keeps the engine if it still works and is not `full`, otherwise moves the healthy animations to a new one. */
  #recover(broken: Animation, error: Error, full: boolean) {
    const healthy = [...this.#animations.values()].filter((a) => a.engine && !a.failed)
    if (!full && ++this.#traps < MAX_TRAPS && !/bounds/i.test(error.message)) {
      try {
        broken.close()
        healthy[0]?.probe()
        return
      } catch {
        // Then it is not just this animation.
      }
    }
    broken.abandon()
    this.#traps = 0
    this.#engine = this.#current = undefined
    const loading = this.#load()
    for (const animation of healthy) {
      animation.abandon()
      this.#open(animation, animation.bytes(), loading)
    }
  }

  #emit<K extends keyof WorkerEvents>(animation: Animation, type: K, detail: WorkerEvents[K]) {
    this.#events.push([animation.id, type, detail] as FromWorker)
  }

  /** All events of a frame travel in one message. */
  #flush() {
    if (!FINISHED || COMPILED_SOUND) this.#hear?.(this.#hidden, this.#previous)
    if (!this.#events.length) return
    postMessage(this.#events)
    this.#events = []
  }

  async #stats() {
    const engine = await this.#engine?.catch(() => undefined)
    const all = [...this.#animations.values()]
    const count = (test: (animation: Animation) => unknown) => all.filter(test).length
    const stats = {
      wakeups: this.#wakeups,
      renders: this.#renders,
      busy: this.#busy,
      loaded: count((a) => a.engine),
      visible: count((a) => a.engine && a.visible),
      playing: count((a) => a.playing && this.#active(a)),
      memory: engine?.bytes.length ?? 0,
      framebuffers: all.reduce((sum, a) => sum + a.framebuffer, 0),
      scale: Math.min(1, ...all.map((a) => a.drawnAt)),
    }
    postMessage([[0, 'stats', stats]] satisfies FromWorker[])
  }
}
