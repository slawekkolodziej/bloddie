import { Engine as Player, EngineError, type Acting, type Exports } from './acting.ts'
import { Animation as Base } from './animation.ts'
import { extend, loadScore, type instantiate, type Part } from './load-translate.ts'
import { headOf, moreOf } from '../../tiny/src/head.ts'
import { partsOf, rendererMask } from '../../tiny/parts.ts'
import { CORE, SHAPES } from '../parts.ts'
export * from './acting.ts'

type Loader = Awaited<ReturnType<typeof instantiate>>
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

interface UnifiedReelExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  blood_free(ptr: number, len: number): void
  tn_shared(): bigint
  rl_load(ptr: number, len: number, modules: number, shared: bigint): bigint
  rl_unload(h: bigint): void
  rl_image(h: bigint, index: number, w: number, height: number, rgba: number, len: number): number
  rl_view(h: bigint, w: number, height: number, fit: number, ax: number, ay: number, unit: number, mat: number, n: number): number
  rl_command(h: bigint, cmd: number, a: number, b: number): number
  rl_tick(h: bigint, now: number, out: number, n: number): number
  rl_render(h: bigint, fresh: number, px: number, len: number, rect: number, n: number): number
  rl_machine(h: bigint, op: number, a: number, b: number, out: number, n: number): number
}

