/**
 * Something that follows the pointer with weight. A machine gets the pointer only at the moment it moves, and can do no arithmetic over time, so this
 * is made of what it does have: four places take turns to remember where the pointer was, and what follows is always a mix of
 * two or three of them. The shares are those of a quadratic spline, so it goes on without a jerk however the pointer moves,
 * and ends exactly where that was last.
 */
import { ease } from './lottie.ts'
import type { Link, Riv, State, Thing, Track } from './riv.ts'

const N = 4
/** `room` is what hears the pointer, `beat` how many frames each step takes: it arrives after two to three of them. */
export function follow(riv: Riv, name: string, beat: number, up: Thing, room: (name: string) => Thing, start: [x: number, y: number]) {
  const seen = `${name} news`, on = (k: number) => (k + N) % N
  const places = Array.from({ length: N }, () => riv.add('Node', up, { x: start[0], y: start[1] }))
  const ears = places.map((_, k) => room(`${name} ${k}`))
  // Each one inside of the last adds its share, so the innermost is where all of them together are.
  let inner = up
  const shares = places.map((place, k) => {
    inner = riv.add('Node', inner)
    return riv.add('Moved', inner, { target: place, from: 1, to: 1, strength: k ? 0 : 1 })
  })
  riv.input(seen, false)
  const share = (k: number, ...keys: [number, number, typeof ease.fall | typeof ease.rise][]): Track => [shares[on(k)]!, 'strength', keys.map(([t, x, by]) => [t * beat, x, by])]
  // The next one listens, while nothing depends on where that is.
  const listens = (k: number): Track[] => [[ears[on(k + 1)]!, 'x', start[0]], [ears[on(k)]!, 'x', 1e5]]
  const { fall, rise } = ease, states: State[] = []
  const news: Link['when'] = [[seen]], heard = [{ set: seen, to: false }]
  for (let k = 0; k < N; k++) {
    riv.animation(`${name} off ${k}`, beat, [share(k - 1, [0, 1, fall], [1, 0.5, fall]), share(k, [0, 0, fall], [1, 0.5, fall]), ...listens(k)])
    riv.animation(`${name} on ${k}`, beat, [share(k - 2, [0, 0.5, rise], [1, 0, rise]), share(k - 1, [0, 0.5, rise], [0.5, 0.75, fall], [1, 0.5, fall]), share(k, [0, 0, fall], [1, 0.5, fall]), ...listens(k)])
    riv.animation(`${name} there ${k}`, beat, [share(k - 1, [0, 0.5, rise], [1, 0, rise]), share(k, [0, 0.5, rise], [1, 1, rise])])
  }
  for (let k = 0; k < N; k++) {
    const next = on(k + 1), moving: Link[] = [{ to: `on ${next}`, after: 'end', when: news }, { to: `there ${k}`, after: 'end' }]
    states.push({ name: `there ${k}`, animation: `${name} there ${k}`, links: [{ to: `off ${next}`, after: 'end', when: news }] })
    states.push({ name: `off ${k}`, animation: `${name} off ${k}`, acts: heard, links: moving }, { name: `on ${k}`, animation: `${name} on ${k}`, acts: heard, links: moving })
  }
  riv.layer(name, states)
  places.forEach((place, k) => riv.listen(ears[k]!, ['enter', 'move', 'down'], { align: place }, { set: seen, to: true }))
  return inner
}
