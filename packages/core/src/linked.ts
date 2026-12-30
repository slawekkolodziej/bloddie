/** Load the same URL map as a finished player. Only the mapped files use the film reader. */
import { know } from '../../tiny/src/known.ts'
export { BloddiePlayer } from './element.ts'

export function start(pairs: string) {
  if (globalThis.window && pairs) know(pairs)
}
