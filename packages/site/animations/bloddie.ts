/** The drop that this site is about, and the letters of its name. */
import { BONE, circle, DARK, draw, hatch, INK, type Drawing, type Point, RED } from './lottie.ts'

/** A drop around the middle of its round part, whose radius is 50. */
export const DROP = 'M7 -101C13 -76 50 -43 50 0C50 27.6 27.6 50 0 50C-27.6 50 -50 27.6 -50 0C-50 -38 -9 -62 7 -101Z'
/** The same in any size, the other way around for holes. */
export const drop = (r: number, x = 0, y = 0, hole = false) => {
  const k = r / 50, p = (a: number, b: number) => `${x + a * k} ${y + b * k}`
  return hole
    ? `M${p(0, -88)}C${p(-10, -62)} ${p(-50, -36)} ${p(-50, 0)}C${p(-50, 27.6)} ${p(-27.6, 50)} ${p(0, 50)}C${p(27.6, 50)} ${p(50, 27.6)} ${p(50, 0)}C${p(50, -36)} ${p(10, -62)} ${p(0, -88)}Z`
    : `M${p(7, -101)}C${p(13, -76)} ${p(50, -43)} ${p(50, 0)}C${p(50, 27.6)} ${p(27.6, 50)} ${p(0, 50)}C${p(-27.6, 50)} ${p(-50, 27.6)} ${p(-50, 0)}C${p(-50, -38)} ${p(-9, -62)} ${p(7, -101)}Z`
}

/** Its body, with the shade of an engraving. */
export const body = (d = DROP, options: Parameters<typeof hatch>[1] = {}): Drawing[] => [
  draw(d, { fill: RED }),
  draw(hatch(d, { light: [-17, -13], ...options }), { stroke: DARK, width: 3 }),
]
export const white = (x: number, y: number, r = 11) => draw(circle(r, x, y, r * 1.25), { fill: BONE })
export const pupil = (x: number, y: number, r = 5.5) => draw(circle(r, x, y, r * 1.15), { fill: INK })
export const shine = (d = 'M-37 -4C-36 -16 -30 -25 -23 -34') => draw(d, { stroke: BONE, width: 4 })

/** Its foot is round on the sides where no bowl begins, and goes on to the lowest point of the bowl where one does. */
const stem = (x: number, top: number, left = true, right = true) =>
  `M${x} ${top + 12}C${x} ${top + 5} ${x + 4} ${top + 1} ${x + 10} ${top}L${x + 34} ${top - 6}V${right ? `-9C${x + 34} -3 ${x + 31} 0 ${x + 25} 0` : `-14H50V0`}H${left ? `${x + 9}C${x + 3} 0 ${x} -3 ${x} -9` : `50V-14H${x}`}Z`
const bowl = circle(50, 50, -50) + drop(15, 50, -43, true)
/** All stand on 0 and begin at 0. */
export const letters: Record<string, { d: string; wide: number }> = {
  b: { d: stem(0, -154, true, false) + bowl, wide: 100 },
  l: { d: stem(0, -154), wide: 34 },
  d: { d: stem(66, -154, false) + bowl, wide: 100 },
  i: { d: stem(0, -94), wide: 34 },
  e: { d: 'M99.5 -42C100 -76 78 -100 50 -100C22 -100 0 -78 0 -50C0 -22 22 0 51 0C71 0 86 -8 94 -21C96 -25 95 -28 91 -30L72 -37C68 -38 66 -37 63 -34C60 -31 56 -29 51 -29C42 -29 36 -34 33 -42ZM33 -60C36 -70 42 -75 50 -75C58 -75 65 -70 67 -60Z', wide: 100 },
}
/** The shade lies along the right of what is round, and at the foot of what is not. */
export const letter = (name: string): Drawing[] => {
  const { d, wide } = letters[name]!
  const lines = wide > 40
    ? hatch(circle(50, 50, -50), { light: [-13, -10], only: ([x, y]) => (name === 'd' ? x < 62 || y > -44 : name === 'e' ? y > -20 || y < -48 : true) && y > -84 })
    : hatch(d, { light: [-13, -30], only: ([, y]) => y > -44 })
  return [draw(d, { fill: RED }), draw(lines, { stroke: DARK, width: 3 })]
}
