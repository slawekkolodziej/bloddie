/**
 * `<bloddie-player>` of the player, for pages in which the plugin has put something into it: a picture of the first
 * frame, or elements that CSS moves. The player knows nothing about either; this only uses what everybody can.
 * build.ts takes the class from the player without its definition, which happens here.
 */
import { BloddiePlayer as Player } from 'bloddie/element'

/** A hundredth of the usual speed is enough to be told about frames, and nobody can see it. */
const ALMOST_STILL = 0.01

/** Only a browser can know this of pages that a server puts together. */
export const TWO = 'bloddie: A page can only have one player, but this one has compiled animations and others that need the engine. Import all of them with "render=raster", or none.'

export class BloddiePlayer extends Player {
  /** Whether it plays compiled files, or those as well as all others. Not known as long as it is that of `bloddie/riv`, and nothing for Lottie files has come. */
  static compiled: boolean | 'all' | undefined = false

  connectedCallback() {
    // In Chromium a shadow root alone makes all animations in the element start again.
    // The player for .riv files adds `rivs` and comes for its own. Until then, another player would take the canvas, and the picture would be gone.
    if (this.hasAttribute('data-css') || (!(BloddiePlayer as { rivs?: unknown }).rivs && /[.-]rivb\b/.test(this.src as string))) return
    const known = this.shadowRoot
    super.connectedCallback()
    if (!known) dress(this)
  }
}

/** Has to run in the task in which the element got its shadow root, before that is painted. */
function dress(element: BloddiePlayer) {
  const root = element.shadowRoot!
  const canvas = root.querySelector('canvas')!
  const still = element.querySelector<HTMLImageElement>(':scope>img[data-still]')
  if (!still) return
  // The canvas lies over the picture, which gives both their size. Its own box can hide it without a word about its style, which belongs to the page.
  const box = document.createElement('div')
  const veil = document.createElement('div')
  box.style.cssText = 'position:relative;width:100%;height:100%'
  veil.style.cssText = 'position:absolute;inset:0;height:100%'
  canvas.replaceWith(box)
  box.append(document.createElement('slot'), veil)
  veil.append(canvas)
  if (!element.player) return
  const motion = matchMedia('(prefers-reduced-motion:reduce)')
  if (motion.matches && element.hasAttribute('autoplay') && element.getAttribute('reduced-motion') !== 'ignore') rest(element, still, canvas, motion)
  else replace(element, still, veil)
}

/**
 * For who wants less motion the picture is all there is to see, so nothing is downloaded until a script uses the player.
 * That starts when its canvas comes near the viewport, and one without a box never does.
 */
function rest(element: BloddiePlayer, still: HTMLImageElement, canvas: HTMLCanvasElement, motion: MediaQueryList) {
  const { player } = element
  const wake = () => {
    if (canvas.style.display !== 'none') return
    canvas.style.display = ''
    Object.defineProperty(element, 'player', { writable: true, value: player })
    delete (element as Partial<BloddiePlayer>).addEventListener
    replace(element, still, canvas.parentElement!)
  }
  canvas.style.display = 'none'
  // `play()` and the other methods of the element ask for it, too. The property is there already, so it stays configurable.
  Object.defineProperty(element, 'player', { get: () => (wake(), player), set: (other) => (wake(), (element.player = other)) })
  element.addEventListener = (...args) => {
    if (args[0] === 'ready') wake()
    BloddiePlayer.prototype.addEventListener.apply(element, args)
  }
  motion.addEventListener('change', wake, { once: true })
}

/**
 * Hides the picture once the canvas has the same frame, and only then shows that: what is half transparent would be seen
 * twice as long as both are there, which lasts on a busy page. The canvas comes from another thread, so any earlier there
 * could be neither. The animation stands still until then, or it would jump. Without opacity the canvas still gets its
 * frames, and is still in the viewport.
 */
function replace(element: BloddiePlayer, still: HTMLImageElement, veil: HTMLElement) {
  const player = element.player!
  player.seek(Number(still.dataset.still))
  player.set({ speed: ALMOST_STILL })
  veil.style.opacity = '0'
  let timer: ReturnType<typeof setTimeout>
  const hide = () => {
    off()
    clearTimeout(timer)
    still.style.visibility = 'hidden'
    veil.style.opacity = ''
    const speed = element.getAttribute('speed')
    if (speed === null) player.set({ speed: player.info!.settings.speed })
    else element.attributeChangedCallback('speed', null, speed)
  }
  // Two frames later it is on the screen, too.
  const shown = () => requestAnimationFrame(() => requestAnimationFrame(hide))
  const off = player.on('frame', shown)
  element.addEventListener('ready', () => {
    // What does not play tells about no frames.
    if (element.player === player) return (timer = setTimeout(shown, 500))
    // Another animation has another first frame, and its own size.
    still.remove()
    veil.style.cssText = 'height:100%'
  })
}

// packages/tiny takes this out, and defines it when it knows its files.
if (typeof customElements === 'object') {
  const known = customElements.get('bloddie-player') as typeof BloddiePlayer | undefined
  if (!known) customElements.define('bloddie-player', BloddiePlayer)
  else known.player?.(Player.Player)
}

/** In a mixed app only some imported URLs have tapes. A new URL keeps its original reader. */
export function start(pairs: string) {
  if (!globalThis.document || !pairs) return
  const urls = pairs.split('|')
  const files = new Map<string, string>()
  for (let i = 0; i < urls.length; i += 2) files.set(new URL(urls[i]!, document.baseURI).href, urls[i + 1]!)
  const element = customElements.get('bloddie-player') as typeof BloddiePlayer
  const Base = element.Player
  element.Player = class extends Base {
    constructor(...args: ConstructorParameters<typeof Base>) {
      const [canvas, options] = args
      const src = typeof options.src === 'string' && files.get(new URL(options.src, document.baseURI).href)
      super(canvas, src ? { ...options, src } : options)
    }
  }
}

if (typeof customElements === 'object') start(document.querySelector<HTMLScriptElement>('script[data-linked]')?.dataset.linked ?? '')
