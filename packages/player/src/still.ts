/**
 * A picture of the first frame, there before any script: an `<img>` in `<bloddie-player>`, as the build
 * tools write it. Only in the player for compiled animations.
 */
import { Player } from './index.js'
import type { PlayerOptions } from './types.ts'

export const css = 'div{position:relative;width:100%;height:100%}div>canvas{position:absolute;inset:0}'

const stillOf = (element: Element) => element.querySelector<HTMLImageElement>(':scope>img[data-still]')

/** Puts the picture and the canvas over it in one box, which gets its size from the picture. */
export function stack(element: Element, canvas: HTMLCanvasElement) {
  if (!stillOf(element)) return
  const box = document.createElement('div')
  canvas.replaceWith(box)
  box.append(document.createElement('slot'), canvas)
}

/** Another animation has another first frame. From now on the canvas gives the box its size. */
export function drop(element: Element, canvas: HTMLCanvasElement) {
  stillOf(element)?.remove()
  canvas.style.position = 'static'
}

/**
 * Creates the player, unless a user who wants less motion is fine with the picture until somebody has `asked`
 * for more.
 *
 * The canvas replaces the picture once it shows the same frame. Both are there for a moment: the canvas comes
 * from another thread, and hiding the picture any earlier could show neither. The animation stands still until
 * then, or the picture would show through behind it.
 */
export function begin(element: Element, canvas: HTMLCanvasElement, options: PlayerOptions, asked?: boolean) {
  const still = stillOf(element)
  if (!still) return new Player(canvas, options)
  let { autoplay: go, reducedMotion } = options
  if (go && !asked && reducedMotion !== 'ignore' && matchMedia('(prefers-reduced-motion:reduce)').matches) return
  still.style.visibility = ''
  const player = new Player(canvas, { ...options, autoplay: false })
  const frame = still.dataset.still
  if (frame) player.seek(Number(frame))
  // What is asked for meanwhile counts from then on.
  const wait = () => (go = false)
  Object.assign(player, { play: () => (go = true), pause: wait, stop: wait })
  player.on('shown' as 'ready', () => {
    const swap = () => {
      // It stays, invisible, as what the size comes from.
      still.style.visibility = 'hidden'
      for (const own of ['play', 'pause', 'stop']) Reflect.deleteProperty(player, own)
      if (go) player.play()
    }
    requestAnimationFrame(() => requestAnimationFrame(swap))
  })
  return player
}
