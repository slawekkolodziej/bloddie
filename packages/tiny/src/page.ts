/** The page's side of a compiled animation: `<bloddie-player>` with everything it needs in one file. */
import { configure, Player } from '../../player/src/index.ts'
import { BloddiePlayer, TWO } from '../../core/src/element.ts'

export { configure, Player, stats } from '../../player/src/index.ts'

/** Where the worker and the wasm of this page are. */
interface Files {
  workerUrl: string
  wasmUrl: string
}

/** Makes the elements of the page play. build.ts takes the definitions out of what is imported, so `customElements` is only there by way of `window`. */
export function start({ workerUrl, wasmUrl }: Files) {
  const registry = globalThis.window?.customElements
  const known = registry?.get('bloddie-player') as typeof BloddiePlayer | undefined
  if (known?.compiled === false) console.error(TWO)
  if (!registry || known?.compiled !== undefined) return
  ;(known ?? BloddiePlayer).compiled = true
  configure({ workerUrl, wasmUrl })
  if (known) known.Player = Player
  else registry.define('bloddie-player', BloddiePlayer)
}

// A page that the build has written says it on the tag of this script.
const tag = globalThis.document?.querySelector<HTMLScriptElement>('script[data-bloddie]')
if (tag) start(tag.dataset as unknown as Files)
