import { Engine as Player, EngineError, type Acting, type Exports } from './acting.ts'
import { Animation as Base } from './animation.ts'
import { extend, loadScore, type instantiate } from './load-translate.ts'
import { headOf, moreOf } from '../../tiny/src/head.ts'
import { partsOf } from '../../tiny/parts.ts'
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

// Only the module survives this call. Copy out before awaiting the player.
export async function choose(module: WebAssembly.Module, source: Uint8Array, machine?: boolean | string | null) {
  const instance = new WebAssembly.Instance(module)
  const x = instance.exports as unknown as Translator
  const p = x.blood_alloc(source.length, 16)
  if (!p) throw new EngineError('No room for this .riv file')
  new Uint8Array(x.memory.buffer, p, source.length).set(source)
  const mask = x.rc_parts(p, source.length)
  if (mask & 15) await extend(instance.exports, mask & 15)
  const h = x.rc_open(p, source.length, 0, 0)
  const problem = x.rc_problem(h)
  const error = (why: string) => new EngineError(`This .riv file can't be played: ${why}`)
  if (problem) throw error(({ '-2': 'it is not a .riv file', '-4': 'it is too large', '-7': 'it uses a newer version of the .riv format' } as Record<number, string>)[problem] ?? 'it is damaged')
  const name = new TextEncoder().encode(typeof machine === 'string' ? machine : '')
  const ptr = x.blood_alloc(Math.max(32, name.length), 16)
  if (!ptr) throw error('there is no room for its settings')
  new Uint8Array(x.memory.buffer, ptr, name.length).set(name)
  const decoder = new TextDecoder()
  const reason = () => {
    const length = x.rc_out(h, 0, 0)
    const at = x.blood_alloc(length, 16)
    if (!at || x.rc_out(h, at, length) !== length) throw error('it is damaged')
    return decoder.decode(new Uint8Array(x.memory.buffer, at, length))
  }
  let acts = x.rc_choose(h, machine === false ? 2 : name.length ? 1 : 0, ptr, name.length)
  const warnings: string[] = []
  if (acts < 0) {
    const why = reason()
    if (machine != null || (acts = x.rc_choose(h, 2, 0, 0)) < 0) throw error(why)
    if (why !== 'it has no animation') warnings.push(why)
  }
  return { x, h, ptr, acts, mask, warnings, error, reason, decoder }
}

async function translate(module: WebAssembly.Module, source: Uint8Array, machine?: boolean | string | null, sound?: boolean) {
  const chosen = await choose(module, source, machine)
  const { x, h, ptr, acts, mask, warnings, error, reason, decoder } = chosen
  x.rc_info(h, ptr, 8)
  const [, , , , , loops, speed, bounce] = new Float32Array(x.memory.buffer, ptr, 8)
  const recordings = mask & 16 ? sound ? await score(chosen, source) : later(module, source, machine) : undefined
  if (x.rc_program(h) < 0) throw error(reason())
  const size = x.rc_out(h, 0, 0)
  const out = x.blood_alloc(size, 16)
  if (!out || x.rc_out(h, out, size) !== size) throw new EngineError('Cannot write the Rive program')
  const bytes = new Uint8Array(x.memory.buffer, out, size)
  const at = bytes.indexOf(10)
  if (at < 0) throw error('the program has no drawing facts')
  const line = decoder.decode(bytes.subarray(0, at))
  const facts = Object.fromEntries([...line.matchAll(/(\w+)=(\d+)/g)].map(([, k, v]) => [k!, Number(v)]))
  const needs = partsOf(facts)
  const shape = Object.keys(SHAPES).find(name => needs.every(part => SHAPES[name]!.includes(part)))!
  const build = `${acts ? 'acts' : 'reel'}-${shape}${CORE[shape] && facts.core ? '-core' : ''}`
  const album = [...line.matchAll(/@(\d+)=(\d+)\+(\d+)/g)].map(([, index, pos, len]) => ({
    index: Number(index), bytes: source.slice(Number(pos), Number(pos) + Number(len)),
  }))
  const data = bytes.slice(at + 1)
  return { build, mask: sound ? mask : mask & 15, album, data, warnings, loops, speed, bounce, recordings }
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
  override async load(input: Uint8Array): Promise<Acting> {
    const program = this.programs.get(input)
    if (!program) return super.load(input)
    const { data, album, warnings, loops, speed, bounce } = program
    const h = this.lend(data, p => this.x.tn_load(p, data.length))
    if (!h) throw new EngineError('The player refused this Rive program')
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

// Stage owns one pool. Animations use the normal compiled engine after open.
export class Engine {
  readers = new Map<string, Promise<Reader>>()
  active = new Set<Reader>()
  loader: Loader
  constructor(loader: Loader) { this.loader = loader }
  get bytes() { return { length: [...this.active].reduce((n, r) => n + r.bytes.length, 0) } }
  async select(source: Uint8Array, machine?: boolean | string | null, sound?: boolean) {
    const program = await translate(this.loader.module, source, machine, sound)
    const { build } = program
    if (!this.readers.has(build)) this.readers.set(build, this.loader.reader(build).then(module => {
      const reader = new Reader(new WebAssembly.Instance(module).exports as unknown as Exports)
      this.active.add(reader)
      return reader
    }).catch(error => { this.readers.delete(build); throw error }))
    const reader = await this.readers.get(build)!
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
