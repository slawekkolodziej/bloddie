/** Each kind shares one worker. build.ts supplies the factory and the URLs, including after bundling. */
import { create, files } from 'players'
import type { Player as Engine } from '../../player/src/index.ts'
import type { PlayerOptions, Stats } from '../../player/src/types.ts'
import type { BloddiePlayer } from '../../player/src/element.ts'
import { canvasFor, type Kind } from '../../rive/src/canvases.ts'
import type { Element } from '../../rive/src/teach.ts'
import { FORMAT, isCompiled } from '../format.ts'

// Those of 'bloddie' are of another copy, which plays nothing here.
const live = create()
export const { configure } = live
const copies = [live]

/** Each kind has its own worker. The page wants to know about all of them. */
export async function stats(): Promise<Stats | undefined> {
  const all = (await Promise.all(copies.map((it) => it.stats()))).filter((it) => it !== undefined)
  return all.length ? all.reduce((sum, it) => {
    for (const key of Object.keys(sum) as (keyof Stats)[]) sum[key] = key === 'scale' ? Math.min(sum.scale, it.scale) : sum[key] + it[key]
    return sum
  }) : undefined
}

/** One for the engine that the page already has. */
let engine: Kind = live.Player
const players = new Map<string, Kind>()

function forBuild(build: string) {
  if (!players.has(build)) {
    const it = create(true)
    it.configure(files[build]!())
    copies.push(it)
    players.set(build, it.Player)
  }
  return players.get(build)!
}

export const Player = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
  const { src } = options
  const compiled = typeof src === 'string' && isCompiled(src)
  const Kind = compiled ? forBuild(/\.((?:acts|reel)-[\w-]+)\.bin(?:[?#]|$)/.exec(src)?.[1] ?? 'compiled') : engine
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
