/** Where things are. */
import { join, resolve } from 'node:path'

const here = (path: string) => resolve(import.meta.dirname, '..', path)

export const ROOT = here('../..')
export const CORPUS = process.env.CORPUS ?? join(ROOT, 'corpus')
/** What is in it, for Lottie and for Rive. */
export const LISTS = ['corpus.tsv', 'rive-corpus.tsv'].map((name) => join(ROOT, 'scripts', name))
/** Animations of our own, which need no download. Their paths start with `made/`. */
export const MADE = join(ROOT, 'packages/visual/made')
export const fileOf = (path: string) => (path.startsWith('made/') ? join(MADE, path.slice(5)) : join(CORPUS, path))

/** The built player and plugins. */
export const PLAYER = join(ROOT, 'packages/player/dist')
export const MODULES = here('node_modules')
export const APP = here('dist')
/** The index, which `scripts/index.ts` writes. */
export const INDEX = process.env.INDEX ?? here('data/index')
/** What the server writes: marks and compiled files. */
export const STATE = process.env.STATE ?? here('data/state')
