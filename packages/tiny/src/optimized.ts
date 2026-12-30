/**
 * Each level of ../levels.ts shares one worker. A file names the smallest one that can play it, and the page loads the base and a patch for it:
 * see docs/decisions/0012-patches.md. build.ts supplies the factory and the URLs, including after bundling.
 */
import { create, files, levels, masks, patches, patcher, sounding, machine, score } from 'players'
import type { Player as Engine } from '../../player/src/index.ts'
import type { PlayerOptions, Stats } from '../../player/src/types.ts'
import type { BloddiePlayer } from '../../player/src/element.ts'
import { canvasFor, type Kind } from '../../rive/src/canvases.ts'
import type { Element } from '../../rive/src/teach.ts'
import { BASE, FORMAT, isCompiled } from '../format.ts'
import { bytesAt, patched } from './patched.ts'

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
// A page with originals can use its renderer for tapes too. Leave Rive programs with their own runtime.
let originals = !!globalThis.document && [...document.querySelectorAll('bloddie-player[src]:not([data-css])')].some(tag => {
  const url = tag.getAttribute('src')!
  return !isCompiled(url) && !/\.rivb?([?#]|$)/.test(url)
})

/** The bytes of the base, for all that are made of it. */
let base: Promise<ArrayBuffer> | undefined
/** The canvases of what plays with the base alone. */
const plain: HTMLCanvasElement[] = []
/** As far away as the player starts to load a file. */
const near = (canvas: HTMLCanvasElement) => {
  const { top, bottom, width } = canvas.getBoundingClientRect()
  return width > 0 && bottom > -300 && top < innerHeight + 300
}

/**
 * A player from the base and the patch of a level. The page asks for it when the first animation of the level comes near. If something that one can see
 * plays with the base alone, the patch is only asked for when the base is there, so that it does not slow the base down. Else both come at once.
 */
function made(level: string, whole: string, priority?: RequestPriority) {
  const first = (base ??= bytesAt(patches[BASE]!(), priority))
  first.catch(() => (base = undefined))
  const patch = () => bytesAt(patches[level]!(), priority)
  return patched(first, level === BASE ? undefined : plain.some(near) ? first.then(patch) : patch(), `${patcher()}`, whole, priority)
}

/**
 * The player for what a URL names. A level has all that those before it of its kind have, so a larger one that is there already plays the file too,
 * without one more worker. Results of versions before the levels name nothing, or a build that the browser draws.
 */
function forBuild(canvas: HTMLCanvasElement, build = 'all-slots', sound = false) {
  const acts = build.endsWith('-acts')
  if (acts) build = build.slice(0, -5)
  const suffix = (acts ? '-' : '') + (sound ? '+' : '')
  const names = Object.keys(patches)
  let name = levels[build] ?? (files[build] ? build : levels['all-slots']!)
  if (patches[name]) name = names.slice(names.indexOf(name)).find((other) => players.has(other + suffix) && /^(acts|reel)/.test(other) === /^(acts|reel)/.test(name)) ?? name
  const key = name + suffix
  if (!players.has(key)) {
    const level = name
    const it = create(true, patches[level] && ((url, priority) => made(level, url, priority)))
    const config = files[name]!()
    if (acts) {
      const [worker, script, rig] = machine(sound)
      config.workerUrl = worker
      config.wasmUrl = [config.wasmUrl, script, rig].join('#')
    } else if (sound) config.workerUrl = sounding(name)
    if (sound) config.wasmUrl = `${config.wasmUrl}#${score(name)}`
    it.configure(config)
    copies.push(it)
    players.set(key, it.Player)
  }
  if (name === BASE) plain.push(canvas)
  return players.get(key)!
}

export const Player = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
  const { src } = options
  const compiled = typeof src === 'string' && isCompiled(src)
  // The last one counts: who keeps files under names of their own has it behind a `#`.
  const build = compiled ? /.*\.([a-z-]+)\.bin(?:[?#]|$)/.exec(src)?.[1] : undefined
  if (!compiled) originals = true
  const shared = compiled && originals && !/^(acts|reel)/.test(build ?? '')
  const Kind = compiled && !shared ? forBuild(canvas, build, src.includes('#sound=')) : engine
  // A canvas cannot get out of the worker of a player.
  if (compiled && src.includes('#sound=')) options = { ...options, src: src.replace(/#sound=(.+)/, (_, path) => '#sound=' + new URL(path, document.baseURI).href) }
  if (shared) {
    const mask = masks[build?.replace(/-acts$/, '') ?? ''] ?? masks.all
    options = { ...options, src: (options.src as string).replace(/#sound=|$/, end => `#film=${mask}${end}`) }
  }
  const player = new Kind(canvasFor(Kind, canvas, undefined), options) as Engine
  // Kept results can be older than the player, or newer. The first picture stays.
  if (compiled) player.on('ready', (info) => {
    const { format = FORMAT } = info as { format?: number }
    if (format === FORMAT) return
    console.error(`bloddie: Optimize ${src} again with this version.`)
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
    globalThis.bloddieUsed = tell
  }
  if (!known) return
  const { compiled, rivs } = known
  // Automatic imports retain their source URLs even when a finished player handles them.
  if (compiled) originals = false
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
