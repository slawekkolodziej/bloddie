/** The factory in build.ts supplies `stream` for compiled files, which can play while they arrive, and `level` for players that are made of a base and a patch. */
import { compile as whole, content as all } from '../../player/src/download.ts'
import { content as parts } from './download.ts'

export { get, insist } from '../../player/src/download.ts'
declare const stream: boolean
declare const level: ((url: string, priority?: RequestPriority) => Promise<Response>) | undefined
export const content = stream ? parts : all
export const compile = (url: string, early?: Promise<Response>, priority?: RequestPriority) => whole(url, early ?? level?.(url, priority), priority)
