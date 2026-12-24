// Loads engine.wasm the way the worker does and plays one file: node engine-smoke.mjs [file.json]
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { moduleUrls, PARSE } from '../src/worker/modules.ts'

const root = new URL('../../../', import.meta.url)
const file = process.argv[2] ?? new URL('corpus/lottiefiles/shapes/ellipse.json', root)
const parts = Object.keys(moduleUrls)
const compile = (name) => new WebAssembly.Module(readFileSync(new URL(`packages/player/dist/${name}.wasm`, root)))
const module = compile('engine')
assert.deepEqual(WebAssembly.Module.imports(module), [], 'the engine must not import anything')
const { exports: e } = new WebAssembly.Instance(module)
const build = new TextDecoder().decode(WebAssembly.Module.customSections(module, 'build')[0])

/** Adds the modules in a mask, as the worker does once they are downloaded. */
function extend(mask) {
  for (const [i, name] of parts.entries()) if (mask & (1 << i)) new WebAssembly.Instance(compile(name), { [build]: e })
  assert.equal(e.bl_have(h, mask), 0)
}

/** Room for `n` items of a typed array type. Views die when memory grows, so make them late. */
function room(Type, n) {
  const bytes = n * Type.BYTES_PER_ELEMENT
  const ptr = e.blood_alloc(bytes, 16) >>> 0
  assert.notEqual(ptr, 0, 'out of memory')
  return { ptr, n, view: () => new Type(e.memory.buffer, ptr, n), free: () => e.blood_free(ptr, bytes) }
}

const h = e.bl_engine_new()
const source = readFileSync(file)
assert.equal(e.bl_have(h, PARSE), 0)
const data = room(Uint8Array, source.length)
data.view().set(source)
let id = e.bl_load(h, data.ptr, data.n)
if (id < -64) {
  extend(-64 - id)
  id = e.bl_load(h, data.ptr, data.n)
}
data.free()
assert.ok(id >= 0, `load answered ${id}`)
const needs = e.bl_needs(h, id)
extend(needs)

const info = room(Float32Array, 9)
assert.equal(e.bl_info(h, id, info.ptr, info.n), 0)
const [width, height, fps, first, last] = info.view()
assert.ok(width > 0 && height > 0 && fps > 0 && last > first, 'bad info')

const w = 256
const hpx = Math.max(1, Math.round((w * height) / width))
assert.equal(e.bl_view(h, id, w, hpx, 0, 0.5, 0.5), 0)
assert.equal(e.bl_command(h, id, 1, 0, 0), 0)
const px = room(Uint8Array, w * hpx * 4)
const rect = room(Int32Array, 4)
const out = room(Float32Array, 2)

let renders = 0
let mostPainted = 0
let pages = 0
const start = performance.now()
const ticks = Math.min(600, Math.ceil(((last - first) / fps) * 60))
for (let i = 0; i < ticks; i++) {
  const events = e.bl_tick(h, id, (i * 1000) / 60, out.ptr, out.n)
  assert.ok(events >= 0, `tick answered ${events}`)
  if (!(events & 1)) continue
  const answer = e.bl_render(h, id, i === 0 ? 1 : 0, px.ptr, px.n, rect.ptr, rect.n)
  assert.ok(answer >= 0, `render answered ${answer}`)
  if (answer & 1) {
    renders++
    const [x, y, rw, rh] = rect.view()
    assert.ok(x >= 0 && y >= 0 && rw > 0 && rh > 0 && x + rw <= w && y + rh <= hpx, 'rect outside the canvas')
  }
  const pixels = px.view()
  let painted = 0
  for (let p = 3; p < pixels.length; p += 4) if (pixels[p] > 0) painted++
  mostPainted = Math.max(mostPainted, painted)
  // Buffers may still grow in the first half; after that memory has to be steady.
  if (i === ticks >> 1) pages = e.memory.buffer.byteLength
}
const ms = performance.now() - start
assert.ok(mostPainted > 0, 'every frame was empty')
if (ticks > 60) assert.ok(e.memory.buffer.byteLength <= pages * 1.5, 'memory keeps growing')
assert.equal(e.bl_unload(h, id), 0)
console.log(
  `ok: modules ${parts.filter((_, i) => needs & (1 << i)).join(' ') || 'none'}, ${ticks} ticks, ${renders} renders, ${mostPainted} of ${w * hpx} pixels painted at most, ` +
    `${(ms / ticks).toFixed(3)} ms per tick, ${e.memory.buffer.byteLength >> 10} KB memory`,
)
