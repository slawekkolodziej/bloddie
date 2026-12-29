/** `<bloddie-player>` in the text of a page. */
import type { Moment } from './convert.ts'
import { isActed, type Attributes } from './elements.ts'

export const TAG = /<bloddie-player((?:\s+[^\s=>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*>/g
export const SRC = /\ssrc\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/
const ATTRIBUTE = /([^\s=>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
/** An animation that is imported to be shown. */
export const QUERY = /\.(json|lottie|riv)\?(.*&)?bloddie(&|$)/

/** Whether a `src` may be a file of the project. */
export const isLocal = (src: string | undefined): src is string => !!src && /\.(json|lottie|riv)$/.test(src) && !/^\w+:|^\/\//.test(src)

/** Whether a file is played by packages/rive, unless it can be CSS or a compiled file as others. */
export const isRivFile = (path: string) => /\.riv$/.test(path)

/** The same by what is in it: the first letters of each. */
export const isRiv = (source: Uint8Array) => source[0] === 0x52 && source[1] === 0x49 && source[2] === 0x56 && source[3] === 0x45

export function attributesOf(text: string) {
  const all: Attributes = {}
  for (const [, name, a, b, c] of text.matchAll(ATTRIBUTE)) all[name!] = (a ?? b ?? c ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  return all
}

/** Which frame shows first, by the options of the player. */
export function momentOf(attributes: Attributes): Moment | undefined {
  const { still, segment, loop, direction } = attributes
  if (still === 'none' || still === 'false') return
  const parts = segment?.split(/[\s,]+/).map(Number)
  const range = parts?.length === 2 && parts.every(Number.isFinite) ? ([parts[0]!, parts[1]!] as const) : undefined
  // Which frames a marker or a state stands for is only known in the file.
  if (!still && ((segment && !range) || isActed(attributes))) return
  return {
    frame: still && Number.isFinite(+still) ? +still : 'first',
    loop: loop !== undefined && loop !== 'false',
    ...(range && { segment: range }),
    backwards: direction === '-1' || direction === 'reverse',
  }
}

/** Which state machine a compiled .lottie file gets for these attributes: `''` is the one that it starts with. `starts`: whether the file starts with one. */
export const actsOf = ({ 'state-machine': name }: Record<string, string | undefined>, starts: boolean): { machine?: string } =>
  name === undefined ? (starts ? { machine: '' } : {}) : name === 'false' ? {} : { machine: name === 'true' ? '' : name }

/** Which state machine of a .riv file attributes ask for: one with a name, or none. */
export const machineOf = ({ 'state-machine': name }: Record<string, string | undefined>): { machine?: string | false } =>
  name === 'false' ? { machine: false } : name && name !== 'true' ? { machine: name } : {}
