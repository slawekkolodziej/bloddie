/** `import hero from './hero.json?bloddie'` */
import type { LoaderContext } from '@rspack/core'
import type { Choices } from '../../core/src/choice.ts'
import { imported } from '../../core/src/pages.ts'
import { bringsEngine } from '../../core/src/scripts.ts'
import { inject } from '../../core/src/styles.ts'
import { rivRuntime, runtime } from '../../core/src/compiled.ts'
import { APP, AUTO, strays } from './app.ts'
import { codeFor, marked, nameOf } from './output.ts'

export default async function (this: LoaderContext<{ choices: Choices; element: string }>) {
  const done = this.async()
  try {
    const put = (name: string, data: Uint8Array | string) => {
      const file = nameOf(this._compilation, name, data)
      this.emitFile(file, typeof data === 'string' ? data : Buffer.from(data))
      return marked(file)
    }
    const { all, backend, auto, riv, rivLinked } = await imported(this.resourcePath, this.resourceQuery.slice(1), this.getOptions().choices, put)
    const code = codeFor(all)
    const player = riv ? rivRuntime('').page + APP : rivLinked ? this.getOptions().element : auto ? runtime('').page + AUTO : backend ? runtime('').page + APP : bringsEngine(this.resourcePath + this.resourceQuery) && this.getOptions().element
    const watched = auto && this.mode !== 'production'
    done(null, `${player ? `import ${JSON.stringify(player)}\n` : ''}${all.still ? inject + '\n' : ''}${watched ? `import { imported } from ${JSON.stringify(strays)}\nconst it = ${code}\nif (globalThis.document) imported(it.src)\nexport default it` : `export default ${code}`}`)
  } catch (error) {
    done(error as Error)
  }
}
export const raw = true
