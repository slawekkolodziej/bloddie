/** The page's side of a compiled animation: `<bloddie-player>` with everything it needs in one file. */
import { configure } from '../../player/src/index.ts'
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
  else if (registry && !known?.compiled) {
    // For files with a state machine, the script of that is behind the `#`. The worker cannot know what a URL of the page is relative to.
    configure({ workerUrl, wasmUrl: ACTS ? wasmUrl.split('#').map((url) => new URL(url, document.baseURI).href).join('#') : wasmUrl })
    ;(known ?? BloddiePlayer).compiled = true
    known ? known.player!(BloddiePlayer.Player) : registry.define('bloddie-player', BloddiePlayer)
  }
}

// A page that the build has written says it on the tag of this script.
const tag = globalThis.document?.querySelector<HTMLScriptElement>('script[data-bloddie]')
if (tag) start(tag.dataset as unknown as Files)
