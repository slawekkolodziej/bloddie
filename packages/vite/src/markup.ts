/** What a page says before any script has run. Runs in build tools and on servers alike. */
import { write, type Attributes, type Elements } from './elements.ts'

export interface CompiledAnimation {
  /** For `src` of a player: the compiled file, or in development the source. */
  src: string
  width: number
  height: number
  /** The picture of its first frame, as a URL. Missing when there is none that would look the same. */
  still?: string
  /** The frame in that picture. */
  stillFrame?: number
  /** With `render=css`, if it can be: the animation without any player. */
  elements?: Elements
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** The size of the element is that of the picture, as later that of the canvas, and both follow the page. */
export const css =
  ':where(bloddie-player){display:block}' +
  'bloddie-player>img[data-still]{display:block;width:100%;height:100%;max-width:none;object-fit:contain}' +
  ['cover', 'fill', 'none', 'scale-down'].map((fit) => `bloddie-player[fit=${fit}]>img[data-still]{object-fit:${fit}}`).join('')

/** The attribute `align` as CSS: one number for each axis, of 0 to 1. */
export function position(align: string | undefined) {
  const [x, y] = (align ?? '').split(/[\s,]+/).map(Number)
  return Number.isFinite(x) && Number.isFinite(y) ? `object-position:${x! * 100}% ${y! * 100}%` : ''
}

/** The `<img>` that goes into a `<bloddie-player>` with these attributes. */
export function picture({ still, stillFrame, width, height }: CompiledAnimation, attributes: Attributes = {}) {
  if (!still) return ''
  // As for the canvas: what the page says about the ratio comes before that of the file.
  const w = Number(attributes.width) || width
  const h = Number(attributes.height) || height
  const ratio = Math.abs(w * height - h * width) > 1 ? `aspect-ratio:${w}/${h};` : ''
  const style = ratio + position(attributes.align)
  const loading = attributes.loading ? ` loading="${escape(attributes.loading)}"` : ''
  return `<img data-still="${stillFrame}" src="${escape(still)}" width="${w}" height="${h}" alt=""${loading}${style && ` style="${style}"`}>`
}

const tag = (attributes: Attributes) =>
  `<bloddie-player${Object.entries(attributes).map(([name, value]) => (value ? ` ${name}="${escape(value)}"` : value === '' ? ` ${name}` : '')).join('')}>`

const styled = ({ styles, html }: ReturnType<typeof write>) => `<style>${styles.join('')}</style>${html}`

/** A whole `<bloddie-player>`, for templates on a server. Attributes are those of the element. */
export function markup(animation: CompiledAnimation, attributes: Record<string, string | number | boolean | undefined> = {}) {
  const all: Attributes = { src: animation.src, width: `${animation.width}`, height: `${animation.height}` }
  for (const [name, value] of Object.entries(attributes)) if (value !== undefined && value !== false) all[name] = value === true ? '' : `${value}`
  if (animation.elements) Object.assign(all, { src: undefined, 'data-css': '' })
  if (animation.elements) return `${tag(all)}${styled(write(animation.elements, all))}</bloddie-player>`
  return `${tag(all)}${picture(animation, all)}</bloddie-player>`
}
