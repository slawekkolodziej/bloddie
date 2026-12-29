/**
 * For compiled files with a state machine: lets the module of that machine hold the clock. It is `blood/rig`, and acts.ts loads it when such a file
 * starts. Until then, and for every other file, the player is what it is without this. See docs/decisions/0013-compiled-state-machines.md.
 */
import { Cmd } from '../../player/src/protocol.ts'
import { Tick } from '../../player/src/worker/engine.ts'
import type { Engine, Film } from './engine.ts'

/** The clock of a machine, in the place of the one that the film has. */
export interface Clock {
  command(cmd: number, a: number, b: number): void
  /** Moves it to `now`. Answers the bits of a tick, and puts the frame and the loops that are done into `out`. */
  tick(now: number, out: [frame: number, loops: number]): number
}

export interface Acted extends Film {
  /** What the build has made of the machine: its name, and the bytes for `blood/rig` as hex. */
  part?: [name: string, data: string]
  clock?: Clock
  /** Whether that clock moved when it was last asked, and when that was. */
  moves?: boolean
  askedAt?: number
  /** The last frame of the film, and how long one frame is shown. */
  end: number
  each: number
  /** What the page asked of the clock meanwhile, for when the machine stops. */
  asked: Map<number, [number, number]>
  /** The matrix that puts the picture on the canvas, and the size of that. */
  view: number[]
}

export const withActs = <T extends new (...all: any[]) => Engine<any>>(Base: T) =>
  class extends Base {
    protected override open(film: Film, data: Uint8Array<ArrayBuffer>) {
      const { acts, ...info } = film.info as typeof film.info & { acts?: Acted['part'] }
      const { lastFrame, frameRate } = info
      return Object.assign(super.open({ ...film, info }, data), { part: acts, end: lastFrame, each: 1000 / frameRate, asked: new Map(), view: [] })
    }

    /** Gives the clock of `film` to a machine, or takes it back with what the page has asked for since. */
    hand(film: Acted, clock?: Clock) {
      const { asked } = film
      if (clock) {
        // From here on the film only goes where it is told: any frame, and never to an end.
        for (const [cmd, a] of [[Cmd.Pause, 0], [Cmd.Speed, 1], [Cmd.Bounce, 0], [Cmd.FrameRate, 0], [Cmd.Segment, 0], [Cmd.Loop, 0]] as const) super.command(film, cmd, a, 0)
        film.clock = clock
        return asked.clear()
      }
      const playing = film.clock && film.moves
      // Where it is now, with what the page has asked of it since the last frame.
      const at: [number, number] = [0, 0]
      film.clock?.tick(film.askedAt ?? 0, at)
      film.clock = undefined
      for (const [cmd, [a, b]] of asked) super.command(film, cmd, a, b)
      super.command(film, Cmd.Seek, at[0])
      if (playing) super.command(film, Cmd.Play)
    }

    override view(film: Acted, width: number, height: number, ...rest: [number, number, number, number]) {
      super.view(film, width, height, ...rest)
      film.view = [...this.numbers(6), width, height]
    }

    override command(film: Acted, cmd: number, a = 0, b = 0) {
      if (!film.clock) return super.command(film, cmd, a, b)
      if (cmd >= Cmd.Speed && cmd !== Cmd.Leave && cmd < Cmd.SeekPart) film.asked.set(cmd, [a, b])
      // Out of view, the film gives back the memory that it does not need then.
      if (cmd === Cmd.Leave) super.command(film, cmd, a, b)
      film.clock.command(cmd, a, b)
    }

    override tick(film: Acted, now: number): number {
      const { clock, end, each } = film
      if (!clock) return super.tick(film, now)
      const out: [number, number] = [0, 0]
      const bits = clock.tick(now, out)
      film.moves = !!(bits & Tick.Playing)
      film.askedAt = now
      const [frame] = out
      // A film stands still on whole frames at its end, so it plays the way to the last part of a frame.
      const part = frame - (end - 1)
      super.command(film, Cmd.Seek, frame)
      if (part > 0) {
        super.command(film, Cmd.Play)
        super.tick(film, 0)
        super.command(film, Cmd.Leave, 1)
        super.tick(film, part * each)
        super.command(film, Cmd.Pause)
      }
      const draws = super.tick(film, now) & Tick.Draw
      ;[this.frame, this.loops] = out
      return (bits & ~Tick.Draw) | draws
    }
  }
