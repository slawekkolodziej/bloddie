/**
 * `<bloddie-player>` for animations that come from `createOptimizer`: it asks for compiled files, and plays whatever comes. One file for a script tag, next to
 * those of the package.
 */
import { Player as Any, configure } from '../../player/src/index.ts'
import type { PlayerOptions } from '../../player/src/types.ts'
import { FORMAT } from '../parts.ts'

export { configure }

/** A URL for the service, unless it says already what it wants. Sounds and state machines are only in the original. */
export function compiled({ src, sound, stateMachine }: PlayerOptions): PlayerOptions['src'] {
  if (typeof src !== 'string' || sound || stateMachine || /^\s*\{/.test(src)) return src
  const url = new URL(src, document.baseURI)
  if (!url.searchParams.has('file') || url.searchParams.has('format')) return src
  // As text, so that the rest stays as it is written: some of these have a signature.
  return `${url.href.replace(/#.*/, '')}&format=compiled&v=${FORMAT}`
}

export class Player extends Any {
  constructor(canvas: HTMLCanvasElement, options: PlayerOptions) {
    super(canvas, { ...options, src: compiled(options) })
  }
}
