/** `import hero from './hero.json?bloddie'` */
import type { LoaderContext } from '@rspack/core'
import type { Choices } from '../../core/src/choice.ts'
import { imported } from '../../core/src/pages.ts'
import { css } from '../../vite/src/markup.ts'
import { nameOf } from './output.ts'

/** Stands for a URL until it is code: how those start is only known in the browser. */
const MARK = 'bloddie:url:'

/** Not every project has a rule for stylesheets. */
const style = `if(globalThis.document&&!document.getElementById('bloddie-still')){const s=document.createElement('style');s.id='bloddie-still';s.textContent=${JSON.stringify(css)};document.head.prepend(s)}`

export default async function (this: LoaderContext<{ choices: Choices }>) {
  const done = this.async()
  try {
    const put = (name: string, data: Uint8Array | string) => {
      const file = nameOf(this._compilation, name, data)
      this.emitFile(file, typeof data === 'string' ? data : Buffer.from(data))
      return `${MARK}${file}"`
    }
    const { choices } = this.getOptions()
    const { all, it, no } = await imported(this.resourcePath, this.resourceQuery.slice(1), choices, put)
    choices.tell(this.resourcePath, it, no)
    // The quote at the end of a mark ends the string, which goes on after the URL.
    const code = JSON.stringify(all).replace(/bloddie:url:([^"\\]*)\\"/g, '"+__webpack_public_path__+"$1')
    done(null, `${all.still ? style + '\n' : ''}export default ${code}`)
  } catch (error) {
    done(error as Error)
  }
}
export const raw = true
