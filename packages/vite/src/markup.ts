/** What a page says before any script has run. Runs in build tools and on servers alike. */

export interface CompiledAnimation {
  /** For `src` of a player: the compiled file, or in development the source. */
  src: string
  width: number
  height: number
  /** The picture of its first frame, as a URL. Missing when there is none that would look the same. */
  still?: string
  /** The frame in that picture. */
  stillFrame?: number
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
export function picture({ still, stillFrame, width, height }: CompiledAnimation, attributes: Record<string, string | undefined> = {}) {
  if (!still) return ''
  // As for the canvas: what the page says about the ratio comes before that of the file.
  const w = Number(attributes.width) || width
  const h = Number(attributes.height) || height
  const ratio = Math.abs(w * height - h * width) > 1 ? `aspect-ratio:${w}/${h};` : ''
  const style = ratio + position(attributes.align)
  const loading = attributes.loading ? ` loading="${escape(attributes.loading)}"` : ''
  return `<img data-still="${stillFrame}" src="${escape(still)}" width="${w}" height="${h}" alt=""${loading}${style && ` style="${style}"`}>`
}

/** A whole `<bloddie-player>`, for templates on a server. Attributes are those of the element. */
export function markup(animation: CompiledAnimation, attributes: Record<string, string | number | boolean | undefined> = {}) {
  const all: Record<string, string | undefined> = { src: animation.src, width: `${animation.width}`, height: `${animation.height}` }
  for (const [name, value] of Object.entries(attributes)) if (value !== undefined && value !== false) all[name] = value === true ? '' : `${value}`
  const text = Object.entries(all).map(([name, value]) => (value ? ` ${name}="${escape(value)}"` : ` ${name}`)).join('')
  return `<bloddie-player${text}>${picture(animation, all)}</bloddie-player>`
}
