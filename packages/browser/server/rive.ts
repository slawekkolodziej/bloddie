/**
 * What is in a .riv file: a header, and one object after the other. Everything about them is a number, so this knows the numbers that it
 * needs, and takes how each property is stored from blood/rive.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PLAYER, ROOT } from './paths.ts'

/** Two bits for each property: a whole number, bytes, a float or a color. */
const KINDS = [.../\bKINDS\b[^=]*= \[([^\]]*)\]/.exec(readFileSync(join(ROOT, 'blood/rive/tables.blood'), 'utf8'))![1]!.matchAll(/0x\w+/g)].map(Number)

const ARTBOARD = 1
const ANIMATION = 31
const MACHINE = 53
/** Tags as those of Lottie files, where both formats have the same thing. */
const TAGS: Record<number, string> = {
  [MACHINE]: 'state-machine', 56: 'state-machine:inputs', 58: 'state-machine:inputs', 59: 'state-machine:inputs', 114: 'state-machine:listeners', 654: 'state-machine:listeners',
  22: 'gradient:linear', 17: 'gradient:radial', 24: 'strokes', 42: 'clipping', 47: 'trim', 506: 'dashes', 533: 'feather', 40: 'bones', 41: 'bones', 43: 'bones:skin',
  81: 'constraints:ik', 82: 'constraints:distance', 83: 'constraints:transform', 87: 'constraints:translation', 88: 'constraints:scale', 89: 'constraints:rotation', 165: 'constraints:follow-path', 521: 'constraints:scroll', 520: 'constraints:drag',
  92: 'artboards-inside', 451: 'artboards-inside', 559: 'lists', 134: 'text', 159: 'text:modifiers', 100: 'images', 109: 'images:mesh', 493: 'images:nine-slices', 409: 'layouts', 435: 'data-binding', 529: 'scripts',
  148: 'joysticks', 147: 'solo', 49: 'draw-order', 128: 'events', 407: 'sound', 174: 'elastic-easing',
}

interface Clip { name: string; rate: number; speed: number; first: number; last: number }

export interface Rive {
  version: string
  width: number
  height: number
  /** How many things are in the file. */
  objects: number
  tags: string[]
  /** Of the first artboard: the machine that it starts with, and its first animation. */
  machine?: string
  clip?: Clip
}

export function read(bytes: Buffer): Rive {
  if (bytes.toString('latin1', 0, 4) !== 'RIVE') throw new Error('it is not a .riv file')
  let at = 4
  const number = () => {
    let sum = 0
    for (let unit = 1; ; unit *= 128) {
      const byte = bytes[at++]
      if (byte === undefined) throw new Error('it ends too early')
      sum += (byte & 127) * unit
      if (byte < 128) return sum
    }
  }
  const version = `${number()}.${number()}`
  number()
  // How newer properties are stored, for readers that do not know them.
  const newer = new Map<number, number>()
  const keys: number[] = []
  for (let key; (key = number()); ) keys.push(key)
  for (let i = 0; i < keys.length; i++) newer.set(keys[i]!, (bytes[at + (i >> 2) * 4]! >> ((i & 3) * 2)) & 3)
  at += Math.ceil(keys.length / 4) * 4

  const tags = new Set<string>()
  const machines: string[] = []
  let [boards, objects, width, height, start] = [0, 0, 0, 0, 0]
  let clip: Clip | undefined
  while (at < bytes.length) {
    const type = number()
    const has: Record<number, number | string> = {}
    for (let key; (key = number()); ) {
      const kind = newer.get(key) ?? ((KINDS[key >> 4] ?? 0) >>> ((key & 15) * 2)) & 3
      if (kind === 0) has[key] = number()
      else if (kind === 1) {
        const length = number()
        has[key] = bytes.toString('utf8', at, at + Math.min(length, 100))
        at += length
      } else {
        if (kind === 2 && at + 4 <= bytes.length) has[key] = bytes.readFloatLE(at)
        at += 4
      }
      if (at > bytes.length) throw new Error('it ends too early')
    }
    objects++
    const tag = TAGS[type]
    if (tag) tags.add(tag).add(tag.split(':')[0]!)
    if (type === ARTBOARD && ++boards === 1) [width, height, start] = [Number(has[7] ?? 0), Number(has[8] ?? 0), Number(has[236] ?? 0)]
    if (boards !== 1) continue
    if (type === MACHINE) machines.push(String(has[55] ?? ''))
    if (type === ANIMATION && !clip) {
      const [length, part] = [Number(has[57] ?? 60), has[62] === 1]
      clip = { name: String(has[55] ?? ''), rate: Number(has[56] ?? 60), speed: Number(has[58] ?? 1), first: part ? Number(has[60]) : 0, last: part ? Number(has[61]) : length }
    }
  }
  if (boards > 1) tags.add('several-artboards')
  const machine = machines[start] ?? machines[0]
  return { version, width, height, objects, tags: [...tags].sort(), ...(machine !== undefined && { machine }), ...(clip && { clip }) }
}

interface Compiler {
  memory: WebAssembly.Memory
  blood_alloc(length: number, align: number): number
  rc_open(data: number, length: number, board: number, boardLength: number): bigint
  rc_problem(h: bigint): number
  rc_choose(h: bigint, how: number, name: number, length: number): number
  rc_out(h: bigint, out: number, length: number): number
}
let compiler: WebAssembly.Module | undefined
const PROBLEMS: Record<string, string> = { '-4': 'it is too large', '-7': 'it uses a newer version of the format' }

/** Why Bloddie does not play a file, in the words of its compiler, or nothing if it does. */
export function refusal(bytes: Buffer): string | undefined {
  compiler ??= new WebAssembly.Module(readFileSync(join(PLAYER, 'plugins/rive-compile.wasm')))
  const memory = new WebAssembly.Memory({ initial: 32, maximum: 32768 })
  const x = new WebAssembly.Instance(compiler, { env: { memory } }).exports as unknown as Compiler
  const data = x.blood_alloc(bytes.length, 16) >>> 0
  new Uint8Array(memory.buffer).set(bytes, data)
  const h = x.rc_open(data, bytes.length, 0, 0)
  const problem = x.rc_problem(h)
  if (problem) return PROBLEMS[problem] ?? 'it is damaged'
  if (x.rc_choose(h, 0, 0, 0) >= 0) return
  const length = x.rc_out(h, 0, 0)
  const at = x.blood_alloc(length, 16) >>> 0
  x.rc_out(h, at, length)
  return Buffer.from(memory.buffer, at, length).toString()
}
