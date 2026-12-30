/**
 * The state machine of a compiled file. A worker loads this when the first such file starts, and with it the rules as wasm (`blood/rig`). This is
 * the player's own machine.ts, which does with those rules what it does with the engine's. So both behave the same.
 */
import type { Animation } from '../../player/src/worker/animation.ts'
import { run as act, type Rules } from '../../player/src/worker/machine.ts'
import type { Acted, Clock, withActs } from './acting.ts'

/** Those of blood/rig/abi.blood. */
interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  blood_free(ptr: number, len: number): void
  rg_open(ptr: number, len: number): bigint
  rg_close(h: bigint): void
  rg_cues(h: bigint): number
  rg_call(h: bigint, op: number, a: number, b: number, name: number, n: number, value: number, v: number, out: number, room: number): number
  rg_command(h: bigint, cmd: number, a: number, b: number): number
  rg_tick(h: bigint, now: number, out: number, n: number): number
}

/** Operations of `rg_call` that are not passed on as they are. */
const FREE = 1
const OBEY = 10
const READ = 11
const THEME = 15
const POINTER = 16
/** Answers as the engine gives them. */
const TOO_BIG = -4
const BAD_ARGUMENT = -5

const none = new Uint8Array()

/** `rig` is the wasm of `blood/rig`. */
export async function run(animation: Animation, rig: Promise<WebAssembly.Instance>, dispatch?: typeof act) {
  const x = (await rig).exports as unknown as Exports
  const engine = animation.engine as unknown as InstanceType<ReturnType<typeof withActs>>
  const film = animation.handle as unknown as Acted
  const scratch = x.blood_alloc(8, 16) >>> 0
  let h = 0n

  const lend = <T>(data: Uint8Array, use: (ptr: number) => T) => {
    const size = data.length || 1
    const ptr = x.blood_alloc(size, 16) >>> 0
    if (!ptr) throw new WebAssembly.RuntimeError('out of memory')
    new Uint8Array(x.memory.buffer).set(data, ptr)
    const answer = use(ptr)
    x.blood_free(ptr, size)
    return answer
  }
  const call = (op: number, a = 0, b = 0, name = '', value: Uint8Array = none, out = 0, room = 0) => {
    const text = new TextEncoder().encode(name)
    return lend(text, (n) => lend(value, (v) => x.rg_call(h, op, a, b, n, text.length, v, value.length, out, room)))
  }
  const read = (op: number) => {
    const length = call(op)
    if (!length) return ''
    return lend(new Uint8Array(length), (ptr) => {
      call(op, 0, 0, '', none, ptr, length)
      return new TextDecoder().decode(new Uint8Array(x.memory.buffer, ptr, length))
    })
  }
  const clock: Clock = {
    command: (cmd, a, b) => void x.rg_command(h, cmd, a, b),
    tick(now, out) {
      const bits = x.rg_tick(h, now, scratch, 2)
      out.splice(0, 2, ...new Float32Array(x.memory.buffer, scratch, 2))
      return bits
    },
  }

  const rules: Rules = {
    open(_, name) {
      const [own, data] = film.part ?? []
      if (!data || (name && name !== own)) return BAD_ARGUMENT
      const bytes = Uint8Array.from(data.match(/../g) ?? [], (pair) => parseInt(pair, 16))
      h = lend(bytes, (ptr) => x.rg_open(ptr, bytes.length))
      if (!h) return TOO_BIG
      engine.hand(film, clock)
      // The new clock hears how fast the page wants its frames.
      animation.apply({})
      return x.rg_cues(h)
    },
    call(_, op, a, b, name, value) {
      if (op === FREE) {
        if (h) engine.hand(film)
        x.rg_close(h)
        x.blood_free(scratch, 8)
        return (h = 0n), 0
      }
      if (op >= POINTER) {
        // From a part of the canvas to a point of the picture.
        const [m0 = 1, m1 = 0, m2 = 0, m3 = 1, tx = 0, ty = 0, width = 0, height = 0] = film.view
        const [px, py, det] = [a * width - tx, b * height - ty, m0 * m3 - m1 * m2 || 1]
        ;[a, b] = [(m3 * px - m2 * py) / det, (m0 * py - m1 * px) / det]
      }
      const answer = call(op, a, b, name, value)
      if (op === OBEY && film.info.themes?.length) {
        const theme = read(THEME)
        if (theme && film.info.themes.includes(theme)) engine.theme(film, theme)
      }
      return answer
    },
    said: () => read(READ),
  }
  return (MAIN ? dispatch! : act)(animation, rules)
}
