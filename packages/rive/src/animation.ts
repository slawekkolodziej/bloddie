/** Stands in for the player's animation.ts: a state machine cannot say what comes next, as somebody may touch it before that. */
import { Animation as Any } from '../../player/src/worker/animation.ts'
import { learn } from '../../player/src/worker/budget.ts'

export type { Surface } from '../../player/src/worker/animation.ts'

export class Animation extends Any {
  intro = 0
  override tick(now: number) {
    const bits = super.tick(now)
    this.intro = bits & 512
    if (COMPILED_SOUND && this.intro && !this.options.sound) (this.handle as unknown as import('./acting.ts').Acting).triggers = undefined
    return bits
  }

  override prepare(time: number) {
    if (!this.machine && !this.intro) return super.prepare(time)
    // The stage takes the cost only of those that draw ahead.
    if (!this.changed && !this.resized) this.cost = learn(this.cost, this.took, 1000 / 60)
  }
}
