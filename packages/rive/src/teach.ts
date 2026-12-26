/** How `<bloddie-player>` learns .riv files, for page.ts and gate.ts. */
import type { BloddiePlayer } from '../../player/src/element.ts'
import type { PlayerOptions } from '../../player/src/types.ts'

export type Kind = new (canvas: HTMLCanvasElement, options: PlayerOptions) => object
/** The class of the element. `rivs`: the players for .riv files, as they are or compiled, each with a test for its own. */
export type Element = Omit<typeof BloddiePlayer, 'Player' | 'player'> & { Player: Kind; player?: (one?: Kind) => void; compiled?: boolean | undefined; rivs?: [is: (src: PlayerOptions['src']) => boolean, player: Kind][] }

/** Compiled files are called .rivb, and data in a page has a type. */
export function isOurs(src: PlayerOptions['src']) {
  if (typeof src === 'string') return (LIVE ? /\.riv([?#]|$)/i : /^data:application\/x-rivb|\.rivb([?#]|$)/).test(src)
  if (!LIVE || !(src instanceof ArrayBuffer || ArrayBuffer.isView(src))) return false
  const [r, i, v, e] = src instanceof ArrayBuffer ? new Uint8Array(src) : new Uint8Array(src.buffer, src.byteOffset, src.byteLength)
  return r === 0x52 && i === 0x49 && v === 0x56 && e === 0x45
}

/** Stands for a player until there is one that knows the file: remembers what it is told, and passes everything on after that. */
export function later() {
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

/** Puts something in the place of the class's own player that picks one by the file. `last`: takes what nobody else knows, from when the page is there. */
export function teach(it: Element, Own: Kind, taught: boolean, last?: Kind) {
  if (it.rivs) {
    if (it.rivs.some(([is]) => `${is}` === `${isOurs}`)) return
    it.rivs.push([isOurs, Own])
    // Some may have waited for this one.
    it.player!()
    return
  }
  const rivs: Element['rivs'] = (it.rivs = [[isOurs, Own]])
  let other: Kind | undefined = taught ? it.Player : undefined
  let ready = false
  let waiting: (() => boolean)[] = []
  const Any = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
    const find = () => rivs.find(([is]) => is(options.src))?.[1] ?? other ?? (ready ? last : undefined)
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
  /** Those that the wrong player has tried start over, and those that waited start. A string stays in its attribute. */
  const again = (ours: boolean) =>
    document.querySelectorAll<BloddiePlayer>('bloddie-player').forEach((element) => {
      if (!element.src || isOurs(element.src) !== ours) return
      if (element.shadowRoot) element.src = typeof element.src === 'string' ? null : element.src
      else element.connectedCallback()
    })
  it.player = (one) => {
    const late = one && !other && ready
    other ??= one
    waiting = waiting.filter((waits) => waits())
    if (late) again(false)
  }
  if (taught) again(true)
  else if (last)
    addEventListener('load', () => {
      ready = true
      it.player!()
    })
}

/** Where the other player may be there first, elements have `data-css`, which keeps it off, and `data-rivb` with the URL. */
export function release() {
  for (const element of document.querySelectorAll<BloddiePlayer>('bloddie-player[data-rivb]')) {
    element.removeAttribute('data-css')
    element.setAttribute('src', element.dataset.rivb!)
    element.removeAttribute('data-rivb')
    element.connectedCallback()
  }
}
