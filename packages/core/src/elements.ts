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
  /** It starts with a state machine. */
  acts?: boolean
}

export type Attributes = Record<string, string | undefined>
/** `raster` and `canvas` play compiled files, with the pixels from Bloddie's rasterizer or from the browser's 2D canvas. */
export type Backend = 'raster' | 'canvas'
export type Render = Backend | 'engine'
export const asksToCompile = ({ render }: Attributes) => render === 'raster' || render === 'canvas'

/** Whether a state machine controls it, by its attributes, or what the file says if they say nothing. */
export const isActed = (attributes: Attributes, file = false) => (attributes['state-machine'] === undefined ? file : attributes['state-machine'] !== 'false')

export const ACTS = 'the file starts with a state machine'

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

/** Why a player with these attributes needs the engine, whatever is in the file. `controlled`: packages/tiny/src/sheet.ts moves it. */
export function needsEngine(attributes: Attributes, controlled = false) {
  if (isActed(attributes)) return 'a state machine controls it'
  if (!controlled) {
    if (attributes.autoplay === undefined) return 'it has no autoplay'
    if (Object.keys(attributes).some((name) => /^on/.test(name))) return 'it has an event handler'
  }
  if (attributes.fit === 'fill') return 'fit="fill" stretches it'
  if (!segmentOf(attributes)) return 'its segment is the name of a marker'
  if (!/^(display)?$/.test(attributes['frame-rate'] ?? '')) return 'it has a frame-rate'
  if (attributes.speed && !(+attributes.speed > 0)) return 'its speed is not more than 0'
}

/** Whether its sounds should be heard, if it has any. */
export const wantsSound = ({ sound }: Attributes) => sound !== undefined && sound !== 'false'

/** Whether it comes to an end. Only some browsers can wait with that until somebody sees it. */
export const ends = (attributes: Attributes, settings: Settings) => playback(attributes, settings).loops > 0

/** How wide the picture is for each `fit` that is not as `contain`. */
export const widths = (width: number): Record<string, string> => ({
  cover: '--w:max(100cqw,100cqh*var(--r))',
  none: `--w:${width}px`,
  'scale-down': `--w:min(${width}px,100cqw,100cqh*var(--r))`,
})

/** What goes into a `<bloddie-player data-css>`, next to its styles. */
export function write(it: Elements, attributes: Attributes = {}): string {
  const { loops, speed, backwards, bounce } = playback(attributes, it.settings)
  const ratio = +(it.width / it.height).toFixed(5)
  const [x, y] = (attributes.align ?? '').split(/[\s,]+/).map(Number)
  const rest = it.rests[loops ? 1 : 0]
  const moves = attributes.autoplay !== undefined
  const style = [
    `--r:${ratio}`,
    `--t:${+(it.seconds / speed).toFixed(3)}s`,
    widths(it.width)[attributes.fit!],
    Number.isFinite(x) && Number.isFinite(y) && `--x:${x};--y:${y}`,
    // There and back count as one loop, but are two for CSS.
    loops && `--n:${loops * (bounce ? 2 : 1)}`,
    (backwards || bounce) && `--d:${bounce ? 'alternate' : ''}${backwards && bounce ? '-' : ''}${backwards ? 'reverse' : ''}`,
    // Without autoplay the first frame is all there is to see, as with the player, also for who wants less motion.
    moves ? `--s:${+(backwards ? 1 - rest : rest).toFixed(3)}` : '--p:paused',
  ]
  // As for the canvas: what the page says about the ratio comes before that of the file.
  const [w, h] = [Number(attributes.width) || it.width, Number(attributes.height) || it.height]
  return `<div><svg width="${w}" height="${h}" style="aspect-ratio:${w}/${h}"></svg><div><div style="${style.filter(Boolean).join(';')}">${it.html}</div></div></div>`
}
