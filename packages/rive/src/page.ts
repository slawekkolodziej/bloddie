/**
 * Teaches `<bloddie-player>` .riv files, whichever player is there first: that for Lottie files keeps its own, with its worker, and can also come later.
 * The page has the element itself from here only if nobody else has brought it.
 */
import { configure, Player as Own } from '../../player/src/index.ts'
import type { PlayerOptions } from '../../player/src/types.ts'
// build.ts says which one: that of the plugins knows about pictures of first frames.
import { BloddiePlayer } from 'bloddie/element'

export { configure, Player, stats } from '../../player/src/index.ts'

type Kind = new (canvas: HTMLCanvasElement, options: PlayerOptions) => object
/** `rivs`: the players for .riv files, as they are or compiled, each with a test for its own. */
type Element = Omit<typeof BloddiePlayer, 'Player' | 'player'> & { Player: Kind; player?: (one?: Kind) => void; compiled?: boolean | undefined; rivs?: [is: (src: PlayerOptions['src']) => boolean, player: Kind][] }

/** Compiled files are called .rivb, and data in a page has a type. */
function isOurs(src: PlayerOptions['src']) {
  if (typeof src === 'string') return (LIVE ? /\.riv([?#]|$)/i : /^data:application\/x-rivb|\.rivb([?#]|$)/).test(src)
  if (!LIVE || !(src instanceof ArrayBuffer || ArrayBuffer.isView(src))) return false
  const [r, i, v, e] = src instanceof ArrayBuffer ? new Uint8Array(src) : new Uint8Array(src.buffer, src.byteOffset, src.byteLength)
  return r === 0x52 && i === 0x49 && v === 0x56 && e === 0x45
}

/** Stands for a player until there is one that knows the file: remembers what it is told, and passes everything on after that. */
function later() {
  const calls: ((player: any) => void)[] = []
  let real: any
  let gone = false
  const player = new Proxy({}, {
    get(_, name) {
      if (real) return typeof real[name] === 'function' ? real[name].bind(real) : real[name]
      if (name === 'info') return
      return (...args: unknown[]) => {
        let done: unknown
        gone ||= name === 'destroy'
        calls.push((player) => (done = player[name](...args)))
        // Those that return something return a function that takes it back.
        return () => (typeof done === 'function' ? done() : calls.push(() => typeof done === 'function' && done()))
      }
    },
  })
  return {
    player,
    start(make: () => object) {
      if (gone) return
      real = make()
      calls.forEach((call) => call(real))
    },
  }
}

/** Those of an element, by player: once a canvas belongs to the worker of one, no other can have it. */
const canvases = new WeakMap<HTMLCanvasElement, Map<Kind | undefined, HTMLCanvasElement>>()
function canvasFor(player: Kind, canvas: HTMLCanvasElement, other: Kind | undefined) {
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
    // The element only knows its first one.
    new MutationObserver(() => (fresh.style.cssText = canvas.style.cssText)).observe(canvas, { attributeFilter: ['style'] })
  }
  if (!own.parentNode) for (const it of all.values()) it.replaceWith(own)
  return own
}

export function start(files?: { workerUrl: string; wasmUrl: string }) {
  const registry = globalThis.window?.customElements
  if (!registry) return
  if (files) configure(files)
  const known = registry.get('bloddie-player') as Element | undefined
  const it = known ?? (BloddiePlayer as unknown as Element)
  if (it.rivs) {
    if (it.rivs.some(([is]) => `${is}` === `${isOurs}`)) return
    it.rivs.push([isOurs, Own])
    // Some may have waited for this one.
    it.player!()
    return
  }
  const rivs: Element['rivs'] = (it.rivs = [[isOurs, Own]])
  let other = known?.Player
  let last: Kind | undefined
  let waiting: (() => boolean)[] = []
  const Any = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
    const find = () => rivs.find(([is]) => is(options.src))?.[1] ?? other ?? last
    const make = (player: Kind) => new player(canvasFor(player, canvas, other), options)
    const player = find()
    if (player) return make(player)
    const it = later()
    waiting.push(() => {
      const player = find()
      if (player) it.start(() => make(player))
      return !player
    })
    return it.player
  } as unknown as Kind
  it.Player = Any
  /** Those that the wrong player has tried start over. A string stays in its attribute. */
  const again = (ours: boolean) =>
    document.querySelectorAll<BloddiePlayer>('bloddie-player').forEach((element) => element.src && isOurs(element.src) === ours && (element.src = typeof element.src === 'string' ? null : element.src))
  it.player = (one) => {
    const late = one && !other && last
    other ??= one
    waiting = waiting.filter((waits) => waits())
    if (late) again(false)
  }
  if (known) return again(true)
  // Whether files for others are compiled is up to them.
  it.compiled = undefined
  registry.define('bloddie-player', BloddiePlayer)
  // Where nobody else comes, URLs may have any name, and this one says what is wrong with their files.
  if (LIVE)
    addEventListener('load', () => {
      last = Own
      it.player!()
    })
}

// A page that the build has written says it on the tag of this script.
const tag = LIVE ? undefined : globalThis.document?.querySelector<HTMLScriptElement>('script[data-bloddie-riv]')
if (LIVE) start()
else if (tag) start(tag.dataset as unknown as { workerUrl: string; wasmUrl: string })
