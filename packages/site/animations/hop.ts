/** Bloddie crosses the picture in two hops. It is also to look at backwards. */
import { body, pupil, white } from './bloddie.ts'
import { BONE, circle, draw, ease, type Key, layer, scene } from './lottie.ts'

const [W, H] = [320, 200], GROUND = 168, LOOP = 180
/** Where it stands, and when it lands there and leaves again. */
const stops: [x: number, land: number, leave: number][] = [[-50, 0, 6], [92, 44, 74], [228, 112, 142], [370, 180, 180]]
const x: Key[] = [], y: Key[] = [], size: Key[] = [], look: Key[] = []
stops.forEach(([at, land, leave], i) => {
  x.push([land, at, 'hold'], [leave, at, ease.linear])
  const next = stops[i + 1]
  if (next) {
    const top = (leave + next[1]) / 2
    y.push([land, GROUND, 'hold'], [leave, GROUND, ease.rise], [top, GROUND - 78, ease.fall])
  } else y.push([land, GROUND])
  if (i && next) {
    size.push([land - 3, [50, 71], ease.linear], [land + 3, [78, 44], ease.out], [land + 12, [54, 67], ease.soft], [land + 19, [62, 58], ease.both], [leave - 2, [74, 47], ease.out], [leave + 6, [49, 72], ease.soft], [(leave + next[1]) / 2, [60, 60], ease.soft])
    look.push([land - 4, [6, 4], ease.out], [land + 6, [2, 0], ease.soft], [leave - 6, [5, 3], ease.out], [leave + 6, [7, -6], ease.soft])
  }
})
x.pop()
const dust = (at: number, x: number) => [-1, 1].map((side) => layer(`dust ${at} ${side}`, { from: at, to: at + 24, at: [[at, [x + side * 24, GROUND - 3], ease.out], [at + 24, [x + side * 54, GROUND - 9]]], size: [[at, 40, ease.out], [at + 6, 100, ease.soft], [at + 24, 0]] }, draw(circle(5), { fill: BONE })))

export const hop = scene('hop', [W, H], LOOP, [
  layer('ground', {}, draw(`M12 ${GROUND + 3}H${W - 12}`, { stroke: BONE, width: 3 })),
  ...dust(44, 92), ...dust(112, 228),
  layer('drop', { pivot: [0, 50], at: { x, y }, size }, ...body()),
  layer('eyes', { in: 'drop', at: look, size: [[56, [100, 100], ease.in], [60, [110, 8], ease.out], [67, [100, 100]]] }, white(-15, 2, 12), white(19, 2, 12), pupil(-12, 3), pupil(22, 3)),
])
