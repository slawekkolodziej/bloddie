/** `<bloddie-player>` for what `optimize()` gives, and for all other files. */
import { BloddiePlayer } from '../../core/src/element.ts'
import type { Element } from '../../rive/src/teach.ts'
import { join } from './optimized.ts'

export { BloddiePlayer }
export { configure, Player, stats } from './optimized.ts'

// It gets along with compiled imports and with others, and the plugins only ask for one of both.
BloddiePlayer.compiled = 'all'

// build.ts takes the definitions out of what is imported, so `customElements` is only there by way of `window`.
const registry = globalThis.window?.customElements
const known = registry?.get('bloddie-player') as Element | undefined
if (known?.compiled !== 'all') join(known)
if (!known) registry?.define('bloddie-player', BloddiePlayer)
