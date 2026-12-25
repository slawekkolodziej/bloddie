/** Writes the animations of this site to src/anim. `pnpm animations [NAME...]` */
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const all: Record<string, () => Promise<object>> = {
  mark: async () => (await import('./mark.ts')).mark,
  pulse: async () => (await import('./pulse.ts')).pulse,
  press: async () => (await import('./press.ts')).press,
  cells: async () => (await import('./cells.ts')).cells,
  hop: async () => (await import('./hop.ts')).hop,
  bat: async () => (await import('./bat.ts')).bat,
  flood: async () => (await import('./flood.ts')).flood,
}
for (const name of ['blob', 'rod', 'virus', 'worm', 'amoeba', 'twins'] as const) all[`germ-${name}`] = async () => (await import('./germs.ts')).germs[name]
const wanted = process.argv.slice(2)
const folder = new URL('../src/anim/', import.meta.url)
mkdirSync(folder, { recursive: true })
for (const [name, make] of Object.entries(all)) {
  if (wanted.length && !wanted.includes(name)) continue
  const text = JSON.stringify(await make())
  writeFileSync(new URL(`${name}.json`, folder), text)
  console.log(`${name.padEnd(12)} ${text.length} bytes, ${gzipSync(text, { level: 9 }).length} gzip`)
}
