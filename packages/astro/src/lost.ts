/** Whether a `src` in a finished page is a path that somebody took for one of the project. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isFile } from './source.ts'

export function lost(src: string, page: string, base: string, folder: string, root?: string) {
  if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(src)) return false
  const path = decodeURI(new URL(src, `http://x${page}`).pathname)
  const start = base.replace(/\/$/, '')
  if (path.startsWith(start) && existsSync(join(folder, path.slice(start.length)))) return false
  // It may be the URL of a page that is made on demand, unless there is a file of this name.
  return isFile(src) || (!!root && existsSync(join(root, path)))
}
