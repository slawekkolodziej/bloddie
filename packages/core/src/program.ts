/** Player selection shared by builds and servers. */
import { partsOf } from '../../tiny/parts.ts'
import { CORE, SHAPES, SHEET } from '../../rive/parts.ts'
import type { Film, Riv } from './convert.ts'

export const workerFor = (build: string) => build.endsWith(SHEET) ? 'riv/canvas.js' : `${/^acts/.test(build) ? 'riv/acts' : 'compiled/raster'}${SHAPES[build.split('-')[1]!]?.includes('IMAGES') ? '-images' : ''}.js`

/** One player for some programs. Canvas is for those that ask for it: which of the two is less work depends on the file and on its size in the page. */
export function rivPlayer(all: Riv[], wanted: (string | undefined)[]) {
  const facts = all.map(({ program }) => program!.facts)
  const notes = facts.map((it, i) => (wanted[i] === 'canvas' ? sheetProblem(it) : undefined))
  const parts = facts.flatMap(partsOf)
  const drawn = wanted.every((it) => it === 'canvas') && !notes.some(Boolean)
  const shape = drawn ? SHEET : Object.keys(SHAPES).find((name) => parts.every((part) => SHAPES[name]!.includes(part)))
  const core = shape && CORE[shape] && facts.every((it) => it.core === 1)
  const marked = facts.some(it => it.watermark)
  return { build: `${marked || all.some(it => it.acts) ? 'acts' : 'reel'}-${shape}${marked ? '-mark' : core ? '-core' : ''}`, notes: notes.map((note, i) => note ?? (wanted[i] === 'canvas' && !drawn ? 'another animation needs the rasterizer' : undefined)) }
}

/** Why the browser does not draw a program. */
const sheetProblem = (facts: Film['facts']) => facts.watermark ? "Rive's watermark needs the rasterizer" : (facts.image || facts.mesh ? 'it has images' : canvasProblem(facts))

/** Whether such a player can take a program that it was not chosen for. */
export function rivPlays(build: string, { acts, program }: Riv) {
  if (program!.facts.watermark && !build.endsWith('-mark')) return false
  if (build.endsWith('-core') && program!.facts.core !== 1) return false
  const [kind, name] = build.split('-') as [string, string]
  return ((!acts && !program!.facts.watermark) || kind === 'acts') && (name === SHEET ? !sheetProblem(program!.facts) : partsOf(program!.facts).every((part) => SHAPES[name]!.includes(part)))
}

/**
 * Up to how much of each the browser's 2D canvas gets. By what differed in Chromium, Firefox or Safari, or took them too
 * long, over a corpus of 321 files: 75 have more. `area` and `layers` are for one frame, in canvases that get painted.
 */
const CANVAS: Record<string, [number, string]> = {
  blur: [0, 'it has a blur, which Safari cannot draw'],
  cut: [0, 'it cuts shapes out of others, which Firefox draws differently'],
  blend: [0, 'it has blend modes'],
  soft: [0, 'it has soft edges'],
  shadow: [0, 'it has shadows, which Safari draws differently'],
  clip: [60, 'it has too many clips'],
  layers: [12, 'it has too many layers with an opacity or a matte'],
  area: [5, 'it paints a very large area'],
  draw: [1500, 'it has too many shapes'],
}

/** Why the browser's canvas would show a file wrongly, or too slowly. */
export const canvasProblem = (facts: Film['facts']): string | undefined =>
  facts.slots && facts.image ? 'it has images, and slots that change' : Object.entries(CANVAS).find(([name, [most]]) => (facts[name] ?? 0) > most)?.[1][1]
