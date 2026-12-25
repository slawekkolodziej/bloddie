/**
 * `<bloddie-player>` of the player, for pages in which the plugin has put something into it: a picture of the first
 * frame, or elements that CSS moves. The player knows nothing about either; this only uses what everybody can.
 */
import { BloddiePlayer } from 'bloddie/element'

/** A hundredth of the usual speed is enough to be told about frames, and nobody can see it. */
const ALMOST_STILL = 0.01

/** Has to run in the task in which the element got its shadow root, before that is painted. */
function dress(element: BloddiePlayer) {
  const root = element.shadowRoot!
  const canvas = root.querySelector('canvas')!
  const slot = document.createElement('slot')
  if (element.hasAttribute('data-css')) return root.replaceChildren(slot)
  const still = element.querySelector<HTMLImageElement>(':scope>img[data-still]')
  if (!still) return
  // The canvas lies over the picture, which gives both their size.
  const box = document.createElement('div')
  box.style.cssText = 'position:relative;width:100%;height:100%'
  canvas.style.cssText += ';position:absolute;inset:0'
  canvas.replaceWith(box)
  box.append(slot, canvas)
  if (!element.player) return
  const motion = matchMedia('(prefers-reduced-motion:reduce)')
  if (motion.matches && element.hasAttribute('autoplay') && element.getAttribute('reduced-motion') !== 'ignore') rest(element, still, canvas, motion)
  else replace(element, still, canvas)
}

/**
 * For who wants less motion the picture is all there is to see, so nothing is downloaded until a script uses the player.
 * That starts when its canvas comes near the viewport, and one without a box never does.
 */
function rest(element: BloddiePlayer, still: HTMLImageElement, canvas: HTMLCanvasElement, motion: MediaQueryList) {
  const { player } = element
  const own = { configurable: true, enumerable: true }
  const wake = () => {
    if (canvas.style.display !== 'none') return
    canvas.style.display = ''
    Object.defineProperty(element, 'player', { ...own, writable: true, value: player })
    Reflect.deleteProperty(element, 'addEventListener')
    replace(element, still, canvas)
  }
  canvas.style.display = 'none'
  // `play()` and the other methods of the element ask for it, too.
  Object.defineProperty(element, 'player', { ...own, get: () => (wake(), player), set: (other) => (wake(), (element.player = other)) })
  element.addEventListener = (...args) => {
    if (args[0] === 'ready') wake()
    BloddiePlayer.prototype.addEventListener.apply(element, args)
  }
  motion.addEventListener('change', wake, { once: true })
}

/**
 * Hides the picture once the canvas shows the same frame. Both are there for a moment: the canvas comes from another
 * thread, and hiding the picture any earlier could show neither. The animation stands still until then, or the picture
 * would show through behind it.
 */
function replace(element: BloddiePlayer, still: HTMLImageElement, canvas: HTMLCanvasElement) {
  const player = element.player!
  player.seek(Number(still.dataset.still))
  player.set({ speed: ALMOST_STILL })
  let timer: ReturnType<typeof setTimeout>
  const hide = () => {
    off()
    clearTimeout(timer)
    still.style.visibility = 'hidden'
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
    canvas.style.position = 'static'
  })
}

// Those that are there have just become what they are.
if (globalThis.document) for (const element of document.querySelectorAll('bloddie-player')) dress(element)
// Later ones ask for their shadow root first.
const { prototype } = BloddiePlayer
const { attachShadow } = globalThis.Element?.prototype ?? {}
prototype.attachShadow = function (options) {
  queueMicrotask(() => dress(this))
  return attachShadow.call(this, options)
}

export * from 'bloddie/element'
