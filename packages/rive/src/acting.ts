/** The engine for compiled .riv files with a state machine: that of the others, which can also be asked for its machine. */
import { check } from '../../player/src/worker/engine.ts'
import { Engine as Compiled, type Exports as Common, type Film } from '../../tiny/src/engine.ts'
import { headOf, moreOf } from '../../tiny/src/head.ts'

export * from '../../tiny/src/engine.ts'

export interface Exports extends Common {
  tn_machine(h: bigint, op: number, a: number, b: number, out: number, n: number): number
}

/** What everything in a machine is called, as blood/rive writes it. */
export interface Names {
  name: string
  inputs: string[]
  states: string[]
  events: { eventName: string; url?: string; target?: string; properties?: object }[]
}

export interface Acting extends Film {
  names?: Names
  /** Takes what the machine says, four numbers at a time. */
  hear?: (said: Uint32Array) => void
}

/** Operations of `tn_machine`, see blood/reel/abi.blood. */
export const enum Do {
  Start = 1,
  Stop,
  Set,
  Read,
  Names,
  Kind,
  Pointer = 256,
}

const SAID = 256
/** Numbers that are read at once. */
const ROOM = 256

export class Engine extends Compiled<Acting> {
  #room = 0

  act({ h }: Acting, op: number, a = 0, b = 0, out = 0, n = 0) {
    return check((this.x as Exports).tn_machine(h, op, a, b, out, n))
  }

  /** The words that an operation writes, and its answer. */
  protected ask(film: Acting, op: number, words = ROOM): [Uint32Array, number] {
    const size = words * 4
    const ptr = words === ROOM ? (this.#room ||= this.alloc(size)) : this.alloc(size)
    const answer = this.act(film, op, 0, 0, ptr, words)
    const got = new Uint32Array(this.bytes.buffer, ptr, words).slice()
    if (words !== ROOM) this.free(ptr, size)
    return [got, answer]
  }

  override tick(film: Acting, now: number): number {
    const bits = super.tick(film, now)
    if (bits & SAID) {
      for (let n = ROOM / 4; n === ROOM / 4; ) {
        const [said, count] = this.ask(film, Do.Read)
        film.hear?.(said.subarray(0, (n = count) * 4))
      }
    }
    return bits & ~SAID
  }

  protected override async read(stream: ReadableStream): Promise<any> {
    const data = new Uint8Array(await new Response(stream).arrayBuffer())
    let at = headOf(data).streams[4]!
    // A table comes before what is for here, which begins with a brace.
    if (data[at] === 0) at += 5 + new DataView(data.buffer).getUint32(at + 1, true)
    const { machine, ...more } = moreOf(data.subarray(at))
    return { data, names: machine, more: { ...more, settings: { ...more.settings, stateMachine: !!machine } } }
  }
}
