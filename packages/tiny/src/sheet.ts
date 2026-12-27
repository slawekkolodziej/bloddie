/**
 * `Player` for an animation that only CSS moves. All of its parts take their timing from one element, the stage, so this writes there, and
 * the browser does the rest. With each change they start over together, at the time where they were: that keeps them in step.
 */
import { widths } from '../../core/src/elements.ts'
import { inShadow } from '../../core/src/stage.ts'
import type { AnimationInfo, LiveOptions, PlayerEvents, PlayerOptions } from '../../player/src/types.ts'

/** An animation of the build. `facts`: see `factsOf` in packages/core/src/sheets.ts. */
export interface Sheet {
  html: string
  css: string
  facts: string
}

const absolute = (url: string) => new URL(url, document.baseURI).href
const styles = (text: string) => {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(text)
  return sheet
}

const sheets = new Map<string, Sheet & { made?: CSSStyleSheet }>()
let common: CSSStyleSheet | undefined

/** For which file of the project each of them stands. */
export function know(all: (Sheet & { src: string })[]) {
  for (const it of all) sheets.set(absolute(it.src), it)
}

/** Whatever these would do only a player can. */
const LACKS = /^(segment|theme|frameRate|stateMachine)$/

/** The position is a part of the way, as the file has it, and how many times it has been gone. */
type Place = readonly [at: number, turn: number]

const placeOf = (part: Element | undefined): Place | undefined => {
  const { progress, currentIteration } = part?.getAnimations()[0]?.effect!.getComputedTiming() ?? {}
  return progress == null ? undefined : [progress, currentIteration!]
}

const moving = (stage: Element) => [...stage.querySelectorAll('div')].find((it) => it.getAnimations()[0])
const stageIn = (box: Element) => box.querySelector<HTMLElement>(':scope>div>div')!

/** Where the elements that a server wrote are, before anything stops them. */
export const place = (host: Element) => placeOf(moving(stageIn(host.querySelector(':scope>div')!)))

export class Player {
  readonly canvas: HTMLCanvasElement
  readonly info: AnimationInfo
  #options: PlayerOptions
  #box: Element
  /** What is in the place of the canvas. */
  #stand: Element
  #stage: HTMLElement
  #parts: HTMLElement[]
  /** The last place that was written. */
  #place: Place = [0, 0]
  #rests: [loop: number, once: number]
  #handlers: { [type: string]: Set<(detail: any) => void> } = {}
  #paused = true
  /** The next `play()` starts at the beginning. */
  #over = false
  #seen = false
  /** Its images are there. */
  #whole = true
  #frame = 0
  #end = new AbortController()
  #eye: IntersectionObserver

