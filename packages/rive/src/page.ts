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
type Element = Omit<typeof BloddiePlayer, 'Player'> & { Player: Kind; compiled?: boolean | undefined; riv?: true }

/** Compiled files are called .rivb, and data in a page has a type. */
function isRiv(src: PlayerOptions['src']) {
  if (typeof src === 'string') return /^data:application\/x-rivb|\.rivb?([?#]|$)/i.test(src)
  if (!(src instanceof ArrayBuffer || ArrayBuffer.isView(src))) return false
  const [r, i, v, e] = src instanceof ArrayBuffer ? new Uint8Array(src) : new Uint8Array(src.buffer, src.byteOffset, src.byteLength)
  return r === 0x52 && i === 0x49 && v === 0x56 && e === 0x45
}

/** Does nothing, until a player for Lottie files is there. */
const NOBODY = new Proxy({}, { get: (_, name) => (name === 'info' ? undefined : () => () => {}) })

export function start(files?: { workerUrl: string; wasmUrl: string }) {
  const registry = globalThis.window?.customElements
  const known = registry?.get('bloddie-player') as Element | undefined
  const it = known ?? (BloddiePlayer as unknown as Element)
  if (!registry || it.riv) return
  it.riv = true
  if (files) configure(files)
  let other = known?.Player
  /** Canvases of files that nobody here can play yet. */
  let waiting: HTMLCanvasElement[] = []
  const Any = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
    if (isRiv(options.src)) return new Own(canvas, options)
    if (other) return new other(canvas, options)
    waiting.push(canvas)
    if (LIVE) console.error(`bloddie: ${options.src} is no .riv file. For Lottie files, import 'bloddie/element' before 'bloddie/riv'.`)
    return NOBODY
  } as unknown as Kind
  Object.defineProperty(it, 'Player', {
    get: () => Any,
    set(player: Kind) {
      other = player
      const all = waiting
      waiting = []
      for (const canvas of all) {
        const element = (canvas.getRootNode() as ShadowRoot).host as BloddiePlayer
        // This makes it start over, and a string stays in its attribute.
        if (element.isConnected) element.src = typeof element.src === 'string' ? null : element.src
      }
    },
  })
  if (known) return
  // Whether files for others are compiled is up to them.
  it.compiled = undefined
  registry.define('bloddie-player', BloddiePlayer)
}

// A page that the build has written says it on the tag of this script.
const tag = LIVE ? undefined : globalThis.document?.querySelector<HTMLScriptElement>('script[data-bloddie-riv]')
if (LIVE) start()
else if (tag) start(tag.dataset as unknown as { workerUrl: string; wasmUrl: string })
