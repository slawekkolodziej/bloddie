/** Load the same URL map as a finished player. Only the mapped files use the film reader. */
import { know } from '../../tiny/src/known.ts'
import { BloddiePlayer } from './element.ts'
export { BloddiePlayer } from './element.ts'

export function start(pairs: string, compiled = false) {
  if (globalThis.window && pairs) know(pairs)
  if (compiled) {
    const it = (typeof customElements === 'object' && (customElements.get('bloddie-player') as typeof BloddiePlayer | undefined)) || BloddiePlayer
    if (!it.compiled) it.compiled = true
  }
}
