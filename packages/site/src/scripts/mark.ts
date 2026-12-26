/** The drop in the name: all of it is drawn in one file (animations/mark.ts), and this says which part of that plays when. */
import type { Player } from 'bloddie'
import type { Voice } from './voice.ts'
import { AGAIN, CALM, CROUCH, FLAT, GONE, HELD, HIGH, HIGHEST, HIT, HOLD, IDLE, JUMP, PUSHED } from '../../animations/mark-times.ts'

type Part = readonly [from: number, to: number]
/** Held longer than this many frames, it jumps higher, and then higher than the window. */
const LONG = 62, LONGER = 130

export function name(mark: HTMLElement & { player?: Player }, voice: Voice) {
  let pushed = false, gone = false, busy = false, since = 0, next: (() => void) | undefined, soon = 0
  /** `then` is for its end, and without it the part plays again and again. */
  const play = (part: Part, then?: () => void, at = part[0], speed = 1, direction: 1 | -1 = 1) => {
    const player = mark.player!, begun = performance.now(), takes = ((direction > 0 ? part[1] - at : at - part[0]) / speed / 60) * 1000
    clearTimeout(soon)
    // What has ended may have been the part before, if that was a moment ago.
    next = then && (() => { if (performance.now() - begun > takes / 2 - 30) { next = undefined; then() } })
    player.set({ segment: [...part], loop: !then, speed, direction })
    player.seek(at)
    player.play()
  }
  mark.addEventListener('complete', () => next?.())

  const idle = (at: number) => { play(IDLE, undefined, at) }
  const held = () => (since ? ((performance.now() - since) * 60) / 1000 : 0)
  const jump = () => {
    const long = held()
    since = 0
    busy = false
    voice.jump(+(long >= LONG) + +(long >= LONGER))
    if (long < LONG) return idle(CROUCH)
    play(long < LONGER ? HIGH : HIGHEST, () => idle(FLAT))
  }
  const squash = (at: number = HOLD[0]) => {
    since = performance.now() - ((at - HOLD[0]) * 1000) / 60
    play(HOLD, () => play(AGAIN), at)
    voice.push()
    // Even the shortest tap pushes it all the way down.
    if (!pushed) soon = setTimeout(jump, (PUSHED * 1000) / 60) as unknown as number
  }
  /** Where it is only comes with the next frame. If that is in the air, it hurries down first. */
  const push = (event: Event) => {
    const at = (event as CustomEvent<number>).detail, hurry = 4
    if (at >= HIGH[0] && at < GONE[0]) return play([at, at < HIGHEST[0] ? HIGH[1] : HIGHEST[1]], () => play([HIT, CALM], squash, FLAT, hurry), at, hurry)
    if (at > JUMP && at < CALM) return play([IDLE[0], CALM], squash, at, hurry)
    squash(at > CROUCH - 14 && at <= JUMP ? HOLD[0] + PUSHED : HOLD[0])
  }
  return {
    /** For how many frames it has held it, or 0. */
    held,
    press() {
      pushed = true
      if (gone || busy) return
      busy = true
      mark.addEventListener('frame', push, { once: true })
    },
    release() {
      if (!pushed) return
      pushed = false
      if (gone || !since) return
      const missing = PUSHED - held()
      if (missing > 0) soon = setTimeout(jump, (missing * 1000) / 60) as unknown as number
      else jump()
    },
    /** It was not meant. */
    undo() {
      if (!pushed) return
      const long = Math.min(held(), HELD)
      if (gone || long > LONG) return this.release()
      pushed = busy = false
      voice.stop()
      if (since) { since = 0; play([HOLD[0], HOLD[0] + Math.max(2, Math.round(long))], () => idle(0), HOLD[0] + long, 1.5, -1) }
    },
    /** It is somewhere else, and there is a gap in the name. */
    burst() { gone = true; since = 0; play(GONE, () => {}) },
    /** And here it is again. */
    land() { gone = pushed = busy = false; idle(HIT) },
  }
}
export type Name = ReturnType<typeof name>
