/** What becomes of an animation: elements that CSS moves, or the player with a picture. Knows no bundler and no page. */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { ends, needsEngine, segmentOf, type Attributes } from '../../vite/src/elements.ts'
import { kb, prepare, type Limits, type Prepared } from '../../vite/src/prepare.ts'
import { momentOf } from './attributes.ts'

export interface BloddieOptions {
  /** `false` leaves out the pictures of first frames. */
  still?: boolean | Partial<Limits>
  /** When an animation becomes elements that only CSS moves, if it can: `false` is never, except with `render="css"`. */
  css?: boolean | Partial<CssLimits>
}

export interface CssLimits {
  /** Bytes of gzip that one animation may add to a page, and that all of them may. */
  most: number
  page: number
  /** How many elements it may take. */
  elements: number
  /** How much they may cover together, in times of the picture. */
  area: number
}

const STILL: Limits = { inline: 4096, most: 40_000 }
/**
 * The engine takes about 70 KB before the first animation moves, but none of them in the way of the page. So CSS has to
 * stay far below that. Each element costs a layer, in memory and with every frame, where the engine has one canvas.
 */
const CSS: CssLimits = { most: 10_240, page: 30_720, elements: 25, area: 8 }

export interface Host {
  /** The folder of the project. */
  root: string
  /**
   * Whether the scripts of a page can be known. In a development server that serves one module at a time they cannot,
   * so there only what asks for CSS gets it.
   */
  whole: boolean
  warn(text: string): void
}

export type Choices = ReturnType<typeof choices>

export function choices(options: BloddieOptions, host: () => Host) {
  const limits = { ...STILL, ...(typeof options.still === 'object' && options.still) }
  const css = { ...CSS, ...(typeof options.css === 'object' && options.css) }
  /** What came of a file, and of which content. */
  const done = new Map<string, { source: Buffer; it: Promise<Prepared> }>()
  const reports = new Map<string, string>()
  const warned = new Set<string>()

  const forced = ({ render }: Attributes) => render === 'css'
  const decides = (attributes: Attributes) => host().whole || forced(attributes)

  function get(file: string, attributes: Attributes) {
    const moment = options.still === false ? undefined : momentOf(attributes)
    const segment = decides(attributes) && !refusal(attributes) ? segmentOf(attributes) : undefined
    const key = file + JSON.stringify([moment, segment])
    const source = readFileSync(file)
    let known = done.get(key)
    if (!known?.source.equals(source)) done.set(key, (known = { source, it: prepare(file, source, moment, limits, segment) }))
    return known!.it
  }

  /** Why it is for the engine, without a look at the file. */
  function refusal(attributes: Attributes) {
    if (attributes.render === 'engine') return 'as asked'
    if (options.css === false && !forced(attributes)) return 'the option is off'
    return needsEngine(attributes)
  }

  /** The same with the file, and `left` bytes for the page. Whoever asks for CSS decides what is too much. */
  function objection(attributes: Attributes, { elements: it, elementsProblem }: Prepared, left = css.page) {
    const no = refusal(attributes) ?? (it ? undefined : elementsProblem)
    if (no || !it || forced(attributes)) return no
    if (!('priority' in attributes) && ends(attributes, it.settings)) return 'it ends, and not all browsers would wait for it to be seen'
    if (it.size > css.most) return `it would add ${kb(it.size)} to the page`
    if (it.size > left) return `the page has ${kb(css.page - left)} of CSS animations already`
    if (it.count > css.elements) return `it takes ${it.count} elements`
    if (it.area > css.area) return `its layers cover ${it.area.toFixed(0)} times the picture`
  }

  /** Keeps what became of it for the report. `where` tells the same file in several places apart. */
  function tell(file: string, it: Prepared, no: string | undefined, where = '') {
    const name = relative(host().root, file)
    if (!host().whole) {
      const text = `${name} needs the player and is not CSS: ${no}`
      if (no !== undefined && !warned.has(text)) host().warn(text)
      warned.add(text)
      return
    }
    const made = it.elements && `CSS, ${kb(it.before)} -> ${kb(it.elements.size)} in the page, ${it.elements.count} elements, no player`
    reports.set(where + file + no, `${name}: ${no === undefined ? made : `engine, ${it.report}; not CSS: ${no}`}`)
  }

  /** The lines that are new since the last time. */
  let told = new Set<string>()
  function report() {
    const all = new Set(reports.values())
    const fresh = [...all].filter((line) => !told.has(line))
    told = all
    reports.clear()
    return fresh
  }

  return { limits, page: css.page, forced, decides, get, refusal, objection, tell, report }
}
