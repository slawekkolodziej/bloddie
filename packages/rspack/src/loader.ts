/** `import hero from './hero.json?bloddie'` */
import type { LoaderContext } from '@rspack/core'
import type { Choices } from '../../core/src/choice.ts'
import { imported } from '../../core/src/pages.ts'
import { bringsEngine } from '../../core/src/scripts.ts'
import { css } from '../../core/src/styles.ts'
import { rivRuntime, runtime } from '../../core/src/compiled.ts'
import { APP, AUTO, strays } from './app.ts'
import { nameOf } from './output.ts'

/** Stands for a URL until it is code: how those start is only known in the browser. */
const MARK = 'bloddie:url:'

/** Not every project has a rule for stylesheets. */
const style = `if(globalThis.document&&!document.getElementById('bloddie-still')){const s=document.createElement('style');s.id='bloddie-still';s.textContent=${JSON.stringify(css)};document.head.prepend(s)}`

export default async function (this: LoaderContext<{ choices: Choices; element: string }>) {
  const done = this.async()
  try {
    const put = (name: string, data: Uint8Array | string) => {
      const file = nameOf(this._compilation, name, data)
      this.emitFile(file, typeof data === 'string' ? data : Buffer.from(data))
      return `${MARK}${file}"`
    }
    const { all, backend, auto, riv } = await imported(this.resourcePath, this.resourceQuery.slice(1), this.getOptions().choices, put)
    // The quote at the end of a mark ends the string, which goes on after the URL.
    const code = JSON.stringify(all).replace(/bloddie:url:([^"\\]*)\\"/g, '"+__webpack_public_path__+"$1')
    const player = riv ? rivRuntime('').page + APP : auto ? runtime('').page + AUTO : backend ? runtime('').page + APP : bringsEngine(this.resourcePath + this.resourceQuery) && this.getOptions().element
    const watched = auto && this.mode !== 'production'
    done(null, `${player ? `import ${JSON.stringify(player)}\n` : ''}${all.still ? style + '\n' : ''}${watched ? `import { imported } from ${JSON.stringify(strays)}\nconst it = ${code}\nif (globalThis.document) imported(it.src)\nexport default it` : `export default ${code}`}`)
  } catch (error) {
    done(error as Error)
  }
}
export const raw = true
