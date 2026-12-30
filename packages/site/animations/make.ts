/** Writes the animations of this site to src/anim. `pnpm animations [NAME...]`; `inside`, which is six files, needs ffmpeg for its sounds. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { zip } from './zip.ts'

const all: Record<string, () => Promise<object>> = {
  mark: async () => (await import('./mark.ts')).mark,
  logo: async () => (await import('./mark.ts')).logo,
  pulse: async () => (await import('./pulse.ts')).pulse,
  cells: async () => (await import('./cells.ts')).cells,
  hop: async () => (await import('./hop.ts')).hop,
  platelet: async () => (await import('./platelet.ts')).platelet,
  lab: async () => (await import('./lab.ts')).lab,
  count: async () => (await import('./count.ts')).count,
  'count-rive': async () => (await import('./count.ts')).countRive,
  menu: async () => (await import('./menu.ts')).menu,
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
if (!wanted.length || wanted.includes('sea')) {
  const file = (await import('./sea.ts')).sea.write('sea')
  writeFileSync(new URL('sea.riv', folder), file)
  console.log(`${'sea'.padEnd(12)} ${file.length} bytes, ${gzipSync(file, { level: 9 }).length} gzip`)
}

if (!wanted.length || wanted.includes('inside')) {
  const [door, vessel, four, ends, { sample, RATE }] = await Promise.all([import('./inside.ts'), import('./vessel.ts'), import('./residents.ts'), import('./inside-sound.ts'), import('./vessel-sound.ts')])
  const { pads } = await import('./vessel-score.ts')
  // Without the note on how much silence MP3 puts first (`write_xing`): only some browsers go by it, and then they differ.
  const mp3 = (channels: Float32Array[], kbps: number) => {
    const count = channels[0]!.length, data = Buffer.alloc(count * channels.length * 4)
    for (let i = 0; i < count; i++) channels.forEach((x, c) => data.writeFloatLE(x[i]!, (i * channels.length + c) * 4))
    return execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'f32le', '-ar', `${RATE}`, '-ac', `${channels.length}`, '-i', '-', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '0', '-fflags', '+bitexact', '-f', 'mp3', '-'], { input: data })
  }
  const made = (name: string) => { const { channels, kbps } = sample(name); return mp3(channels, kbps) }
  let all = 0
  const write = (name: string, animation: object, machine: object, sounds: Record<string, Buffer>, more: Record<string, object> = {}) => {
    const file = zip({
      'manifest.json': JSON.stringify({ version: '2', generator: 'bloddie', animations: [{ id: name }], stateMachines: [name, ...Object.keys(more)].map((id) => ({ id })) }),
      [`a/${name}.json`]: JSON.stringify(animation), [`s/${name}.json`]: JSON.stringify(machine),
      ...Object.fromEntries(Object.entries(more).map(([name, it]) => [`s/${name}.json`, JSON.stringify(it)])),
      ...Object.fromEntries(Object.entries(sounds).map(([name, data]) => [`u/${name}.mp3`, data])),
    })
    writeFileSync(new URL(`${name}.lottie`, folder), file)
    all += file.length
    const heard = Object.values(sounds).reduce((sum, it) => sum + it.length, 0)
    console.log(`${name.padEnd(12)} ${file.length} bytes, of them ${heard} of sound`)
  }
  write('inside', door.inside, door.machine, Object.fromEntries(Object.entries(ends.sounds).map(([name, make]) => [name, mp3([make()], 48)])))
  write('vessel', vessel.vessel, vessel.machine, Object.fromEntries(vessel.files.map((name) => [name, made(name)])))
  for (const who of ['red', 'white', 'germ', 'drop'] as const) write(who, four.resident(who), four.machine, { [pads[who].sample]: made(pads[who].sample) }, who === 'red' ? { alone: four.alone } : {})
  console.log(`all of the inside has ${all} bytes`)
}
