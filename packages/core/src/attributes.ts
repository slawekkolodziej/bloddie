/** `<bloddie-player>` in the text of a page. */
import type { Moment } from '../../vite/src/convert.ts'
import type { Attributes } from '../../vite/src/elements.ts'

export const TAG = /<bloddie-player((?:\s+[^\s=>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*>/g
export const SRC = /\ssrc\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/
/** One that needs the player. */
const PLAYER = /<bloddie-player(?![^>]*\sdata-css[\s>])/
const ATTRIBUTE = /([^\s=>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
/** An animation that is imported to be shown. */
export const QUERY = /\.(json|lottie)\?(.*&)?bloddie(&|$)/

export const needsPlayer = (html: string) => PLAYER.test(html)

/** Whether a `src` may be a file of the project. */
export const isLocal = (src: string | undefined): src is string => !!src && /\.(json|lottie)$/.test(src) && !/^\w+:|^\/\//.test(src)

export function attributesOf(text: string) {
  const all: Attributes = {}
  for (const [, name, a, b, c] of text.matchAll(ATTRIBUTE)) all[name!] = (a ?? b ?? c ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  return all
}

/** Which frame shows first, by the options of the player. */
export function momentOf({ still, segment, loop, direction }: Attributes): Moment | undefined {
  if (still === 'none' || still === 'false') return
  const parts = segment?.split(/[\s,]+/).map(Number)
  const range = parts?.length === 2 && parts.every(Number.isFinite) ? ([parts[0]!, parts[1]!] as const) : undefined
  // Which frames a marker stands for is only known in the file.
  if (segment && !range && !still) return
  return {
    frame: still && Number.isFinite(+still) ? +still : 'first',
    loop: loop !== undefined && loop !== 'false',
    ...(range && { segment: range }),
    backwards: direction === '-1' || direction === 'reverse',
  }
}