// Only the module survives this call. Copy out before awaiting the player.
export async function choose(module: WebAssembly.Module, source: Uint8Array, machine?: boolean | string | null) {
  const instance = new WebAssembly.Instance(module)
  const x = instance.exports as unknown as Translator
  const p = x.blood_alloc(source.length, 16)
  if (!p) throw new EngineError('No room for this .riv file')
  new Uint8Array(x.memory.buffer, p, source.length).set(source)
  const mask = x.rc_parts(p, source.length)
  if (mask & ~16) await extend(instance.exports, mask & ~16)
  const h = x.rc_open(p, source.length, 0, 0)
  const problem = x.rc_problem(h)
  const error = (why: string) => new EngineError(`This .riv file can't be played: ${why}`)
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

async function translate(module: WebAssembly.Module, source: Uint8Array, machine?: boolean | string | null, sound?: boolean) {
  const chosen = await choose(module, source, machine)
  const { x, h, ptr, acts, mask, warnings, error, output, decoder } = chosen
  x.rc_info(h, ptr, 8)
  const [, , , , , loops, speed, bounce] = new Float32Array(x.memory.buffer, ptr, 8)
  const recordings = mask & 16 ? sound ? await score(chosen, source) : later(module, source, machine) : undefined
  if (x.rc_program(h) < 0) throw error(decoder.decode(output()))
  const bytes = output()
  const at = bytes.indexOf(10)
  if (at < 0) throw error('it is damaged')
  const line = decoder.decode(bytes.subarray(0, at))
  const facts = Object.fromEntries([...line.matchAll(/(\w+)=(\d+)/g)].map(([, k, v]) => [k!, Number(v)]))
  const needs = partsOf(facts)
  const shape = Object.keys(SHAPES).find(name => needs.every(part => SHAPES[name]!.includes(part)))!
  const build = `${acts || facts.watermark ? 'acts' : 'reel'}-${shape}${facts.watermark ? '-mark' : CORE[shape] && facts.core ? '-core' : ''}`
  const need = rendererMask(needs) | (1 << 28) | ((acts || facts.watermark) ? (1 << 29) : 0)
  const album = [...line.matchAll(/@(\d+)=(\d+)\+(\d+)/g)].map(([, index, pos, len]) => ({
    index: Number(index), bytes: source.slice(Number(pos), Number(pos) + Number(len)),
  }))
  const data = bytes.slice(at + 1)
  return { build, need, mask: sound ? mask : mask & ~16, album, data, warnings, loops, speed, bounce, recordings }
}

// Keep the input, never a translator instance, while waiting for set({ sound: true }).
function later(module: WebAssembly.Module, source: Uint8Array, machine?: boolean | string | null) {
  return async () => score(await choose(module, source, machine), source)
}

async function score(chosen: Awaited<ReturnType<typeof choose>>, source: Uint8Array) {
  const [reader] = await Promise.all([loadScore(), extend(chosen.x as unknown as WebAssembly.Exports, 16)])
  return reader.recordings(chosen, source)
}

type Program = Awaited<ReturnType<typeof translate>>
class Reader extends Player {
  programs = new WeakMap<Uint8Array, Program>()
  #load: (ptr: number, len: number, mask: number) => bigint

  constructor(raw: UnifiedReelExports) {
    const shared = raw.tn_shared()
    super({
      memory: raw.memory,
      blood_alloc: raw.blood_alloc,
      blood_free: raw.blood_free,
      tn_load: (p, n) => raw.rl_load(p, n, 0, shared),
      tn_unload: (h) => raw.rl_unload(h),
      tn_image: (h, i, w, height, rgba, len) => raw.rl_image(h, i, w, height, rgba, len),
      tn_view: (h, w, height, fit, ax, ay, unit, mat, n) => raw.rl_view(h, w, height, fit, ax, ay, unit, mat, n),
      tn_command: (h, cmd, a, b) => raw.rl_command(h, cmd, a, b),
      tn_tick: (h, now, out, n) => raw.rl_tick(h, now, out, n),
      tn_render: (h, fresh, px, len, rect, n) => raw.rl_render(h, fresh, px, len, rect, n),
      tn_machine: (h, op, a, b, out, n) => raw.rl_machine(h, op, a, b, out, n),
    } as Exports)
    this.#load = (p, n, m) => raw.rl_load(p, n, m, shared)
  }

  override async load(input: Uint8Array): Promise<Acting> {
    const program = this.programs.get(input)
    if (!program) return super.load(input)
    const { data, album, warnings, loops, speed, bounce, need } = program
    const h = this.lend(data, p => this.#load(p, data.length, need))
    if (!h) throw new EngineError('Invalid Rive program')
    const { width, height, fps: frameRate, first: firstFrame, last: lastFrame, streams } = headOf(data)
    const { machine: names } = moreOf(data.subarray(streams[4]))
    const images = album.map(({ index }) => [index, 0, 1])
    return {
      h, names, recordings: program.recordings, said: new Set<string>(),
      info: { width, height, frameRate, firstFrame, lastFrame, duration: (lastFrame - firstFrame) / frameRate,
        preview: { build: program.build, mask: program.mask },
        markers: [], themes: [], warnings, background: undefined, ...(images.length && { images }),
        settings: { autoplay: false, loop: !loops, speed: 1, direction: speed! < 0 ? -1 : 1, bounce: !!bounce, stateMachine: !!names } },
      file: { part: async (i: number) => album[i]!.bytes, stop: () => {}, got: 0, since: 0 },
      start: 0, at: 0, until: images.length ? 0 : Infinity, waits: !!images.length,
    } as Acting
  }
}

const neededParts = (mask: number): Part[] => {
  const list: Part[] = ['lines', 'reel']
  if (mask & ((1 << 19) | (1 << 20) | (1 << 23) | 2 | 64 | (1 << 25) | (1 << 26))) list.push('drawings')
  if (mask & (64 | (1 << 25))) list.push('images')
  if (mask & (2 | (1 << 26))) list.push('fx')
  if (mask & (1 << 29)) list.push('acts')
  return list
}

// Stage owns one unified engine instance and adds wasm-split modules as files need them.
export class Engine {
  reader: Reader | undefined
  loader: Loader
  constructor(loader: Loader) { this.loader = loader }
  get bytes() { return { length: this.reader?.bytes.length ?? 0 } }
  async select(source: Uint8Array, machine?: boolean | string | null, sound?: boolean) {
    const [program, core] = await Promise.all([translate(this.loader.module, source, machine, sound), this.loader.engine()])
    await Promise.all(neededParts(program.need).map((part) => core.extend(part)))
    const reader = (this.reader ??= new Reader(core.exports as UnifiedReelExports))
    reader.programs.set(program.data, program)
    return { reader, data: program.data }
  }
}

export class Animation extends Base {
  override async open(pool: Parameters<Base['open']>[0], bytes: Promise<Uint8Array>, alive: () => boolean) {
    const { reader, data } = await (pool as unknown as Engine).select(await bytes, this.options.stateMachine, this.options.sound)
    return super.open(reader as unknown as typeof pool, Promise.resolve(data), alive)
  }
}
