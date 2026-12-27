/** Files of the corpus: reading them, and those that lie next to them. */
import { readFileSync, statSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { MIME, read, type Unpacked } from './archive.ts'
import { fileOf } from './paths.ts'

/** Animations can name any path. Only pictures in the corpus count. */
export function beside(path: string, source: string): string | undefined {
  if (/^[\w+.-]+:|^\/|\0/.test(source)) return
  const relative = join(dirname(path), source)
  if (relative.startsWith('.') || !MIME[extname(relative).toLowerCase()]) return
  return statSync(fileOf(relative), { throwIfNoEntry: false })?.isFile() ? relative : undefined
}

export const imagesOf = (lottie: any): any[] =>
  (Array.isArray(lottie?.assets) ? lottie.assets : []).filter((it: any) => typeof it?.p === 'string' && !Array.isArray(it.layers))

export const isInside = (asset: any) => asset.p.startsWith('data:')

export const open = (path: string): Unpacked => read(readFileSync(fileOf(path)))

/** One JSON with all images in it, for the players that read nothing else. */
export function flat(path: string): string {
  const { lottie } = open(path)
  for (const asset of imagesOf(lottie)) {
    if (isInside(asset)) continue
    const image = beside(path, `${asset.u ?? ''}${asset.p}`)
    if (image) Object.assign(asset, { u: '', e: 1, p: `data:${MIME[extname(image).toLowerCase()]};base64,${readFileSync(fileOf(image)).toString('base64')}` })
  }
  return JSON.stringify(lottie)
}
