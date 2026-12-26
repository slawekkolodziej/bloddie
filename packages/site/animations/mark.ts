/**
 * The name. Its o gets bored, jumps, and comes down as what it is. Who pushes it down makes it hold it, until it is let go or
 * bursts: mark-times.ts says when what of this is, and src/scripts/mark.ts plays it.
 */
import { body, drop, letter, letters, pupil, white } from './bloddie.ts'
import { PUMP } from './inside-times.ts'
import { draw, ease, INK, type Key, type Layer, layer, luck, RED, scene } from './lottie.ts'
import { CROUCH, END, FLAT, GONE, HIGH, HIGHEST, HIT, HOLD, IDLE, JUMP } from './mark-times.ts'
import { face, FULL, SIZES, strain, sweat } from './strain.ts'

/** Above the letters there is room for a jump up to where a window ends. */
const ROOM = 80, WIDE = 700, TALL = 340 + ROOM, GROUND = 310 + ROOM, LEFT = 31, GAP = 12
const word = [...'bloddie']

/** Values that swing to rest after a push. */
const swing = (at: number, rest: number, ...to: [after: number, by: number][]): Key[] => [[at, rest, ease.out], ...to.map(([after, by], i): Key => [at + after, rest + by, i === to.length - 1 ? ease.soft : ease.soft])]

/** It lets go of everything: up and out of the picture, and down on the frame where the landing goes on. */
const leaps = ([[HIGH, SIZES[3]!, 210], [HIGHEST, FULL, 500]] as const).map(([[at, end], size, high]) => {
  const off = at + 6, land = end - (FLAT - HIT), top = Math.round((off + land) / 2) + 2
  return {
    y: [[at, GROUND, 'hold'], [off, GROUND, ease.rise], [top, GROUND - high, ease.fall], [land, GROUND, 'hold']] as Key[],
    size: [[at, size, ease.out], [at + 5, [160, 50], ease.out], [off + 6, [76, 138], ease.soft], [top, [103, 98], ease.soft], [land - 3, [84, 122], ease.linear], [end - 0.1, [172, 26], 'hold']] as Key[],
    /** Until here it is only glad. */
    glad: [at + 5, land - 16] as const,
  }
})
const hold = strain(HOLD[0])
/** How far away its neighbours have to go from it. */
const pushed = (width: number, far: number) => Math.max(0, width / 2 - 50 - 8 - (far - 1) * 9)

