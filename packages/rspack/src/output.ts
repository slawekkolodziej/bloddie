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
