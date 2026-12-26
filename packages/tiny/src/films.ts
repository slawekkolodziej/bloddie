/** page.ts for pages whose scripts import animations without a word about what is to play them. */
import { know } from './known.ts'
import { start as begin } from './page.ts'

export function start(files: Parameters<typeof begin>[0], films: string) {
  if (globalThis.window) know(films)
  begin(files)
}
