/**
 * Starts the player for compiled imports, or for .riv files. Runs for their page.js with the query `APP`, and once more when all imports are
 * known: only then it is clear which files the player takes. The same with `AUTO`, for imports that do not say what plays them.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { LoaderContext } from '@rspack/core'
import type { Choices } from '../../core/src/choice.ts'
import { asset } from '../../core/src/asset.ts'
import { lend, lends, rivRuntime, runtime } from '../../core/src/compiled.ts'
import { linkedUrl, styledFor } from '../../core/src/pages.ts'
import { slashes } from '../../core/src/scripts.ts'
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
    return !choices.auto.decided() ? 'export {}' : `import ${JSON.stringify(choices.auto.why() ? element : choices.auto.styled() ? runtime('').css + CSS_APP : this.resourcePath + APP)}${own}`
  }
  if (this.resourceQuery === CSS_APP) return `import { start } from ${JSON.stringify(this.resourcePath)}\nstart(${codeFor(await styledFor(choices, (name, data) => marked(add(name, data))))})`
  const riv = slashes(this.resourcePath) === rivRuntime('').page
  const all = riv ? [] : choices.auto.films()
  const sound = !!choices.app()?.sound || all.some(({ film }) => film.score)
  const files = riv ? choices.rivApp() && rivRuntime(choices.rivApp()!, choices.rivSound()) : choices.app() && runtime(choices.app()!.build, sound)
  const runtimeFiles = runtime(choices.app()?.build ?? '', sound)
  const start = `import { start } from ${JSON.stringify(riv ? rivRuntime('', choices.rivSound()).page : all.length ? runtimeFiles.films : runtimeFiles.page)}\n`
  if (!files) return start
  const { worker, wasm } = files
  const known = await Promise.all(all.map(async ({ path, film, loud, colors }) => [url(basename(path), (await choices.live(path, loud, colors.machine)).data), url(`${basename(path, extname(path))}.bin`, film.data) + (choices.auto.linked ? ` + '${linkedUrl('', film)}'` : '') + (film.score ? ` + '#sound=' + ${url(basename(path) + '.score', film.score)}` : '')]))
  if (!riv && choices.auto.linked) return `import { start } from ${JSON.stringify(element)}\nstart(${known.flat().join(` + '|' + `) || "''"})`
  const builds = { compiled: choices.app()?.build, riv: choices.rivApp() }
  const finished = url(basename(wasm), asset(wasm))
  // With both kinds of files in the build, a page that has both makes each player of the base and a patch.
  const wasmUrl = lends(builds.compiled, builds.riv) ? lend(riv ? 'riv' : 'compiled', builds as Record<'compiled' | 'riv', string>, finished, (path) => url(basename(path), readFileSync(path))) : finished
  const extra = riv ? '' : runtimeFiles.acts.map((path) => ` + '#' + ${url(basename(path), readFileSync(path))}`).join('')
  return `${start}start({ workerUrl: ${url(basename(worker), readFileSync(worker))}, wasmUrl: ${wasmUrl}${extra} }${known.length ? `, ${known.flat().join(` + '|' + `)}` : ''})`
}
