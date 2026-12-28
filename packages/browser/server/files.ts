import type { Machine } from '../client/machine.ts'

/** One animation in the index, which `scripts/index.ts` writes and the server reads. */
export interface FileInfo {
  /** Below the corpus. */
  path: string
  /** The repository or host that it comes from. */
  site: string
  url: string
  /** The file inside of a package. */
  member: string
  category: string
  exporter: string
  platform: string
  licence: string
  batch: string
  holdout: boolean
  /** With the images next to it. */
  bytes: number
  gzip: number
  /** Images, inside or next to it, and those that are named and missing. */
  images: number
  imageBytes: number
  missing: string[]
  /** Where the images next to it are, below the corpus. */
  beside: string[]
  width: number
  height: number
  rate: number
  first: number
  last: number
  layers: number
  version: string
  /** What a .riv file starts with: its state machine, or its first animation. */
  machine?: string
  clip?: string
  /** Why Bloddie does not play a .riv file. */
  refused?: string
  fonts: string[]
  tags: string[]
  /** Why it cannot be read. */
  error?: string
}

/** What a file is called. A folder with images says more than the `data.json` in it. */
export function nameOf(path: string): string {
  const parts = path.split('/')
  const last = parts.at(-1)!
  return /^(data|animation|index)\.json$/.test(last) && parts.length > 3 ? parts.at(-2)! : last
}

/**
 * What the grid needs of each file, as arrays, since there are thousands of them. Numbers for `site`, `category`, `exporter`
 * and `tags` are places in the lists next to them.
 */
export type Row = [
  path: string, site: number, category: number, exporter: number, bytes: number, gzip: number, width: number, height: number,
  rate: number, first: number, last: number, layers: number, tags: number[],
]
export interface Listing {
  sites: string[]
  categories: string[]
  exporters: string[]
  tags: string[]
  rows: Row[]
}

export const VERDICTS = ['wrong', 'slow', 'nice'] as const
export type Verdict = (typeof VERDICTS)[number]

export interface Mark {
  verdict?: Verdict
  note?: string
  /** What was on the screen when it was made. */
  player?: string
  frame?: number
  bloddie?: string
  at: string
}

/** What the page is told about the players it can load. */
export interface Setup {
  /** The build that is in packages/player/dist. */
  bloddie: { id: string; commit: string; built: string }
  versions: Record<Npm, string>
}
/** The players of others. */
export const NPM = ['lottie-web', '@lottiefiles/dotlottie-web', 'canvaskit-wasm', '@rive-app/canvas', '@rive-app/webgl2'] as const
export type Npm = (typeof NPM)[number]

/** How the build is asked to make a file: `auto` is what it chooses by itself. */
export const WAYS = ['auto', 'css', 'raster', 'canvas'] as const
export type Way = (typeof WAYS)[number]

/** The state machine of a .riv file. */
export interface Layers {
  name: string
  layers: Machine[]
}

/** What the build has made of a file. */
export interface Made {
  kind: 'css' | 'raster' | 'canvas' | 'engine' | 'riv'
  /** A page for CSS, HTML for `bloddie/optimized` for a .riv file, and what a player loads for the others. */
  url: string
  /** What plays a .riv file: `css`, `compiled` or `program`. */
  as?: string
  /** What the build says about it. */
  report: string[]
  /** Bytes of gzip, of the file and of the player. That of the engine depends on the file, so it is missing. */
  file: number
  player?: number
}
