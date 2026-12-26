/**
 * The players for what `optimize()` gives: compiled files, and others for the engine. Each kind has the page's side of the player to itself, so a page only
 * downloads the workers and wasm of the kinds that it has. The code is there twice, which packs to next to nothing: see `COMPILED` in build.ts.
 */
import { Player as Engine } from '../../player/src/index.ts'
import { configure, Player as Small } from 'compiled:../../player/src/index.ts'
import type { PlayerOptions } from '../../player/src/types.ts'
import { FORMAT, isCompiled } from '../format.ts'

// Those of 'bloddie' are of another copy, which plays nothing here.
export { configure, stats } from '../../player/src/index.ts'

// The worker does not know where it is.
configure({ wasmUrl: new URL('./plugins/compiled/all-slots.wasm', import.meta.url) })

/** Which of them has a canvas, as that cannot get out of its worker. */
const kinds = new WeakMap<HTMLCanvasElement, typeof Engine>()

export const Player = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
  const { src } = options
  const Kind = typeof src === 'string' && isCompiled(src) ? Small : Engine
  if ((kinds.get(canvas) ?? Kind) !== Kind) throw new Error('bloddie: An element cannot change from a compiled file to another one, or back. Make a new <bloddie-player>.')
  kinds.set(canvas, Kind)
  const player = new Kind(canvas, options)
  // Kept results can be older than the player, or newer. The first picture stays.
  if (Kind === Small) player.on('ready', (info) => {
    const { format = FORMAT } = info as { format?: number }
    if (format === FORMAT) return
    console.error(`bloddie: ${src} was compiled by another version of bloddie. Optimize it again.`)
    player.destroy()
  })
  return player
} as unknown as typeof Engine
