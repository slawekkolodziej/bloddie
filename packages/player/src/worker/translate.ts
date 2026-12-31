/** Loaded on demand in the unified worker when an uncompiled `.riv` file is opened directly. */
import { partsOf, rendererMask } from '../../../tiny/parts.ts'
import { CORE, SHAPES } from '../../../rive/parts.ts'
import type { Engine, Exports } from './engine.ts'
import type * as Reel from './reel.ts'

interface Translator {
  memory: WebAssembly.Memory
  blood_alloc(n: number, align: number): number
  rc_parts(p: number, n: number): number
  rc_open(p: number, n: number, board: number, length: number): bigint
  rc_problem(h: bigint): number
  rc_choose(h: bigint, how: number, p: number, n: number): number
  rc_info(h: bigint, p: number, n: number): number
  rc_program(h: bigint): number
  rc_sound(h: bigint): number
  rc_out(h: bigint, p: number, n: number): number
}

let told = false

const fail = (message: string) => Object.assign(new Error(message), { name: 'EngineError' })

const NAMES = ['riv.wasm', 'riv-text.wasm', 'riv-layouts.wasm', 'riv-data.wasm', 'riv-nested.wasm', 'riv-sound.wasm', 'riv-watermark.wasm']

function at(rivUrls: URL[], index: number, wasmUrl: string | undefined) {
  return wasmUrl ? new URL(`./${NAMES[index]!}`, wasmUrl).href : rivUrls[index]!.href.replace(/\?no-inline$/, '')
}

type CompileWasm = (url: string) => Promise<WebAssembly.Module>

async function extendTranslator(exports: WebAssembly.Exports, core: WebAssembly.Module, rivUrls: URL[], wasmUrl: string | undefined, which: number, compileWasm: CompileWasm) {
  const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
  await Promise.all([0, 1, 2, 3, 4, 5].filter((i) => which & (1 << i)).map(async (i) => {
    await WebAssembly.instantiate(await compileWasm(at(rivUrls, i + 1, wasmUrl)), { [build]: exports })
  }))
}

async function choose(module: WebAssembly.Module, rivUrls: URL[], wasmUrl: string | undefined, source: Uint8Array, compileWasm: CompileWasm, machine?: boolean | string | null) {
  const instance = new WebAssembly.Instance(module)
  const x = instance.exports as unknown as Translator
  const p = x.blood_alloc(source.length, 16)
  if (!p) throw fail('No room for this .riv file')
  new Uint8Array(x.memory.buffer, p, source.length).set(source)
  const mask = x.rc_parts(p, source.length)
  if (mask & ~16) await extendTranslator(instance.exports, module, rivUrls, wasmUrl, mask & ~16, compileWasm)
  const h = x.rc_open(p, source.length, 0, 0)
  const problem = x.rc_problem(h)
  const error = (why: string) => fail(`This .riv file can't be played: ${why}`)
  if (problem) throw error(({ '-2': 'it is not a .riv file', '-4': 'it is too large', '-7': 'it uses a newer version of the .riv format' } as Record<number, string>)[problem] ?? 'it is damaged')
  const name = new TextEncoder().encode(typeof machine === 'string' ? machine : '')
  const ptr = x.blood_alloc(Math.max(32, name.length), 16)
  if (!ptr) throw error('no room for settings')
  new Uint8Array(x.memory.buffer, ptr, name.length).set(name)
  const decoder = new TextDecoder()
  const output = () => {
    const length = x.rc_out(h, 0, 0)
    const at = x.blood_alloc(length, 16)
    if (!at || x.rc_out(h, at, length) !== length) throw error('it is damaged')
    return new Uint8Array(x.memory.buffer, at, length)
  }
  let acts = x.rc_choose(h, machine === false ? 2 : name.length ? 1 : 0, ptr, name.length)
  const warnings: string[] = []
  if (acts < 0) {
    const why = decoder.decode(output())
    if (machine != null || (acts = x.rc_choose(h, 2, 0, 0)) < 0) throw error(why)
    if (why !== 'it has no animation') warnings.push(why)
  }
  return { x, h, ptr, acts, mask, warnings, error, output, decoder }
}

