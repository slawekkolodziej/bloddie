/**
 * The base and the patches of scripts/build-levels.sh: players for pages with several kinds of files, and for `bloddie/optimized`. A page starts with
 * the base and gets the larger ones as a patch to it. Why, and what they cost: docs/decisions/0012-patches.md.
 */
import { SHAPES } from '../rive/parts.ts'
import { BUILDS, plain, type Part } from './parts.ts'
import { BASE } from './format.ts'

/** State machines and the extra operations of programs are parts here: `dlist.ACTS` and `dlist.EXTRA`. */
type Late = Part | 'EXTRA' | 'ACTS'

const rich: Late[] = ['PIXELS', 'LINES', 'RAMPS', 'LAYERS', 'BACKDROP']
const all: Late[] = [...rich, 'IMAGES', 'MESH', 'EXTRA', 'ACTS']

/** The player for compiled Lottie files with solid shapes. Every other one is made of it. */
export { BASE }

/**
 * From small to large: first those for compiled Lottie files, then those for programs of .riv files. Each has all that those before it of its kind have,
 * so a page can play a file with a larger one that it has already. With the gzip budget of the file in KB: `base.wasm`, and a patch for each other one.
 */
export const LEVELS: Record<string, { programs?: true; parts: Late[]; limit: number }> = {
  [BASE]: { parts: ['PIXELS'], limit: 27 },
  lines: { parts: ['PIXELS', 'LINES'], limit: 8 },
  drawings: { parts: rich, limit: 17.5 },
  all: { parts: [...rich, 'IMAGES', 'FX', 'SLOTS'], limit: 38 },
  'reel-lines': { programs: true, parts: ['PIXELS', 'LINES', 'EXTRA'], limit: 26 },
  'acts-lines': { programs: true, parts: ['PIXELS', 'LINES', 'EXTRA', 'ACTS'], limit: 41 },
  'acts-drawings': { programs: true, parts: [...rich, 'EXTRA', 'ACTS'], limit: 50.5 },
  'acts-pictures': { programs: true, parts: all, limit: 59 },
  'acts-full': { programs: true, parts: [...all, 'FX', 'SOFT'], limit: 75.5 },
}

/** The file of a level in `levels/`. Patches are called `.wasm` too, so that hosts compress them as they compress players. */
export const fileOf = (level: string) => (level === BASE ? `${BASE}.wasm` : `${level}.patch.wasm`)

/** The finished builds that play all files of a kind. A page gets one if a patch does not arrive or does not fit its base. */
export const wholeOf = (level: string) => (LEVELS[level]!.programs ? 'riv/acts-full.wasm' : 'compiled/all-slots.wasm')

/** The smallest level that has what a finished build of parts.ts or of packages/rive/parts.ts has. None where the browser draws. */
export function levelOf(build: string): string | undefined {
  if (build.endsWith('-mark')) return
  const [kind, shape] = build.split('-') as [string, string?]
  const programs = kind === 'acts' || kind === 'reel'
  const parts: Late[] | undefined = programs ? SHAPES[shape!] && [...SHAPES[shape!]!, 'EXTRA', ...(kind === 'acts' ? ['ACTS' as const] : [])] : BUILDS[plain(build)]
  if (!parts?.includes('PIXELS')) return
  return Object.keys(LEVELS).find((name) => !LEVELS[name]!.programs === !programs && parts.every((part) => LEVELS[name]!.parts.includes(part)))
}

/** The worker for a level in `bloddie/optimized`, which does not know its files before they come: the one for Lottie files knows images and slots. */
export function workerOf(level: string) {
  const { programs, parts } = LEVELS[level]!
  if (!programs) return 'compiled/raster-images-slots.js'
  return `${parts.includes('ACTS') ? 'riv/acts' : 'compiled/raster'}${parts.includes('IMAGES') ? '-images' : ''}.js`
}
