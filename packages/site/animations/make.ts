/** Writes the animations of this site to src/anim. `pnpm animations [NAME...]`; `inside` needs ffmpeg for its sounds. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { zip } from './zip.ts'

const all: Record<string, () => Promise<object>> = {
  mark: async () => (await import('./mark.ts')).mark,
  pulse: async () => (await import('./pulse.ts')).pulse,
  press: async () => (await import('./press.ts')).press,
  cells: async () => (await import('./cells.ts')).cells,
  hop: async () => (await import('./hop.ts')).hop,
  bat: async () => (await import('./bat.ts')).bat,
  flood: async () => (await import('./flood.ts')).flood,
}
for (const name of ['blob', 'rod', 'virus', 'chain', 'amoeba', 'twins'] as const) all[`germ-${name}`] = async () => (await import('./germs.ts')).germs[name]
const wanted = process.argv.slice(2)
const folder = new URL('../src/anim/', import.meta.url)
mkdirSync(folder, { recursive: true })
for (const [name, make] of Object.entries(all)) {
  if (wanted.length && !wanted.includes(name)) continue
  const text = JSON.stringify(await make())
  writeFileSync(new URL(`${name}.json`, folder), text)
  console.log(`${name.padEnd(12)} ${text.length} bytes, ${gzipSync(text, { level: 9 }).length} gzip`)
}

if (!wanted.length || wanted.includes('inside')) {
  const { inside, machine } = await import('./inside.ts'), { sounds, wav } = await import('./inside-sound.ts')
  const mp3 = (samples: Float32Array) => execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'wav', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '48k', '-map_metadata', '-1', '-fflags', '+bitexact', '-f', 'mp3', '-'], { input: wav(samples) })
  const file = zip({
    'manifest.json': JSON.stringify({ version: '2', generator: 'bloddie', animations: [{ id: 'inside' }], stateMachines: [{ id: 'visit' }] }),
    'a/inside.json': JSON.stringify(inside),
    's/visit.json': JSON.stringify(machine),
    ...Object.fromEntries(Object.entries(sounds).map(([name, make]) => [`u/${name}.mp3`, mp3(make())])),
  })
  writeFileSync(new URL('inside.lottie', folder), file)
  console.log(`inside       ${file.length} bytes, of them ${gzipSync(JSON.stringify(inside), { level: 9 }).length} for the picture and ${gzipSync(JSON.stringify(machine), { level: 9 }).length} for the states`)
}
