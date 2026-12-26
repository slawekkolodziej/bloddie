/**
 * Starts the player for compiled imports, or for .riv files. Runs for their page.js with the query `APP`, and once more when all imports are known: only
 * then it is clear which files the player takes.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { LoaderContext } from '@rspack/core'
import type { Choices } from '../../core/src/choice.ts'
import { rivRuntime, runtime } from '../../core/src/compiled.ts'
import { slashes } from '../../core/src/scripts.ts'
import { nameOf } from './output.ts'

export const APP = '?bloddie-app'
/** Before the name of a page, in development: a module that is another one whenever a file in its HTML is. */
export const SHOWN = '?bloddie-shown='

export default function (this: LoaderContext<{ choices: Choices; shown: Map<string, string[]> }>) {
  if (this.resourceQuery.startsWith(SHOWN)) {
    const hash = createHash('sha256')
    for (const file of this.getOptions().shown.get(this.resourceQuery.slice(SHOWN.length)) ?? []) {
      this.addDependency(file)
      hash.update(readFileSync(file))
    }
    return `void '${hash.digest('hex')}'`
  }
  this.cacheable(false)
  const { choices } = this.getOptions()
  const riv = slashes(this.resourcePath) === rivRuntime('').page
  const files = riv ? choices.rivApp() && rivRuntime(choices.rivApp()!) : choices.app() && runtime(choices.app()!.build)
  const start = `import { start } from ${JSON.stringify(this.resourcePath)}\n`
  if (!files) return start
  const { worker, wasm } = files
  const url = (path: string) => {
    const data = readFileSync(path)
    const file = nameOf(this._compilation, basename(path), data)
    this.emitFile(file, data, undefined, { minimized: true, immutable: true })
    return `__webpack_public_path__ + ${JSON.stringify(file)}`
  }
  return `${start}start({ workerUrl: ${url(worker)}, wasmUrl: ${url(wasm)} })`
}