  constructor(canvas: HTMLCanvasElement, options: PlayerOptions) {
    this.canvas = canvas
    const root = canvas.getRootNode() as ShadowRoot
    const { host } = root
    const src = options.src as string
    const { signal } = this.#end
    const sheet = sheets.get(absolute(src))
    const own = src === host.getAttribute('data-css')
    const [width, height, first, last, rate, loop, once, loops, speed, bounce] = (sheet?.facts ?? (own ? src : '1 1 0 1 1 0 0 0 1 0')).split(' ').map(Number) as [number, number, number, number, number, number, number, number, number, number]
    this.#rests = [loop, once]
    this.info = {
      width, height, frameRate: rate, firstFrame: first, lastFrame: last, duration: (last - first) / rate, markers: [], themes: [], background: undefined, warnings: [],
      settings: { autoplay: false, loop: loops > 1 ? loops : !loops, speed: Math.abs(speed), direction: speed < 0 ? -1 : 1, bounce: !!bounce, stateMachine: false },
    }
    this.#options = { ...this.info.settings, ...options }
    if (own) {
      this.#stand = document.createElement('slot')
      this.#box = host.querySelector(':scope>div')!
      this.#box.querySelector('div')!.style.contentVisibility = 'visible'
    } else {
      this.#stand = this.#box = document.createElement('div')
      this.#box.innerHTML = `<div><div>${sheet?.html ?? ''}</div></div>`
      // What a strict policy does not take from a text it takes from a script.
      for (const it of this.#box.querySelectorAll<HTMLElement>('[data-style]')) it.style.cssText = it.dataset.style!
      root.adoptedStyleSheets = [root.adoptedStyleSheets[0]!, (common ??= styles(inShadow)), ...(sheet ? [(sheet.made ??= styles(sheet.css))] : [])]
      canvas.style.aspectRatio ||= `${width}/${height}`
      this.#refuse(options)
    }
    canvas.replaceWith(this.#stand)
    // It gives the size.
    if (!own) this.#box.prepend(canvas)
    this.#stage = stageIn(this.#box)
    this.#parts = [...this.#stage.querySelectorAll('div')]
    this.#stage.style.setProperty('--r', `${width / height}`)
    this.#look()
    this.#put((own && (host as { at?: Place }).at) || this.#start())
    // Later it starts as any other.
    Object.assign(host, { at: undefined })

    const heard = (type: string, tell: (event: AnimationEvent) => void) =>
      this.#stage.addEventListener(type as 'animationend', (event) => {
        // Each property that moves is an animation of its own.
        if (event.target === this.#part && event.animationName === (this.#part!.getAnimations()[0] as CSSAnimation | undefined)?.animationName) tell(event)
      }, { signal })
    heard('animationiteration', () => {
      const turns = this.#now()[1] / (this.#options.bounce ? 2 : 1)
      if (Number.isInteger(turns)) this.#tell('loop', turns)
    })
    heard('animationend', () => {
      if (this.#paused) return
      this.#over = this.#paused = true
      this.#run()
      this.#tell('complete')
    })
    // Out of sight nothing moves, and what plays once waits there. Not every browser does that by itself.
    this.#eye = new IntersectionObserver(([it]) => {
      this.#seen = it!.isIntersecting
      this.#run()
    })
    this.#eye.observe(host)
    document.addEventListener('visibilitychange', () => this.#run(), { signal })
    const motion = matchMedia('(prefers-reduced-motion:reduce)')
    const begin = () => (motion.matches && this.#options.reducedMotion !== 'ignore' ? this.#rest() : this.play())
    if (options.autoplay) {
      motion.addEventListener('change', begin, { signal })
      begin()
    }
    const images = [...this.#stage.querySelectorAll('image')].map((it) => Object.assign(new Image(), { src: it.getAttribute('href') }).decode().catch(() => {}))
    if (images.length && !own && host.querySelector('[data-still]')) this.#wait(images)
    // Later, as with every player: whoever listens may come right after this.
    setTimeout(() => {
      if (sheet || own) this.#tell('ready', this.info)
      else this.#tell('error', new Error(`This player only plays imported files, so it can't play a new src. Use the engine: import 'bloddie/element'`))
    })
  }

  play() {
    if (this.#over) this.#put(this.#start())
    this.#paused = false
    this.#run()
  }

  pause() {
    this.#paused = true
    this.#run()
  }

  stop() {
    this.pause()
    this.#put(this.#start())
  }

  seek(frame: number) {
    const { firstFrame: first, lastFrame: last } = this.info
    this.#put([(Math.min(last - 1, Math.max(first, frame)) - first) / (last - first), this.#over ? 0 : this.#now()[1]])
  }

  set(options: Partial<LiveOptions>) {
    this.#refuse(options)
    let [at, turn] = this.#now()
    const { bounce } = this.#options
    const back = this.#back()
    Object.assign(this.#options, options)
    if (!this.#options.bounce !== !bounce) turn = bounce ? turn >> 1 : turn * 2
    this.#look()
    // From its end, it can go back.
    const over = this.#over && back === this.#back()
    this.#put([at, turn])
    this.#over = over
    this.#run()
  }

  setSpeed(speed: number) {
    this.set({ speed })
  }

  setSegment(segment: PlayerOptions['segment']) {
    this.set({ segment })
  }

  setSlot(name: string, value: object | null) {
    const color = (value as { k: number[] } | null)?.k
    this.#stage.style.setProperty(`--bloddie-${name.replace(/[^\w-]/gu, '-')}`, color ? `rgb(${color.slice(0, 3).map((it) => it * 255)})` : '')
  }

  stateMachineStart() {
    this.set({ stateMachine: true })
  }

  stateMachineStop() {}

  stateMachineSetInput() {
    this.stateMachineStart()
  }

  stateMachineFireEvent() {
    this.stateMachineStart()
  }

  on<K extends keyof PlayerEvents>(type: K, handler: (detail: PlayerEvents[K]) => void): () => void {
    const all = (this.#handlers[type] ??= new Set())
    all.add(handler)
    if (type === 'frame' && !this.#frame) this.#watch()
    return () => void all.delete(handler)
  }

  destroy() {
    this.#end.abort()
    this.#eye.disconnect()
    this.#handlers = {}
    // For the next one.
    this.#stand.replaceWith(this.canvas)
  }

  /** The picture of the first frame stays until all others are there. */
  async #wait(images: Promise<void>[]) {
    const slot = document.createElement('slot')
    this.canvas.replaceWith(slot)
    this.#whole = false
    this.#stage.style.visibility = 'hidden'
    await Promise.all(images)
    slot.replaceWith(this.canvas)
    this.#whole = true
    this.#stage.style.visibility = ''
    this.#run()
  }

  /** The one that tells about time. */
  get #part() {
    return moving(this.#stage)
  }

  #tell(type: string, detail?: unknown) {
    if (type === 'error' && !this.#handlers.error?.size) console.error('bloddie:', detail)
    this.#handlers[type]?.forEach((handler) => handler(detail))
  }

  /** Only while somebody listens. */
  #watch() {
    let last = -1
    const look = () => {
      this.#frame = this.#handlers.frame?.size ? requestAnimationFrame(look) : 0
      const { firstFrame, lastFrame } = this.info
      const frame = Math.min(firstFrame + this.#now()[0] * (lastFrame - firstFrame), lastFrame - 1)
      if (frame !== last) this.#tell('frame', (last = frame))
    }
    this.#frame = requestAnimationFrame(look)
  }

  #refuse(options: Partial<PlayerOptions>) {
    const name = Object.keys(options).find((it) => (LACKS.test(it) && options[it as 'theme'] && options[it as 'theme'] !== 'display') || options[it as 'fit'] === 'fill')
    if (name) console.error(`bloddie: CSS can't change "${name}". Add "&render=raster" to the import, or render="raster" to the tag.`)
  }

  #back() {
    const { speed, direction } = this.#options
    return speed! * direction! < 0
  }

  #start = (): Place => [+this.#back(), 0]

  #now = () => placeOf(this.#part) ?? this.#place

  /** Stands still where there is something to see. */
  #rest() {
    this.pause()
    this.#put([this.#rests[this.#options.loop ? 0 : 1], 0])
    this.#over = true
  }

  #look() {
    const { fit, align } = this.#options
    const { style } = this.#stage
    style.setProperty('--w', (widths(this.info.width)[fit!] ?? '').slice(4))
    style.setProperty('--x', `${align?.[0] ?? ''}`)
    style.setProperty('--y', `${align?.[1] ?? ''}`)
  }

  /** All parts start over, so the delay is where they are, whatever was before. */
  #put([at, turn]: Place) {
    const { speed, bounce, loop } = this.#options
    const { style } = this.#stage
    const back = this.#back()
    const ms = (this.info.duration * 1000) / (Math.abs(speed!) || 1)
    const name = (name: string) => this.#parts.forEach((it) => (it.style.animationName = name))
    this.#place = [at, turn]
    this.#over = false
    name('none')
    style.animationDuration = `${ms}ms`
    // There and back is one loop, but two for CSS. One that is on its way ends.
    style.animationIterationCount = loop === true ? 'infinite' : `${Math.max((loop || 1) * (bounce ? 2 : 1), turn + 1)}`
    style.animationDirection = bounce ? (back ? 'alternate-reverse' : 'alternate') : back ? 'reverse' : 'normal'
    style.animationDelay = `${-(turn + (back !== (!!bounce && turn % 2 > 0) ? 1 - at : at)) * ms}ms`
    // Now they are gone, and the next ones start together.
    void this.#stage.offsetWidth
    name('')
  }

  #run() {
    const { speed, offscreen = 'pause', hiddenTab } = this.#options
    const waits = this.#paused || !this.#whole || !speed || !(this.#seen || offscreen !== 'pause') || (document.hidden && hiddenTab !== 'continue')
    this.#stage.style.animationPlayState = waits ? 'paused' : 'running'
  }
}
