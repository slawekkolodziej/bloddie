import { createHash } from 'node:crypto'
import type { Compilation } from '@rspack/core'

/** Where the project wants its files, as for any other image or font. */
export function nameOf(compilation: Compilation, name: string, data: Uint8Array | string) {
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 16)
  const template = compilation.outputOptions.assetModuleFilename ?? '[hash][ext]'
  // For a file, all of them are the hash of its content.
  const path = typeof template === 'string' ? template.replace(/\[(module)?hash/g, '[contenthash') : template
  // Webpack knows hashes of content only for modules.
  const context = { filename: name, contentHash: hash, module: { id: name, hash } }
  return compilation.getAssetPath(path, context).replace(/^\.?\//, '')
}

/** Stands for a URL until it is code: how those start is only known in the browser. */
const MARK = 'bloddie:url:'
export const marked = (file: string) => `${MARK}${file}"`
/** The quote at the end of a mark ends the string, which goes on after the URL. */
export const codeFor = (all: unknown) => JSON.stringify(all).replace(/bloddie:url:([^"\\]*)\\"/g, '"+__webpack_public_path__+"$1')
