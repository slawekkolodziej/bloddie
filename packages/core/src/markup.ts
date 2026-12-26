/** What a page says before any script has run. Runs in build tools and on servers alike. */
import { write, type Attributes, type Elements } from './elements.ts'

export interface BuiltAnimation {
  /** For `src` of a player. */
  src: string
  width: number
  height: number
  /** The picture of its first frame, as a URL. Missing when there is none that would look the same. */
  still?: string
  /** The frame in that picture. */
  stillFrame?: number
  /** Whether there is something to hear in it, for a button that turns on `sound`. Missing if not. */
  sound?: true
  /** Styles for that picture, only with one, where no build brings them. */
  css?: string
  /** With `render=css`, if it can be: the animation without any player, and all styles for it. */
  elements?: Elements
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** The attribute `align` as CSS: one number for each axis, of 0 to 1. */
export function position(align: string | undefined) {
  const [x, y] = (align ?? '').split(/[\s,]+/).map(Number)
  return Number.isFinite(x) && Number.isFinite(y) ? `object-position:${x! * 100}% ${y! * 100}%` : ''
}

/** The `<img>` that goes into a `<bloddie-player>` with these attributes. */
export function picture({ still, stillFrame, width, height }: BuiltAnimation, attributes: Attributes = {}) {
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

/** The attributes of an animation, with those that somebody gives it. */
export const attributesFor = ({ src, width, height, elements }: BuiltAnimation, given: Attributes): Attributes => ({ ...(elements ? { 'data-css': '' } : { src }), width: `${width}`, height: `${height}`, ...given })

/** What goes into its element. */
export function content(animation: BuiltAnimation, attributes: Attributes) {
  const { elements } = animation
  const { css } = elements ?? animation
  return (css ? `<style>${css}</style>` : '') + (elements ? write(elements, attributes) : picture(animation, attributes))
}

/** Attributes of the element as somebody writes them: `true` for one without a value, and nothing for `false`. */
export type Given = Record<string, string | number | boolean | undefined>
export const written = (attributes: Given): Attributes =>
  Object.fromEntries(Object.entries(attributes).flatMap(([name, value]) => (value === undefined || value === false ? [] : [[name, value === true ? '' : `${value}`]])))

/** A whole `<bloddie-player>`, for templates on a server. Attributes are those of the element. */
export function markup(animation: BuiltAnimation, attributes: Given = {}) {
  const given = written(attributes)
  const all = attributesFor(animation, given)
  return `${tag(all)}${content(animation, all)}</bloddie-player>`
}