let x = LEFT
const layers: Layer[] = []
word.forEach((name, i) => {
  if (name === 'o') {
    const mid = x + 50, base = GROUND
    // Its feet, so to speak: squash and stretch are about them.
    layers.push(layer('o', {
      pivot: [0, 50],
      at: { x: mid, y: [[JUMP, base, ease.rise], [184, base - 152, ease.fall], [HIT, base, 'hold'], ...leaps.flatMap((it) => it.y)] },
      size: [
        [0, [100, 100], ease.soft], [55, [98, 103], ease.soft], [110, [100, 100], ease.both], [CROUCH, [122, 70], ease.out], [154, [82, 126], ease.soft], [180, [103, 98], ease.soft], [HIT - 3, [84, 122], ease.linear],
        [HIT + 3, [172, 26], ease.out], [HIT + 17, [76, 134], ease.soft], [HIT + 31, [115, 84], ease.soft], [HIT + 46, [93, 108], ease.soft], [HIT + 62, [103, 97], ease.soft], [HIT + 80, [100, 100], ease.soft],
        [400, [98, 103], ease.soft], [470, [101, 99], ease.soft], ...hold.size, ...leaps.flatMap((it) => it.size), [GONE[0], [0, 0], 'hold'],
      ],
      turn: [...hold.turn, [HOLD[1], 0]],
    }, ...body()))
    const blink = (at: number): Key[] => [[at, [100, 100], ease.in], [at + 4, [112, 8], ease.out], [at + 11, [100, 100], 'hold']]
    layers.push(layer('eyes', {
      in: 'o', pivot: [2, 2],
      at: [[108, [2, 2], ease.both], [126, [2, -5], ease.both], [144, [2, 6], ease.out], [156, [4, -13], ease.soft], [184, [2, 2], ease.soft], [HIT - 6, [2, 12], ease.out], [HIT + 6, [2, -4], ease.soft], [HIT + 40, [2, 2], 'hold'], ...hold.eyesAt, [HOLD[1], [2, 8]]],
      size: [[0, [100, 100], 'hold'], ...blink(48), [150, [100, 100], ease.out], [160, [112, 114], ease.soft], [HIT - 2, [118, 120], ease.out], [HIT + 3, [90, 12], 'hold'], [HIT + 22, [90, 12], ease.out], [HIT + 34, [100, 100], 'hold'], ...blink(290), ...blink(304), ...blink(452), ...hold.eyes, ...leaps.flatMap(({ glad: [from, to] }): Key[] => [[from - 5, [110, 110], 'hold'], [from, [0, 0], 'hold'], [to, [100, 20], ease.out], [to + 6, [118, 120], 'hold']])],
    }, white(-15, 2), white(19, 2)))
    layers.push(layer('pupils', {
      in: 'eyes',
      at: [[0, [0, 0], 'hold'], [62, [0, 0], ease.out], [70, [-4, 1], 'hold'], [96, [-4, 1], ease.out], [104, [4, 1], 'hold'], [116, [4, 1], ease.out], [126, [1, -7], 'hold'], [176, [1, -7], ease.both], [192, [0, 7], 'hold'], [HIT + 34, [0, 7], ease.out], [HIT + 44, [0, 0], 'hold'], [350, [0, 0], ease.out], [358, [5, -2], 'hold'], [410, [5, -2], ease.out], [420, [0, 0], 'hold'], ...hold.pupils, [HOLD[1], [0, 5]]],
    }, pupil(-15, 3), pupil(19, 3)))
    layers.push(...face('o', HOLD[0]))
    leaps.forEach(({ glad: [from, to] }, i) => layers.push(layer(`glad ${i}`, { in: 'o', from, to }, draw('M-26 5C-22 -9 -12 -9 -8 5M12 5C16 -9 26 -9 30 5M-9 20C-5 30 9 30 13 20', { stroke: INK, width: 5 }))))
    x += 100 + GAP - 2
    return
  }
  const { wide } = letters[name]!, far = Math.abs(i - 2), side = i < 2 ? -1 : 1
  const at = HIT + 1 + far * 3, high = 34 / far ** 0.6, lean = (side * 7) / far ** 0.5
  const push = JUMP + far * 2, home = x + wide / 2, away = (i: number) => [home + side * pushed(SIZES[i]![0], far), GROUND]
  const off = (side * 5) / far, blown = GONE[0] + 13
  layers.push(layer(`${name}${i}`, {
    pivot: [wide / 2, 0],
    at: [[at, [x + wide / 2, GROUND], ease.rise], [at + 10, [x + wide / 2 + side * 3, GROUND - high], ease.fall], [at + 21, [x + wide / 2 + side * 3, GROUND], ease.rise], [at + 27, [x + wide / 2 + side, GROUND - high * 0.22], ease.fall], [at + 33, [home, GROUND], 'hold'],
      // Somebody needs more and more room, and then none at all.
      ...[2, 3, 4, 5, 6].flatMap((i): Key[] => [[HOLD[0] + PUMP[i]!, away(i - 1), ease.out], [HOLD[0] + PUMP[i]! + 6, away(i), 'hold']]),
      [HIGH[0], away(3), 'hold'], [HIGH[0] + 5, away(3), ease.both], [HIGH[0] + 16, [home, GROUND], 'hold'], [HIGHEST[0], away(6), 'hold'], [HIGHEST[0] + 5, away(6), ease.both], [HIGHEST[0] + 18, [home, GROUND], 'hold'],
      [GONE[0], away(6), 'hold'], [blown, away(6), ease.out], [blown + 10, [home + side * (i === 0 || name === 'e' ? 6 : 16), GROUND], 'hold'], [GONE[1] - 1, [home, GROUND]]],
    turn: [...swing(push - 14, 0, [12, side * -2.4 / far], [24, side * 1.6 / far], [38, 0]), ...swing(at, 0, [9, lean], [21, -lean * 0.45], [34, lean * 0.2], [48, 0]).slice(0, -1), [at + 48, 0, 'hold'],
      [HOLD[0] + 118, 0, ease.soft], [HOLD[0] + 130, off, 'hold'], [HIGH[0], 0, 'hold'], [HIGHEST[0], off, 'hold'], [HIGHEST[0] + 5, off, ease.both], [HIGHEST[0] + 18, 0, 'hold'], [GONE[0], off, 'hold'], [blown, off, ease.out], [blown + 10, side * 10, 'hold'], [GONE[1] - 1, 0]],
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
const drops = [-1.1, -0.78, -0.42, 0.24, 0.62, 0.95, 1.3].map((side, i) => {
  const r = 6 + any() * 6, high = 105 + any() * 100 * (1.4 - Math.abs(side) * 0.6), far = side * (110 + any() * 60), up = 16 + high / 9, late = HIT + 2 + (i % 3)
  return layer(`splash ${i}`, {
    from: late, to: Math.ceil(late + up * 2 + 9),
    at: { x: [[late, o + side * 40, ease.linear], [late + up * 2, o + far]], y: [[late, GROUND - 12, ease.rise], [late + up, GROUND - high, ease.fall], [late + up * 2, GROUND - 3]] },
    size: [[late, [90, 120], ease.soft], [late + up, [100, 100], ease.soft], [late + up * 2 - 2, [80, 125], ease.out], [late + up * 2 + 2, [190, 34], ease.in], [late + up * 2 + 9, [0, 0]]],
  }, draw(drop(r), { fill: RED }))
})
export const mark = scene('bloddie', [WIDE, TALL], END, [...drops, ...layers, ...sweat(HOLD[0], [o, GROUND - 50], {})])
/** Only what it does by itself, for who wants to look at it with the full engine. */
export const logo = { ...mark, op: IDLE[1] }
