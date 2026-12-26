/**
 * The players for what `optimize()` gives: compiled files, and others for the engine. Each kind has the page's side of the player to itself, so a page only
 * downloads the workers and wasm of the kinds that it has. The code is there twice, which packs to next to nothing: see `COMPILED` in build.ts.
 */
import { Player as Engine } from '../../player/src/index.ts'
import { configure, Player as Small } from 'compiled:../../player/src/index.ts'
import type { PlayerOptions } from '../../player/src/types.ts'
import type { BloddiePlayer } from '../../player/src/element.ts'
import { canvasFor, type Kind } from '../../rive/src/canvases.ts'
import type { Element } from '../../rive/src/teach.ts'
import { FORMAT, isCompiled } from '../format.ts'

// Those of 'bloddie' are of another copy, which plays nothing here.
export { configure, stats } from '../../player/src/index.ts'

// The worker does not know where it is.
configure({ wasmUrl: new URL('./plugins/compiled/all-slots.wasm', import.meta.url) })

/** One for the engine that the page already has. */
let engine: Kind = Engine

export const Player = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
  const { src } = options
  const compiled = typeof src === 'string' && isCompiled(src)
  const Kind = compiled ? Small : engine
  // A canvas cannot get out of the worker of a player.
  const player = new Kind(canvasFor(Kind, canvas, undefined), options) as Engine
  // Kept results can be older than the player, or newer. The first picture stays.
  if (compiled) player.on('ready', (info) => {
    const { format = FORMAT } = info as { format?: number }
    if (format === FORMAT) return
    console.error(`bloddie: ${src} was compiled by another version of bloddie. Optimize it again.`)
    player.destroy()
  })
  return player
} as unknown as typeof Engine

let told = false
const tell = () => {
  if (!told) console.warn('bloddie: This page has a second player. Import Player, configure and stats from "bloddie/optimized", not from "bloddie".')
  told = true
}

/** Plays what the element of another player cannot, whichever of both came first: bundlers may run them in any order. */
export function join(known: Element | undefined) {
  if (!known || known.compiled) {
    if (globalThis.bloddieUsed) tell()
    globalThis.bloddieUsed = { push: tell }
  }
  if (!known) return
  const { compiled, rivs } = known
  // That is of `bloddie`, and one is enough.
  if (!compiled && !rivs) engine = known.Player
  known.compiled = 'all'
  if (known.player) known.player(Player as Kind, true)
  else known.Player = Player as Kind
  for (const it of document.querySelectorAll<BloddiePlayer>('bloddie-player')) {
    const { src } = it
    // Those start over that the other one has tried. A string stays in its attribute.
    if (it.shadowRoot && src && !rivs?.some(([is]) => is(src)) && (typeof src === 'string' && isCompiled(src)) !== !!compiled) it.src = typeof src === 'string' ? null : src
  }
}
