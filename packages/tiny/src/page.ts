/** The page's side of a compiled animation: `<bloddie-player>` with everything it needs in one file. */
import { configure, type Config } from '../../player/src/index.ts'
import { BloddiePlayer } from '../../vite/src/element.ts'

export { configure, Player, stats } from '../../player/src/index.ts'

/**
 * Makes the elements of the page play, with the files that the plugin says. They cannot any earlier: bundlers may load
 * this file and the one that calls it as two scripts. So build.ts leaves out the definition in element.ts.
 */
export function start(files: Config) {
  configure(files)
  if (!self.customElements.get('bloddie-player')) self.customElements.define('bloddie-player', BloddiePlayer)
}
