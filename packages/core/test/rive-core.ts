/** node packages/core/test/rive-core.ts [--verify] > builds.tsv, with the files of scripts/fetch-corpus.sh in corpus/
 * Compare program builds, including for loops that could also be CSS or flat. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import sharp from 'sharp'
import { rivPlayer, rivPlays } from '../src/compiled.ts'
import { instance } from '../src/convert.ts'

const dist = new URL('../dist/', import.meta.url)
const modules = new Map<string, WebAssembly.Module>()
function open(name: string) {
  if (!modules.has(name)) modules.set(name, new WebAssembly.Module(readFileSync(new URL(name + '.wasm', dist))))
  const module = modules.get(name)!
  return (name === 'rive-compile' ? instance(module) : new WebAssembly.Instance(module).exports) as unknown as {
    memory: WebAssembly.Memory
    blood_alloc(n: number, align: number): number
    rc_open(p: number, n: number, board: number, length: number): bigint
    rc_choose(h: bigint, mode: number, p: number, n: number): number
    rc_program(h: bigint): number
    rc_out(h: bigint, p: number, n: number): number
    tn_load(p: number, n: number): bigint
    tn_view(h: bigint, ...args: number[]): number
    tn_image(h: bigint, ...args: number[]): number
    tn_tick(h: bigint, ...args: number[]): number
    tn_render(h: bigint, ...args: number[]): number
  }
}
function put(x: ReturnType<typeof open>, data: Uint8Array) {
  const p = x.blood_alloc(data.length, 16)
  new Uint8Array(x.memory.buffer, p, data.length).set(data)
  return p
}
type Image = { index: number, width: number, height: number, rgba: Buffer }
function player(build: string, data: Buffer) {
  const x = open('riv/' + build)
  const h = x.tn_load(put(x, data), data.length)
  assert(h, build)
  return (images: Image[]) => {
    for (const { index, width, height, rgba } of images) assert.equal(x.tn_image(h, index, width, height, put(x, rgba), rgba.length), 0)
    const bytes = 256 * 256 * 4, px = x.blood_alloc(bytes, 16), out = x.blood_alloc(64, 16)
    assert.equal(x.tn_view(h, 256, 256, 0, .5, .5, 1, out, 6), 0)
    return (time: number) => {
      x.tn_tick(h, time, out, 2)
      assert(x.tn_render(h, 1, px, bytes, out, 4) >= 0)
      return Buffer.from(x.memory.buffer, px, bytes)
    }
  }
}

const counts: Record<string, number> = {}
let checked = 0
for (const line of readFileSync('scripts/rive-corpus.tsv', 'utf8').split('\n')) {
  const [id, , , , , , holdout] = line.split('\t')
  if (holdout || !id?.endsWith('.riv') || !existsSync(`corpus/${id}`)) continue
  const source = readFileSync(`corpus/${id}`)
  const x = open('rive-compile')
  const h = x.rc_open(put(x, source), source.length, 0, 0), mode = x.rc_choose(h, 0, 0, 0)
  if (mode < 0) continue
  const n = x.rc_program(h)
  if (n < 0) continue
  const p = x.blood_alloc(n, 16)
  assert.equal(x.rc_out(h, p, n), n)
  const bytes = Buffer.from(x.memory.buffer, p, n), start = bytes.indexOf(10)
  const facts = Object.fromEntries(bytes.toString('utf8', 0, start).split(' ').map(item => {
    const [key, value] = item.split('=')
    return [key!, Number(value)]
  }))
  const data = bytes.subarray(start + 1)
  const riv = { acts: !!mode, program: { facts, data } }
  const { build } = rivPlayer([riv], [undefined])
  const key = `${build} ${facts.core}`
  counts[key] = (counts[key] ?? 0) + 1
  console.log(`${id}\t${build}\t${facts.core}`)
  if (!process.argv.includes('--verify')) continue
  assert(rivPlays(build, riv))
  const chosen = player(build, data)
  if (!facts.core) {
    const core = open(`riv/${mode ? 'acts' : 'reel'}-pictures-core`)
    assert.equal(core.tn_load(put(core, data), data.length), 0n, id)
  }
  if (mode && build.endsWith('-core') && checked < 100) {
    const images: Image[] = []
    for (const [, index, offset, length] of bytes.toString('utf8', 0, start).matchAll(/@(\d+)=(\d+)\+(\d+)/g)) {
      const { data: rgba, info } = await sharp(source.subarray(Number(offset), Number(offset) + Number(length))).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      images.push({ index: Number(index), width: info.width, height: info.height, rgba })
    }
    const small = chosen(images), full = player('acts-full', data)(images)
    for (const t of [1, 17, 100, 250, 500, 1000]) assert(small(t).equals(full(t)), `${id} at ${t}`)
    checked++
  }
}
console.error(counts, { checked })
if (process.argv.includes('--verify')) assert.equal(checked, 100)
