/**
 * Teaches `<bloddie-player>` .riv files, whichever player is there first: that for Lottie files keeps its own, with its worker, and can also come later.
 * The page has the element itself from here only if nobody else has brought it.
 */
import { configure, Player } from '../../player/src/index.ts'
// build.ts says which one: that of the plugins knows about pictures of first frames.
import { BloddiePlayer } from 'bloddie/element'
import { release, teach, type Element, type Kind } from './teach.ts'

export { configure, Player, stats } from '../../player/src/index.ts'

export function start(files?: { workerUrl: string; wasmUrl: string }) {
  const registry = globalThis.window?.customElements
  if (!registry) return
  if (files) configure(files)
  const known = registry.get('bloddie-player') as Element | undefined
  const it = known ?? (BloddiePlayer as unknown as Element)
  // Where nobody else comes, URLs may have any name, and this one says what is wrong with their files.
  teach(it, Player as Kind, !!known, LIVE ? (Player as Kind) : undefined)
  if (!known) {
    // Whether files for others are compiled is up to them.
    it.compiled = undefined
    registry.define('bloddie-player', BloddiePlayer)
  }
  if (!LIVE) release()
}

// A page that the build has written says it on the tag of this script.
const tag = LIVE ? undefined : globalThis.document?.querySelector<HTMLScriptElement>('script[data-bloddie-riv]')
if (LIVE) start()
else if (tag) start(tag.dataset as unknown as { workerUrl: string; wasmUrl: string })
