/** What packages/tiny/src/sheet.ts gets of an animation that only CSS moves, when something controls it. */
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { runtime } from './compiled.ts'
import { kb, type Prepared } from './prepare.ts'

type Known = NonNullable<Prepared['elements']>

/** Its size, first and last frame, frames in a second, where it rests as a loop and as something that ends, and how the file wants to be played. */
export const factsOf = ({ width, height, first, last, rate, rests, settings: { loops, speed, bounce } }: Known) => [width, height, first, last, rate, ...rests, loops, speed, +bounce].join(' ')

let size: string | undefined
/** For the report. */
export const controlled = () => `a script of ${(size ??= kb(gzipSync(readFileSync(runtime('').css)).length))} for all of them`
