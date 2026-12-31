/**
 * Starts the unified player for compiled imports, and runs once more when all imports are known.
 * The same with `AUTO`, for imports that do not say what plays them.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { LoaderContext } from '@rspack/core'
import type { Choices } from '../../core/src/choice.ts'
import { runtime } from '../../core/src/compiled.ts'
import { linkedUrl, styledFor } from '../../core/src/pages.ts'
import { codeFor, marked, nameOf } from './output.ts'

export const APP = '?bloddie-app'
export const AUTO = '?bloddie-auto'
/** Lets a script control imports that CSS moves. */
export const CSS_APP = '?bloddie-css'
/** Before the name of a page, in development: a module that is another one whenever a file in its HTML is. */
export const SHOWN = '?bloddie-shown='

/** See packages/core/src/strays.ts. */
export const strays = fileURLToPath(new URL('./strays.js', import.meta.url))

export const raw = true
export default async function (this: LoaderContext<{ choices: Choices; element: string; shown: Map<string, string[]> }>, source: Buffer) {
  if (this.resourceQuery.startsWith(SHOWN)) {
    const hash = createHash('sha256')
    for (const file of this.getOptions().shown.get(this.resourceQuery.slice(SHOWN.length)) ?? []) {
      this.addDependency(file)
      hash.update(readFileSync(file))
    }
    return `void '${hash.digest('hex')}'`
  }
  const add = (name: string, data: Uint8Array | string) => {
    const file = nameOf(this._compilation, name, data)
    this.emitFile(file, Buffer.from(data as string), undefined, { minimized: true, immutable: true })
    return file
  }
  const url = (name: string, data: Uint8Array) => `__webpack_public_path__ + ${JSON.stringify(add(name, data))}`
  // new URL() in a player script. Keep the original bytes of the worker or wasm.
  if (!this.resourceQuery) return `module.exports = ${url(basename(this.resourcePath), source)}`
  this.cacheable(false)
  const { choices, element } = this.getOptions()
  if (this.resourceQuery === AUTO) {
    const own = this.mode !== 'production' && choices.auto.sure() ? `\nimport { own } from ${JSON.stringify(strays)}\nown()` : ''
    return !choices.auto.decided() ? 'export {}' : `import ${JSON.stringify(choices.auto.why() ? element : choices.auto.styled() ? runtime().css + CSS_APP : element + APP)}${own}`
  }
  if (this.resourceQuery === CSS_APP) return `import { start } from ${JSON.stringify(this.resourcePath)}\nstart(${codeFor(await styledFor(choices, (name, data) => marked(add(name, data))))})`
  const all = choices.auto.films()
  const known = await Promise.all(all.map(async ({ path, film, loud, colors }) => [url(basename(path), (await choices.live(path, loud, colors.machine)).data), url(`${basename(path, extname(path))}.bin`, film.data) + ` + '${linkedUrl('', film)}'` + (film.score ? ` + '#sound=' + ${url(basename(path) + '.score', film.score)}` : '')]))
  return `import { start } from ${JSON.stringify(element)}\nstart(${known.flat().join(` + '|' + `) || "''"}, ${!choices.auto.linked})`
}
