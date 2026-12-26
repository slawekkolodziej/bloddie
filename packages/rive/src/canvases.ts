/** A canvas for each player of an element, where several share it. */
import type { PlayerOptions } from '../../player/src/types.ts'

export type Kind = new (canvas: HTMLCanvasElement, options: PlayerOptions) => object

/** Those of an element, by player: once a canvas belongs to the worker of one, no other can have it. */
const canvases = new WeakMap<HTMLCanvasElement, Map<Kind | undefined, HTMLCanvasElement>>()
export function canvasFor(player: Kind, canvas: HTMLCanvasElement, other: Kind | undefined) {
  let all = canvases.get(canvas)
  if (!all) {
    let first = player
    try {
      canvas.width = canvas.width
    } catch {
      first = other!
    }
    canvases.set(canvas, (all = new Map([[first, canvas]])))
  }
  let own = all.get(player)
  if (!own) {
    const fresh = (own = canvas.cloneNode() as HTMLCanvasElement)
    all.set(player, fresh)
    // A player that is made of several asks once more, for one of them.
    canvases.set(fresh, all)
    // The element only knows its first one.
    new MutationObserver(() => (fresh.style.cssText = canvas.style.cssText)).observe(canvas, { attributeFilter: ['style'] })
  }
  if (!own.parentNode) for (const it of all.values()) it.replaceWith(own)
  return own
}
