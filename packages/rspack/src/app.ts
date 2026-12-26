/**
 * Starts the player for compiled imports. Runs for page.js with the query `APP`, and once more when all imports are known: only
 * then it is clear which files the player takes. The same with `AUTO`, for imports that do not say what plays them.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import type { LoaderContext } from '@rspack/core'
import type { Choices } from '../../core/src/choice.ts'
import { runtime } from '../../core/src/compiled.ts'
import { nameOf } from './output.ts'

export const APP = '?bloddie-app'
export const AUTO = '?bloddie-auto'
/** Before the name of a page, in development: a module that is another one whenever a file in its HTML is. */
export const SHOWN = '?bloddie-shown='

export default async function (this: LoaderContext<{ choices: Choices; element: string; shown: Map<string, string[]> }>) {
  if (this.resourceQuery.startsWith(SHOWN)) {
    const hash = createHash('sha256')
    for (const file of this.getOptions().shown.get(this.resourceQuery.slice(SHOWN.length)) ?? []) {
      this.addDependency(file)
      hash.update(readFileSync(file))
    }
    return `void '${hash.digest('hex')}'`
  }
  this.cacheable(false)
  const { choices, element } = this.getOptions()
  if (this.resourceQuery === AUTO) return !choices.auto.decided() ? 'export {}' : `import ${JSON.stringify(choices.auto.why() ? element : this.resourcePath + APP)}`
  const app = choices.app()
  const all = choices.auto.films()
  const { page, films, worker, wasm } = runtime(app?.build ?? '')
  const start = `import { start } from ${JSON.stringify(all.length ? films : page)}\n`
  if (!app) return start
  const url = (name: string, data: Uint8Array) => {
    const file = nameOf(this._compilation, name, data)
    this.emitFile(file, Buffer.from(data), undefined, { minimized: true, immutable: true })
    return `__webpack_public_path__ + ${JSON.stringify(file)}`
  }
  const known = await Promise.all(all.map(async ({ path, film }) => [url(basename(path), (await choices.live(path, false)).data), url(`${basename(path, extname(path))}.bin`, film.data)]))
  return `${start}start({ workerUrl: ${url(basename(worker), readFileSync(worker))}, wasmUrl: ${url(basename(wasm), readFileSync(wasm))} }${known.length ? `, ${known.flat().join(` + '|' + `)}` : ''})`
}
