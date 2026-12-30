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
const names = Object.keys(patches)

interface Slot {
  key: string
  group: string
  rank: number
  api: ReturnType<typeof create>
  /** True once this worker has actually begun loading (an animation entered its preload margin). */
  started: boolean
  /** `<bloddie-player>` hosts attached to this worker, paired with the player instance we created for them. */
  hosts: Map<BloddiePlayer, Engine>
  /** Direct `new Player(canvas)` instances without a custom-element host cannot be migrated automatically. */
  raw: number
  observer?: IntersectionObserver
}

const slotsByKind = new Map<Kind, Slot>()
const activeSlots = new Set<Slot>()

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
const near = (element: Element) => {
  const { top, bottom, width } = element.getBoundingClientRect()
  return width > 0 && bottom > -300 && top < innerHeight + 300
}
const inView = (element: Element) => {
  const { top, bottom, width } = element.getBoundingClientRect()
  return width > 0 && bottom > 0 && top < innerHeight
}

const buildOf = (src: string) => /.*\.([a-z-]+)\.bin(?:[?#]|$)/.exec(src)?.[1]
const isProgram = (name: string) => /^(acts|reel)/.test(name)

function resolveSpec(build = 'all-slots', sound = false) {
  const acts = build.endsWith('-acts')
  if (acts) build = build.slice(0, -5)
  const name = levels[build] ?? (files[build] ? build : levels['all-slots']!)
  return { name, acts, sound, suffix: (acts ? '-' : '') + (sound ? '+' : ''), patched: !!patches[name] }
}

/**
 * Highest patched level needed by any near `<bloddie-player>` of the same family and flags, or already running for it.
 * Checking near elements upfront avoids spawning a chain of progressively larger workers when several animations load together.
 */
function targetLevel(spec: ReturnType<typeof resolveSpec>): string {
  if (!spec.patched) return spec.name
  const prog = isProgram(spec.name)
  let rank = names.indexOf(spec.name)
  for (let i = names.length - 1; i > rank; i--) {
    const other = names[i]!
    const existing = players.get(other + spec.suffix)
    if (isProgram(other) === prog && existing && slotsByKind.get(existing)?.started) return other
  }
  if (globalThis.document) {
    for (const tag of document.querySelectorAll<HTMLElement>('bloddie-player[src]:not([data-css])')) {
      if (!near(tag)) continue
      const url = tag.getAttribute('src')!
      if (!isCompiled(url)) continue
      const other = resolveSpec(buildOf(url), url.includes('#sound='))
      if (!other.patched || other.suffix !== spec.suffix || isProgram(other.name) !== prog) continue
      const at = names.indexOf(other.name)
      if (at > rank) rank = at
    }
  }
  return names[rank]!
}

/** Retires a superseded smaller worker once none of its animations are visible, switching its elements onto the master worker. */
function tryRetire(old: Slot) {
  if (!activeSlots.has(old) || old.raw > 0) return
  for (const [host, player] of old.hosts) {
    if (!host.isConnected || host.player !== player) old.hosts.delete(host)
    else if (host.getAttribute('offscreen') === 'play' || inView(host)) return
  }
  activeSlots.delete(old)
  old.observer?.disconnect()
  const migrate = [...old.hosts.keys()]
  old.hosts.clear()
  for (const host of migrate) {
    const { src } = host
    if (host.isConnected && src) host.src = typeof src === 'string' ? null : src
  }
  const idx = copies.indexOf(old.api)
  if (idx >= 0) copies.splice(idx, 1)
  old.api.close()
}

function supersede(master: Slot) {
  for (const old of [...activeSlots]) {
    if (old === master || old.group !== master.group || old.rank >= master.rank) continue
    players.delete(old.key)
    tryRetire(old)
    if (!activeSlots.has(old) || old.observer) continue
    old.observer = new IntersectionObserver(() => tryRetire(old))
    for (const host of old.hosts.keys()) old.observer.observe(host)
  }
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
  const spec = resolveSpec(build, sound)
  const name = targetLevel(spec)
  const key = name + spec.suffix
  if (!players.has(key)) {
    const level = name
    let slot: Slot | undefined
    const it = create(true, patches[level] && ((url, priority) => {
      if (slot && !slot.started) {
        slot.started = true
        supersede(slot)
      }
      return made(level, url, priority)
    }))
    const config = files[name]!()
    if (spec.acts) {
      const [worker, script, rig] = machine(sound)
      config.workerUrl = worker
      config.wasmUrl = [config.wasmUrl, script, rig].join('#')
    } else if (sound) config.workerUrl = sounding(name)
    if (sound) config.wasmUrl = `${config.wasmUrl}#${score(name)}`
    it.configure(config)
    copies.push(it)
    players.set(key, it.Player)
    if (patches[level]) {
      slot = { key, group: (isProgram(level) ? 'p' : 'l') + spec.suffix, rank: names.indexOf(level), api: it, started: false, hosts: new Map(), raw: 0 }
      slotsByKind.set(it.Player, slot)
      activeSlots.add(slot)
    }
  }
  if (name === BASE) plain.push(canvas)
  return players.get(key)!
}

export const Player = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
  const { src } = options
  const compiled = typeof src === 'string' && isCompiled(src)
  // The last one counts: who keeps files under names of their own has it behind a `#`.
  const build = compiled ? buildOf(src) : undefined
  if (!compiled) originals = true
  const shared = compiled && originals && !/^(acts|reel)/.test(build ?? '')
  const Kind = compiled && !shared ? forBuild(canvas, build, src.includes('#sound=')) : engine
  // A canvas cannot get out of the worker of a player.
  if (compiled && src.includes('#sound=')) options = { ...options, src: src.replace(/#sound=(.+)/, (_, path) => '#sound=' + new URL(path, document.baseURI).href) }
  if (shared) {
    const mask = masks[build?.replace(/-acts$/, '') ?? ''] ?? masks.all
    options = { ...options, src: (options.src as string).replace(/#sound=|$/, end => `#film=${mask}${end}`) }
  }
  const ownCanvas = canvasFor(Kind, canvas, undefined)
  const player = new Kind(ownCanvas, options) as Engine
  const slot = slotsByKind.get(Kind)
  if (slot) {
    const root = ownCanvas.getRootNode()
    const host = root instanceof ShadowRoot && root.host.tagName === 'BLODDIE-PLAYER' ? (root.host as BloddiePlayer) : undefined
    if (host) slot.hosts.set(host, player)
    else slot.raw++
  }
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
