import { readFileSync, writeFileSync } from 'node:fs'
import { minify } from 'terser'

/** A second pass on the bundled scripts where it saves the most over the wire. */
export async function shrink(file: string | URL, externalImports = false) {
  const { code } = await minify(readFileSync(file, 'utf8'), { module: true, ecma: 2022, compress: { passes: 3 } })
  writeFileSync(file, externalImports ? emitted(code!) : code!)
}

/** Bundlers must leave imports of URLs supplied by the plugin alone. */
export const emitted = (code: string) => code.replace(/\bimport\(/g, 'import(/*webpackIgnore:true*//*@vite-ignore*/')

/** Vite otherwise inlines small scripts as data: URLs, which many policies forbid. */
export function separate(file: string | URL) {
  const code = readFileSync(file, 'utf8')
  const missing = 4096 - Buffer.byteLength(code)
  if (missing > 0) writeFileSync(file, `${code}/*${' '.repeat(missing)}*/`)
}
