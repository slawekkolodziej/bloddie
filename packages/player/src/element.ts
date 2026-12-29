/** Registers `<bloddie-player>`. The only module of the package that does something on import. */
import { Player } from './index.js'
import type { Fit, LiveOptions, PlayerOptions } from './types.ts'

const number = (value: string) => (Number.isFinite(+value) ? +value : undefined)
const pair = (value: string) => {
  const numbers = value.split(/[\s,]+/).map(Number)
  return numbers.length === 2 && numbers.every(Number.isFinite) ? (numbers as [number, number]) : undefined
}
const flag = (value: string) => value !== 'false'

/** Attributes that map to options, all changeable while playing. */
const live: { [name: string]: (value: string) => Partial<LiveOptions> } = {
  loop: (v) => ({ loop: v && v !== 'true' ? (number(v) ?? false) : true }),
  speed: (v) => ({ speed: number(v) }),
  direction: (v) => ({ direction: v === '-1' || v === 'reverse' ? -1 : 1 }),
  bounce: (v) => ({ bounce: flag(v) }),
  segment: (v) => ({ segment: pair(v) ?? (v || null) }),
  theme: (v) => ({ theme: v }),
  fit: (v) => ({ fit: v as Fit }),
  align: (v) => ({ align: pair(v) }),
  'frame-rate': (v) => ({ frameRate: number(v) ?? (v as 'file') }),
  offscreen: (v) => ({ offscreen: v as 'pause' }),
  'hidden-tab': (v) => ({ hiddenTab: v as 'pause' }),
  'reduced-motion': (v) => ({ reducedMotion: v as 'respect' }),
  'max-pixel-ratio': (v) => ({ maxPixelRatio: number(v) }),
  'max-pixels': (v) => ({ maxPixels: number(v) }),
  'adaptive-resolution': (v) => ({ adaptiveResolution: flag(v) }),
  ...((ENGINE || COMPILED_SOUND) && {
    sound: (v) => ({ sound: flag(v) }),
    volume: (v) => ({ volume: number(v) }),
  }),
  ...(ENGINE && {
    'state-machine': (v) => ({ stateMachine: flag(v) && (v || true) }),
    'open-urls': (v) => ({ openUrls: flag(v) && (!v || v.split(/[\s,]+/)) }),
  }),
}

/** What an attribute goes back to when it is removed. */
const defaults: Partial<LiveOptions> = {
  loop: false,
  speed: 1,
  direction: 1,
  bounce: false,
  segment: null,
  theme: null,
  fit: 'contain',
  align: [0.5, 0.5],
  frameRate: 'display',
  offscreen: 'pause',
  hiddenTab: 'pause',
  reducedMotion: 'respect',
  maxPixelRatio: 2,
  // That depends on what plays it.
  maxPixels: undefined,
  adaptiveResolution: true,
  ...((ENGINE || COMPILED_SOUND) && { sound: false, volume: 1 }),
  ...(ENGINE && { stateMachine: null, openUrls: false }),
}

function read(name: string, value: string | null): Partial<LiveOptions> {
  const options = live[name]!(value ?? '') as Record<string, unknown>
  for (const key in options) {
    if (value === null || options[key] === undefined) options[key] = defaults[key as keyof LiveOptions]
  }
  return options
}

let sheet: CSSStyleSheet | undefined

/** `<script>` on a server may import this file too, where there is nothing to extend. */
const Base = globalThis.HTMLElement ?? (class {} as typeof HTMLElement)

/**
 * `<bloddie-player src="hello.json" autoplay loop></bloddie-player>`
 *
 * Attributes are the options of `Player` in kebab-case. `width` and `height` reserve the aspect ratio,
 * as on `<img>`; the size itself comes from CSS. Fires `ready`, `loop`, `complete`, `frame`,
 * `error` and those of state machines as events that do not bubble, with the value in `detail`.
 */
export class BloddiePlayer extends Base {
  static observedAttributes = ['src', 'width', 'height', ...Object.keys(live)]
  /** What plays. `bloddie/riv` puts one here that also knows .riv files. */
  static Player = Player
  /** Only `bloddie/riv` has it, if it came first: it takes the player for Lottie files. */
  declare static player?: (one: typeof Player) => void

