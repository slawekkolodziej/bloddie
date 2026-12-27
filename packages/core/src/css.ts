/** Whether an animation may become elements that only CSS moves, by what the page says and by what it costs. For builds and servers. */
import { ACTS, ends, isActed, needsEngine, wantsSound, type Attributes } from './elements.ts'
import { kb, type Prepared } from './prepare.ts'

export interface CssLimits {
  /** Bytes of gzip that one animation may add to a page, and that all of them may. */
  most: number
  page: number
  /** How many elements it may take. */
  elements: number
  /** How much they may cover together, in times of the picture. */
  area: number
}

/**
 * The engine takes about 70 KB before the first animation moves, but none of them in the way of the page. So CSS has to
 * stay far below that. Each element costs a layer, in memory and with every frame, where the engine has one canvas.
 */
export const CSS: CssLimits = { most: 10_240, page: 30_720, elements: 25, area: 8 }

/** Why it takes the engine to hear a file. */
export const SOUND = 'sound needs the engine'

export const forced = ({ render }: Attributes) => render === 'css'

/** Why it is not CSS, without a look at the file. */
export const refusal = (attributes: Attributes, controlled = false) => (attributes.render && !forced(attributes) ? `you asked for ${attributes.render}` : needsEngine(attributes, controlled))

/** The same with the file, and `left` bytes for the page. Whoever asks for CSS decides what is too much. */
export function tooMuch(attributes: Attributes, { elements: it, elementsProblem, sounds }: Pick<Prepared, 'elements' | 'elementsProblem' | 'sounds'>, css = CSS, left = css.page, controlled = false) {
  const no = sounds && wantsSound(attributes) ? SOUND : it ? undefined : elementsProblem
  if (no || !it) return no
  // For masks that hide what is in them. In WebKit, some of what they are for is not there at all.
  if (/<mask [^>]*><filter/.test(it.html)) return 'it has an inverted mask, which Safari may not draw'
  if (controlled && !it.css.includes('@keyframes')) return 'nothing in it moves'
  if (forced(attributes)) return
  if (isActed(attributes, it.settings.acts)) return ACTS
  if (!controlled && !('priority' in attributes) && ends(attributes, it.settings)) return 'it plays only once, and some browsers would start it before it is visible'
  if (it.size > css.most) return `it would add ${kb(it.size)} to the page`
  if (it.size > left) return `the page already has ${kb(css.page - left)} of CSS animations`
  if (it.count > css.elements) return `it takes ${it.count} elements`
  if (it.area > css.area) return `its layers cover ${it.area.toFixed(0)} times its size`
}
