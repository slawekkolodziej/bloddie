/** node packages/rive/translate-check.ts OUT, with the files of scripts/fetch-corpus.sh in corpus/ */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { instance } from '../core/src/convert.ts'
const [, , out] = process.argv
const wasm = (file: string) => new WebAssembly.Module(readFileSync(file))
const compiler = wasm('packages/core/dist/rive-compile.wasm')
const translator = wasm(`${out}/riv.wasm`)
const key = new TextDecoder().decode(WebAssembly.Module.customSections(translator, 'build')[0])
const parts = ['text', 'layouts', 'data', 'nested', 'sound', 'watermark'].map(name => wasm(`${out}/riv-${name}.wasm`))
function program(module: WebAssembly.Module, data: Buffer) {
  const x = instance(module) as unknown as WebAssembly.Exports & {
    memory: WebAssembly.Memory
    blood_alloc(n: number, align: number): number
    rc_parts(p: number, n: number): number
    rc_open(p: number, n: number, board: number, length: number): bigint
    rc_choose(h: bigint, how: number, p: number, n: number): number
    rc_program(h: bigint): number
    rc_sound(h: bigint): number
    rc_out(h: bigint, p: number, n: number): number
  }
  const p = x.blood_alloc(data.length, 16)
  new Uint8Array(x.memory.buffer, p, data.length).set(data)
  let mask = 16
  if (module === translator) {
    mask = x.rc_parts(p, data.length)
    parts.forEach((part, i) => { if (mask & (1 << i)) new WebAssembly.Instance(part, { [key]: x }) })
  }
  const h = x.rc_open(p, data.length, 0, 0)
  if (x.rc_choose(h, 0, 0, 0) < 0) return
  const size = mask & 16 ? x.rc_sound(h) : 0
  const ptr = x.blood_alloc(size || 1, 16)
  if (size) assert.equal(x.rc_out(h, ptr, size), size)
  const score = Buffer.from(new Uint8Array(x.memory.buffer, ptr, size))
  const n = x.rc_program(h)
  if (n < 0) return
  const at = x.blood_alloc(n, 16)
  assert.equal(x.rc_out(h, at, n), n)
  const bytes = Buffer.from(x.memory.buffer, at, n)
  const start = bytes.indexOf(10)
  return { score, facts: bytes.toString('utf8', 0, start).split(' ').filter(x => !/^(area|draw|clip)=/.test(x)).sort(), bytes: bytes.subarray(start + 1) }
}
let checked = 0, refused = 0, extra = 0
for (const line of readFileSync('scripts/rive-corpus.tsv', 'utf8').split('\n')) {
  const [id, , , , , , holdout] = line.split('\t')
  if (holdout || !id?.endsWith('.riv') || !existsSync(`corpus/${id}`)) continue
  const source = readFileSync(`corpus/${id}`)
  const a = program(compiler, source), b = program(translator, source)
  if (!a) { if (b) extra++; else refused++; continue }
  assert(b && b.bytes.equals(a.bytes), id)
  assert(b.score.equals(a.score), id)
  assert.deepEqual(b.facts, a.facts, id)
  checked++
}
console.log({ checked, refused, extra })