  /** The player behind this element, for `seek()` and the rest. Exists while it is in the document. */
  player: Player | undefined
  /** For components that come later: the last `ready`, `complete` and `error` with their values. Whoever passes one on takes it out. */
  readonly past = new Map<string, unknown>()
  #canvas: HTMLCanvasElement | undefined
  #source: PlayerOptions['src'] | undefined
  /** Event types that are for here: these, and what somebody listens to. */
  #heard = new Set(['ready', 'loop', 'complete'])

  /** Like the `src` attribute, but also takes an object or bytes. */
  get src(): PlayerOptions['src'] | null {
    return this.#source ?? this.getAttribute('src')
  }

  set src(source: PlayerOptions['src'] | null) {
    this.#source = typeof source === 'string' ? undefined : (source ?? undefined)
    if (typeof source === 'string') this.setAttribute('src', source)
    else this.#restart()
  }

  connectedCallback() {
    if (!this.#canvas) {
      if (!sheet) {
        sheet = new CSSStyleSheet()
        // Not a <style>: that would need an exception in a strict Content-Security-Policy.
        sheet.replaceSync(':host{display:block}:host([hidden]){display:none}canvas{display:block;width:100%;height:100%}')
      }
      const root = this.attachShadow({ mode: 'open' })
      root.adoptedStyleSheets = [sheet]
      this.#canvas = root.appendChild(document.createElement('canvas'))
      this.#reserve()
    }
    // Moving an element disconnects and connects it; the player survives that.
    if (!this.player) this.#restart()
  }

  disconnectedCallback() {
    queueMicrotask(() => {
      if (this.isConnected) return
      this.player?.destroy()
      this.player = undefined
    })
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null) {
    // Vue and Svelte write all attributes once more when they take over the page of a server.
    if (old === value && !this.#source) return
    if (name === 'src') {
      this.#source = undefined
      if (this.isConnected) this.#restart()
    } else if (name === 'width' || name === 'height') this.#reserve()
    else this.player?.set(read(name, value))
  }

  addEventListener(...args: Parameters<HTMLElement['addEventListener']>) {
    const [type] = args
    // They cost a message each, so the player only hears about them once somebody asks.
    if (!this.#heard.has(type)) this.#forward(type)
    this.#heard.add(type)
    super.addEventListener(...args)
  }

  play() {
    this.player?.play()
  }

  pause() {
    this.player?.pause()
  }

  stop() {
    this.player?.stop()
  }

  #forward(type: string) {
    // The player knows none of the browser's own, and never calls for them.
    this.player?.on(type as 'frame', (detail) => this.#fire(type, detail))
  }

  #fire(type: string, detail?: unknown) {
    if (/ready|complete|error/.test(type)) this.past.set(type, detail)
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }

  /** The aspect ratio from the attributes, or from the file once it is known. */
  #reserve() {
    const canvas = this.#canvas
    if (!canvas) return
    const width = Number(this.getAttribute('width')) || this.player?.info?.width
    const height = Number(this.getAttribute('height')) || this.player?.info?.height
    if (width && height) canvas.style.aspectRatio = `${width} / ${height}`
  }

  #restart() {
    this.player?.destroy()
    this.player = undefined
    this.past.clear()
    const { src } = this
    if (!src || !this.#canvas) return
    const options: PlayerOptions = { src, autoplay: this.hasAttribute('autoplay') }
    const preload = this.getAttribute('preload')
    if (preload) options.preload = preload
    if (/^(high)?$/.test(this.getAttribute('priority') ?? 'low')) options.priority = 'high'
    for (const name in live) if (this.hasAttribute(name)) Object.assign(options, read(name, this.getAttribute(name)))
    const player = (this.player = new (this.constructor as typeof BloddiePlayer).Player(this.#canvas, options))
    player.on('ready', () => this.#reserve())
    player.on('error', (error) => {
      if (this.#heard.has('error')) return
      console.error('bloddie:', error)
      this.#fire('error', error)
    })
    this.#heard.forEach((type) => this.#forward(type))
  }
}

const registry = globalThis.customElements
const known = registry?.get('bloddie-player') as typeof BloddiePlayer | undefined
// That of `bloddie/riv` waits for this one.
if (known) known.player?.(Player)
else registry?.define('bloddie-player', BloddiePlayer)

declare global {
  interface HTMLElementTagNameMap {
    'bloddie-player': BloddiePlayer
  }
}
