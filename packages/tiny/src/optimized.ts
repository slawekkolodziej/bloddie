/**
 * Unified player for compiled Lottie files, compiled Rive programs, and raw Lottie files.
 * Everything runs in one shared worker on one `engine.wasm` base, loading only the wasm-split modules each file needs.
 */
import { configure, Player as EnginePlayer, stats } from '../../player/src/index.ts'
import type { BloddiePlayer } from '../../player/src/element.ts'
import type { PlayerOptions } from '../../player/src/types.ts'
import type { Element, Kind } from '../../rive/src/teach.ts'
import { FORMAT, isCompiled } from '../format.ts'

export { configure, stats }

let engine: typeof EnginePlayer = EnginePlayer

export const Player = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
  const { src } = options
  const compiled = typeof src === 'string' && isCompiled(src)
  const player = new engine(canvas, options)
  // Kept results can be older than the player, or newer. The first picture stays.
  if (compiled) player.on('ready', (info) => {
    const { format = FORMAT } = info as { format?: number }
    if (format === FORMAT) return
    console.error(`bloddie: Optimize ${src} again with this version.`)
    player.destroy()
  })
  return player
} as unknown as typeof EnginePlayer

/** Plays what the element of another player cannot, whichever of both came first: bundlers may run them in any order. */
export function join(known: Element | undefined) {
  if (!known) return
  const { compiled, rivs } = known
  if (!compiled && !rivs) engine = known.Player as unknown as typeof EnginePlayer
  known.compiled = 'all'
  if (known.player) known.player(Player as unknown as Kind, true)
  else known.Player = Player as unknown as Kind
  for (const it of document.querySelectorAll<BloddiePlayer>('bloddie-player')) {
    const { src } = it
    // Those start over that the other one has tried. A string stays in its attribute.
    if (it.shadowRoot && src && !rivs?.some(([is]) => is(src)) && (typeof src === 'string' && isCompiled(src)) !== !!compiled) it.src = typeof src === 'string' ? null : src
  }
}
