/** `<bloddie-player>` for pages whose animations only CSS moves, with everything it needs in one file. */
import { BloddiePlayer as Base } from 'bloddie/element'
import { know, place, type Sheet } from './sheet.ts'

class BloddiePlayer extends Base {
  /** See packages/core/src/element.ts. */
  static compiled = true
  /** Where it is when the script comes, if a server has written what moves. */
  at: ReturnType<typeof place>

  get src() {
    return super.src ?? this.getAttribute('data-css')
  }

  set src(source) {
    super.src = source
  }

  connectedCallback() {
    const facts = this.getAttribute('data-css')
    // Nothing controls these.
    if (facts === '') return
    // A shadow root makes everything in the element start over.
    if (facts && !this.shadowRoot) this.at = place(this)
    super.connectedCallback()
  }
}

/** With what the scripts of the page import. */
export function start(all: (Sheet & { src: string })[]) {
  // build.ts takes the definitions out of what is imported, so `customElements` is only there by way of `window`.
  const registry = globalThis.window?.customElements
  if (!registry) return
  know(all)
  if (!registry.get('bloddie-player')) registry.define('bloddie-player', BloddiePlayer)
}

// A page that the build has written has them in its tags.
if (globalThis.document?.querySelector('script[data-bloddie-css]')) start([])
