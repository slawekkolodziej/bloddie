/** `<bloddie-player>` for what `optimize()` gives, and for all other files. */
import { BloddiePlayer } from '../../core/src/element.ts'

export { BloddiePlayer }
export { configure, Player, stats } from './optimized.ts'

// It gets along with compiled imports and with others, and the plugins only ask for one of both.
BloddiePlayer.compiled = 'all'

// build.ts takes the definitions out of what is imported, so `customElements` is only there by way of `window`.
const registry = globalThis.window?.customElements
const known = registry?.get('bloddie-player') as typeof BloddiePlayer | undefined
if (!known) registry?.define('bloddie-player', BloddiePlayer)
else if (known.compiled !== 'all') console.error('bloddie: This page has two players. Import "bloddie/optimized" first, as it plays everything.')
