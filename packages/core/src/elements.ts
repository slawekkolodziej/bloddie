/**
 * An animation as elements that only CSS moves, for files in which things only move, turn, grow and fade.
 * Runs in build tools, on servers and in browsers.
 */

export interface Elements {
  html: string
  css: string
  width: number
  height: number
  /** How long it takes once. */
  seconds: number
  /** Where a loop and what plays once stand still for somebody who wants less motion, in parts of the way. */
  rests: [loop: number, once: number]
  /** How the file wants to be played. 0 loops are for ever, and a negative speed is backwards. */
  settings: Settings
}

export interface Settings {
  loops: number
  speed: number
  bounce: boolean
}

export type Attributes = Record<string, string | undefined>
/** `raster` and `canvas` play compiled files, with the pixels from Bloddie's rasterizer or from the browser's 2D canvas. */
export type Backend = 'raster' | 'canvas'
export type Render = Backend | 'engine'
export const asksToCompile = ({ render }: Attributes) => render === 'raster' || render === 'canvas'

/** What the attributes say, as the player reads them, and else the file. */
function playback(attributes: Attributes, { loops, speed, bounce }: Settings) {
  const { loop, direction } = attributes
  const number = (text: string | undefined, other: number) => (text?.trim() && Number.isFinite(+text) ? +text : other)
  return {
    loops: loop === undefined ? loops : /^(true)?$/.test(loop) ? 0 : number(loop, 1),
    speed: number(attributes.speed, Math.abs(speed)),
    backwards: direction === undefined ? speed < 0 : /^(-1|reverse)$/.test(direction),
    bounce: attributes.bounce === undefined ? bounce : attributes.bounce !== 'false',
  }
}

/** A segment in frames, `[]` for all of them. Undefined if it is a marker, which only the engine looks up. */
export function segmentOf({ segment }: Attributes): readonly number[] | undefined {
  const parts = segment?.split(/[\s,]+/).map(Number) ?? []
  return !segment ? [] : parts.length === 2 && parts.every(Number.isFinite) ? parts : undefined
}

/** Why a player with these attributes needs the engine, whatever is in the file. */
export function needsEngine(attributes: Attributes) {
  if (attributes.autoplay === undefined) return 'without autoplay a script has to start it'
  if (Object.keys(attributes).some((name) => /^on/.test(name))) return 'a script listens to it'
  if (attributes.theme) return 'it has a theme'
  if (attributes.fit === 'fill') return 'fit="fill" stretches it'
  if (!segmentOf(attributes)) return 'its segment is a marker'
  if (!/^(display)?$/.test(attributes['frame-rate'] ?? '')) return 'it has a frame rate of its own'
  if (attributes.speed && !(+attributes.speed > 0)) return 'its speed is not above 0'
}

/** Whether it comes to an end. Only some browsers can wait with that until somebody sees it. */
export const ends = (attributes: Attributes, settings: Settings) => playback(attributes, settings).loops > 0

const outer = 'bloddie-player[data-css]>div'
const box = `${outer}>div`
const stage = `${box}>div`
/**
 * For all of them. An empty picture gives the size, as the canvas does for the player: unlike a `<div>`, it can also be
 * narrower than what is in it, say in a grid. The box over it is what `fit` and `align` refer to, and the stage in
 * that follows them.
 *
 * Off screen, `content-visibility` stops the work but not the time. Where there are view timelines, everything
 * pauses at once, as in the player. All that has a name here has one that no page uses.
 */
const base =
  ':where(bloddie-player:not([hidden])){display:block}' +
  `${outer}{position:relative;width:100%;height:100%}` +
  `${outer}>svg{display:block;width:100%;height:100%}` +
  `${box}{position:absolute;inset:0;overflow:hidden;container-type:size;content-visibility:auto}` +
  `${stage}{--w:min(100cqw,100cqh*var(--r));--x:.5;--y:.5;--n:infinite;--d:normal;--s:0;position:absolute;overflow:hidden;container-type:inline-size;aspect-ratio:var(--r);width:var(--w);left:calc((100cqw - var(--w))*var(--x));top:calc((100cqh - var(--w)/var(--r))*var(--y))}` +
  `${stage} div{position:absolute;animation-duration:var(--t);animation-timing-function:linear;animation-iteration-count:var(--n);animation-direction:var(--d);animation-fill-mode:both}` +
  `${stage} svg{position:absolute;width:100%;height:100%}` +
  `@supports(animation-timeline:view()){${box}{animation:bloddie-seen linear both;animation-timeline:view()}}` +
  '@keyframes bloddie-seen{0%,100%{--bloddie-seen:0}.1%,99.9%{--bloddie-seen:1}}' +
  `@container style(--bloddie-seen:0){${stage} div{animation-play-state:paused}}` +
  `@media(prefers-reduced-motion:reduce){bloddie-player[data-css]:not([reduced-motion=ignore])>div>div>div div{animation-play-state:paused;animation-delay:calc(var(--t)*-1*var(--s))}}`

/** The styles, each of which a page needs once, and what goes into a `<bloddie-player data-css>`. */
export function write(it: Elements, attributes: Attributes = {}): { styles: string[]; html: string } {
  const { loops, speed, backwards, bounce } = playback(attributes, it.settings)
  const ratio = +(it.width / it.height).toFixed(5)
  const widths: Record<string, string> = {
    cover: '--w:max(100cqw,100cqh*var(--r))',
    none: `--w:${it.width}px`,
    'scale-down': `--w:min(${it.width}px,100cqw,100cqh*var(--r))`,
  }
  const [x, y] = (attributes.align ?? '').split(/[\s,]+/).map(Number)
  const rest = it.rests[loops ? 1 : 0]
  const style = [
    `--r:${ratio}`,
    `--t:${+(it.seconds / speed).toFixed(3)}s`,
    widths[attributes.fit ?? ''],
    Number.isFinite(x) && Number.isFinite(y) && `--x:${x};--y:${y}`,
    // There and back count as one loop, but are two for CSS.
    loops && `--n:${loops * (bounce ? 2 : 1)}`,
    (backwards || bounce) && `--d:${bounce ? 'alternate' : ''}${backwards && bounce ? '-' : ''}${backwards ? 'reverse' : ''}`,
    `--s:${+(backwards ? 1 - rest : rest).toFixed(3)}`,
  ]
  // As for the canvas: what the page says about the ratio comes before that of the file.
  const [w, h] = [Number(attributes.width) || it.width, Number(attributes.height) || it.height]
  const html = `<div><svg width="${w}" height="${h}" style="aspect-ratio:${w}/${h}"></svg><div><div style="${style.filter(Boolean).join(';')}">${it.html}</div></div></div>`
  return { styles: [base, it.css], html }
}
