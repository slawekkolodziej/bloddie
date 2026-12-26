/** Compiles an animation for this player: `node compile.ts FILE OUT`, or `node compile.ts FILE` to see what would be in the file. */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { convertHere } from '../core/src/compiler.ts'
import type { Film } from '../core/src/convert.ts'

/** Fails with the reason if it takes the engine. */
export async function compile(path: string, film: true | 'listing' = true): Promise<Film> {
  const load = (image: string) => readFile(resolve(dirname(path), image)).catch(() => undefined)
  const { film: made, filmProblem } = await convertHere(await readFile(path), { load, film })
  if (!made) throw new Error(filmProblem)
  return made
}

/** As the plugin sends it. */
export const pack = (data: Uint8Array) => deflateRawSync(data, { level: 9 })

if (import.meta.main) {
  const [path, out] = process.argv.slice(2)
  if (!path) throw new Error('node compile.ts FILE [OUT]')
  const { data, facts } = await compile(path, out ? true : 'listing')
  if (out) await writeFile(out, pack(data))
  console.log(out ? Object.entries(facts).map(([name, n]) => `${name}=${n}`).join(' ') : new TextDecoder().decode(data))
}
