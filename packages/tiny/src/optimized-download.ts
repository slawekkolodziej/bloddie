/** The factory in build.ts supplies `stream` for compiled files, which can play while they arrive. */
import { content as whole } from '../../player/src/download.ts'
import { content as parts } from './download.ts'

export { compile, get, insist } from '../../player/src/download.ts'
declare const stream: boolean
export const content = stream ? parts : whole
