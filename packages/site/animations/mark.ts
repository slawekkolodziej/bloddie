/** The name. Its o gets bored, jumps, and comes down as what it is. */
import { body, drop, letter, letters, pupil, white } from './bloddie.ts'
import { draw, ease, type Key, type Layer, layer, luck, RED, scene } from './lottie.ts'

const GROUND = 310, LEFT = 31, GAP = 12
const HIT = 214
const word = [...'bloddie']

/** Values that swing to rest after a push. */
const swing = (at: number, rest: number, ...to: [after: number, by: number][]): Key[] => [[at, rest, ease.out], ...to.map(([after, by], i): Key => [at + after, rest + by, i === to.length - 1 ? ease.soft : ease.soft])]

let x = LEFT
const layers: Layer[] = []
word.forEach((name, i) => {
  if (name === 'o') {
    const mid = x + 50, base = GROUND
    // Its feet, so to speak: squash and stretch are about them.
    layers.push(layer('o', {
      pivot: [0, 50],
      at: { x: mid, y: [[152, base, ease.rise], [184, base - 152, ease.fall], [HIT, base]] },
      size: [
        [0, [100, 100], ease.soft], [55, [98, 103], ease.soft], [110, [100, 100], ease.both], [144, [122, 70], ease.out], [154, [82, 126], ease.soft], [180, [103, 98], ease.soft], [HIT - 3, [84, 122], ease.linear],
        [HIT + 3, [172, 26], ease.out], [HIT + 17, [76, 134], ease.soft], [HIT + 31, [115, 84], ease.soft], [HIT + 46, [93, 108], ease.soft], [HIT + 62, [103, 97], ease.soft], [HIT + 80, [100, 100], ease.soft],
        [400, [98, 103], ease.soft], [470, [101, 99], ease.soft], [540, [100, 100]],
      ],
    }, ...body()))
    const blink = (at: number): Key[] => [[at, [100, 100], ease.in], [at + 4, [112, 8], ease.out], [at + 11, [100, 100], 'hold']]
    layers.push(layer('eyes', {
      in: 'o', pivot: [2, 2],
      at: [[108, [2, 2], ease.both], [126, [2, -5], ease.both], [144, [2, 6], ease.out], [156, [4, -13], ease.soft], [184, [2, 2], ease.soft], [HIT - 6, [2, 12], ease.out], [HIT + 6, [2, -4], ease.soft], [HIT + 40, [2, 2]]],
      size: [[0, [100, 100], 'hold'], ...blink(48), [150, [100, 100], ease.out], [160, [112, 114], ease.soft], [HIT - 2, [118, 120], ease.out], [HIT + 3, [90, 12], 'hold'], [HIT + 22, [90, 12], ease.out], [HIT + 34, [100, 100], 'hold'], ...blink(290), ...blink(304), ...blink(452)],
    }, white(-15, 2), white(19, 2)))
    layers.push(layer('pupils', {
      in: 'eyes',
      at: [[0, [0, 0], 'hold'], [62, [0, 0], ease.out], [70, [-4, 1], 'hold'], [96, [-4, 1], ease.out], [104, [4, 1], 'hold'], [116, [4, 1], ease.out], [126, [1, -7], 'hold'], [176, [1, -7], ease.both], [192, [0, 7], 'hold'], [HIT + 34, [0, 7], ease.out], [HIT + 44, [0, 0], 'hold'], [350, [0, 0], ease.out], [358, [5, -2], 'hold'], [410, [5, -2], ease.out], [420, [0, 0]]],
    }, pupil(-15, 3), pupil(19, 3)))
    x += 100 + GAP - 2
    return
  }
  const { wide } = letters[name]!, far = Math.abs(i - 2), side = i < 2 ? -1 : 1
  const at = HIT + 1 + far * 3, high = 34 / far ** 0.6, lean = (side * 7) / far ** 0.5
  const push = 152 + far * 2
  layers.push(layer(`${name}${i}`, {
    pivot: [wide / 2, 0],
    at: [[at, [x + wide / 2, GROUND], ease.rise], [at + 10, [x + wide / 2 + side * 3, GROUND - high], ease.fall], [at + 21, [x + wide / 2 + side * 3, GROUND], ease.rise], [at + 27, [x + wide / 2 + side, GROUND - high * 0.22], ease.fall], [at + 33, [x + wide / 2, GROUND]]],
    turn: [...swing(push - 14, 0, [12, side * -2.4 / far], [24, side * 1.6 / far], [38, 0]), ...swing(at, 0, [9, lean], [21, -lean * 0.45], [34, lean * 0.2], [48, 0])],
    size: [[at + 20, [100, 100], ease.out], [at + 24, [105, 92], ease.soft], [at + 31, [98, 103], ease.soft], [at + 40, [100, 100]]],
  }, ...letter(name)))
  if (name === 'i') {
    layers.push(layer('dot', {
      pivot: [0, 17],
      at: { x: x + 18, y: [[at + 1, GROUND - 111, ease.rise], [at + 22, GROUND - 190, ease.fall], [at + 42, GROUND - 111, ease.rise], [at + 50, GROUND - 124, ease.fall], [at + 58, GROUND - 111]] },
      size: [[at, [100, 100], ease.out], [at + 6, [84, 122], ease.soft], [at + 40, [90, 114], ease.out], [at + 45, [130, 66], ease.soft], [at + 53, [90, 112], ease.soft], [at + 62, [106, 94], ease.soft], [at + 72, [100, 100]]],
    }, draw(drop(17), { fill: RED })))
  }
  x += wide + GAP
})

// What flies when it lands.
const o = LEFT + 100 + GAP + 34 + GAP + 50, any = luck(11)
const splash = [-1.1, -0.78, -0.42, 0.24, 0.62, 0.95, 1.3].map((side, i) => {
  const r = 6 + any() * 6, high = 105 + any() * 100 * (1.4 - Math.abs(side) * 0.6), far = side * (110 + any() * 60), up = 16 + high / 9, late = HIT + 2 + (i % 3)
  return layer(`splash ${i}`, {
    from: late, to: Math.ceil(late + up * 2 + 9),
    at: { x: [[late, o + side * 40, ease.linear], [late + up * 2, o + far]], y: [[late, GROUND - 12, ease.rise], [late + up, GROUND - high, ease.fall], [late + up * 2, GROUND - 3]] },
    size: [[late, [90, 120], ease.soft], [late + up, [100, 100], ease.soft], [late + up * 2 - 2, [80, 125], ease.out], [late + up * 2 + 2, [190, 34], ease.in], [late + up * 2 + 9, [0, 0]]],
  }, draw(drop(r), { fill: RED }))
})
export const mark = scene('bloddie', [700, 340], 540, [...splash, ...layers])
