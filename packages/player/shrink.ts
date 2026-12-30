import { readFileSync, writeFileSync } from 'node:fs'
import { minify } from 'terser'

/** A second pass on the bundled scripts where it saves the most over the wire. */
export async function shrink(file: string | URL) {
  const { code } = await minify(readFileSync(file, 'utf8'), { module: true, ecma: 2022, compress: { passes: 3 } })
  writeFileSync(file, code!)
}