async function recordings(chosen: Awaited<ReturnType<typeof choose>>, module: WebAssembly.Module, rivUrls: URL[], wasmUrl: string | undefined, source: Uint8Array, compileWasm: CompileWasm) {
  await extendTranslator(chosen.x as unknown as WebAssembly.Exports, module, rivUrls, wasmUrl, 16, compileWasm)
  const length = chosen.x.rc_sound(chosen.h)
  if (length <= 0) return
  const words = new Uint32Array(chosen.output().slice().buffer)
  const files = Array.from({ length: words[0]! }, (_, i) => {
    const start = words[3 + i * 4]!
    return source.subarray(start, start + words[4 + i * 4]!)
  })
  if (files.some((file) => !file.length)) chosen.warnings.push('a sound is missing or too large and was skipped')
  return { plan: words.buffer, files }
}

export interface Translated {
  build: string
  need: number
  mask: number
  album: { index: number; bytes: Uint8Array<ArrayBuffer> }[]
  data: Uint8Array<ArrayBuffer>
  warnings: string[]
  loops: number
  speed: number
  bounce: number
  recordings: { plan: ArrayBuffer; files: Uint8Array[] } | (() => Promise<{ plan: ArrayBuffer; files: Uint8Array[] } | undefined>) | undefined
}

export async function open(
  engine: Engine,
  exports: Exports,
  shared: bigint,
  rivUrls: URL[],
  wasmUrl: string | undefined,
  source: Uint8Array,
  machine: boolean | string | null | undefined,
  sound: boolean | undefined,
  loadReel: () => Promise<typeof Reel>,
  compileWasm: CompileWasm,
): Promise<Engine> {
  if (!told) {
    told = true
    console.info('bloddie: For smaller downloads, compile .riv files with a plugin or optimize().')
  }
  const module = await compileWasm(at(rivUrls, 0, wasmUrl))
  const chosen = await choose(module, rivUrls, wasmUrl, source, compileWasm, machine)
  const { x, h, ptr, acts, mask, warnings, error, output, decoder } = chosen
  x.rc_info(h, ptr, 8)
  const [, , , , , loops = 0, speed = 1, bounce = 0] = new Float32Array(x.memory.buffer, ptr, 8)
  const audio = mask & 16
    ? sound
      ? await recordings(chosen, module, rivUrls, wasmUrl, source, compileWasm)
      : async () => recordings(await choose(module, rivUrls, wasmUrl, source, compileWasm, machine), module, rivUrls, wasmUrl, source, compileWasm)
    : undefined
  if (x.rc_program(h) < 0) throw error(decoder.decode(output()))
  const bytes = output()
  const nl = bytes.indexOf(10)
  if (nl < 0) throw error('it is damaged')
  const line = decoder.decode(bytes.subarray(0, nl))
  const facts = Object.fromEntries([...line.matchAll(/(\w+)=(\d+)/g)].map(([, k, v]) => [k!, Number(v)]))
  const needs = partsOf(facts)
  const shape = Object.keys(SHAPES).find((name) => needs.every((part) => SHAPES[name]!.includes(part)))!
  const build = `${acts || facts.watermark ? 'acts' : 'reel'}-${shape}${facts.watermark ? '-mark' : CORE[shape] && facts.core ? '-core' : ''}`
  const need = rendererMask(needs) | (1 << 21) | (1 << 28) | ((acts || facts.watermark) ? (1 << 29) : 0)
  const album = [...line.matchAll(/@(\d+)=(\d+)\+(\d+)/g)].map(([, index, pos, len]) => ({
    index: Number(index),
    bytes: source.slice(Number(pos), Number(pos) + Number(len)),
  }))
  const program: Translated = { build, need, mask: sound ? mask : mask & ~16, album, data: bytes.slice(nl + 1), warnings, loops, speed, bounce, recordings: audio }
  const [reel, missing] = await Promise.all([loadReel(), engine.extend(need)])
  if (missing.length) throw new Error(missing.join(', '))
  return reel.translated(exports, program, shared)
}
