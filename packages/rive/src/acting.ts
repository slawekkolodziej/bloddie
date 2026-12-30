/** The engine for compiled .riv files with a state machine: that of the others, which can also be asked for its machine. */
import { check } from '../../player/src/worker/engine.ts'
// build.ts puts raster-images.ts in its place for files with images.
import { Engine as Compiled, type Exports as Common, type Film } from '../../tiny/src/engine.ts'

export * from '../../tiny/src/engine.ts'

export interface Exports extends Common {
  tn_machine(h: bigint, op: number, a: number, b: number, out: number, n: number): number
}

/** What everything in a machine is called, as blood/rive writes it. */
export interface Names {
  name: string
  /** The values of data binding come after the inputs. 0: it is in another artboard than the first. */
  inputs: (string | 0)[]
  states: string[]
  events: { eventName: string; url?: string; target?: string; properties?: object }[]
}

export interface Acting extends Film {
  triggers?: number[]
  calm?: boolean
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
  Paint,
  ReadIntro,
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
    if (COMPILED_SOUND && bits & 1024) {
      for (let n = ROOM / 4; n === ROOM / 4; ) {
        const [said, count] = this.ask(film, Do.ReadIntro)
        n = count
        for (let i = 0; i < n * 4; i += 4) {
          if (said[i] === 5 && (film.triggers ??= []).length < 256) film.triggers.push(~said[i + 1]!)
        }
      }
    }
    return bits & ~SAID
  }

  protected override async read(stream: ReadableStream): Promise<any> {
    const { more, ...film } = await super.read(stream)
    const { machine, ...rest } = more as typeof more & { machine?: Names }
    return { ...film, names: machine, more: { ...rest, settings: { ...rest.settings, stateMachine: !!machine } } }
  }
}
