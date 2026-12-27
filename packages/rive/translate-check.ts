/** node packages/rive/translate-check.ts OUT OPEN */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const [, , out, open] = process.argv
const wasm = (file: string) => new WebAssembly.Module(readFileSync(file))
const compiler = wasm('packages/core/dist/rive-compile.wasm')
const translator = wasm(`${out}/riv.wasm`)
const key = new TextDecoder().decode(WebAssembly.Module.customSections(translator, 'build')[0])
const parts = ['text', 'layouts', 'data', 'nested'].map(name => wasm(`${out}/riv-${name}.wasm`))
function program(module: WebAssembly.Module, data: Buffer) {
  const x = new WebAssembly.Instance(module).exports as WebAssembly.Exports & {
    memory: WebAssembly.Memory
    blood_alloc(n: number, align: number): number
    rc_parts(p: number, n: number): number
    rc_open(p: number, n: number, board: number, length: number): bigint
    rc_choose(h: bigint, how: number, p: number, n: number): number
    rc_program(h: bigint): number
    rc_out(h: bigint, p: number, n: number): number
  }
  const p = x.blood_alloc(data.length, 16)
  new Uint8Array(x.memory.buffer, p, data.length).set(data)
  if (module === translator) {
    const mask = x.rc_parts(p, data.length)
    parts.forEach((part, i) => { if (mask & (1 << i)) new WebAssembly.Instance(part, { [key]: x }) })
  }
  const h = x.rc_open(p, data.length, 0, 0)
  if (x.rc_choose(h, 0, 0, 0) < 0) return
  const n = x.rc_program(h)
  if (n < 0) return
  const at = x.blood_alloc(n, 16)
  assert.equal(x.rc_out(h, at, n), n)
  const bytes = Buffer.from(x.memory.buffer, at, n)
  const start = bytes.indexOf(10)
  return { facts: bytes.toString('utf8', 0, start).split(' ').filter(x => !/^(area|draw|clip)=/.test(x)).sort(), bytes: bytes.subarray(start + 1) }
}
let checked = 0, refused = 0, extra = 0
for (const line of readFileSync('scripts/rive-corpus.tsv', 'utf8').split('\n')) {
  const [id,,,,split] = line.split('\t')
  if (split !== 'open' || !id) continue
  const source = readFileSync(`${open}/${id.slice(0, 2)}/${id}/file.riv`)
  const a = program(compiler, source), b = program(translator, source)
  if (!a) { if (b) extra++; else refused++; continue }
  assert(b && b.bytes.equals(a.bytes), id)
  assert.deepEqual(b.facts, a.facts, id)
  checked++
}
console.log({ checked, refused, extra })
