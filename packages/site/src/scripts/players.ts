/** Who takes part in the benchmark. */
import type { Format, Name } from './contestants.ts'

/** `load` is all that the player downloads for the first animation, with gzip and without the animation. Measured with scripts/bench-loads.ts. */
export interface Player { name: Name; title: string; note: string; load: number; ours?: true }
const lottie: Player[] = [
  { name: 'built', title: 'Bloddie', note: 'player, optimized', load: 48000, ours: true },
  { name: 'bloddie', title: 'Bloddie', note: 'without optimizations', load: 91000, ours: true },
  { name: 'lottie-svg', title: 'lottie-web', note: 'SVG', load: 76318 },
  { name: 'lottie-light', title: 'lottie-web', note: 'light, SVG', load: 46584 },
  { name: 'lottie-canvas', title: 'lottie-web', note: 'canvas', load: 76318 },
  { name: 'thorvg', title: 'ThorVG', note: 'its own player', load: 288355 },
  { name: 'skottie', title: 'Skottie', note: 'CanvasKit, WebGL', load: 3352465 },
  { name: 'dotlottie', title: 'dotlottie-web', note: 'as it comes', load: 529995 },
  { name: 'dotlottie-worker', title: 'dotlottie-web', note: 'in a worker', load: 545551 },
]

export const players: Record<Format, Player[]> = {
  'lottie-css': [
    { name: 'built', title: 'Bloddie', note: 'CSS', load: 0, ours: true },
    { name: 'built-player', title: 'Bloddie', note: 'player, optimized', load: 48000, ours: true },
    ...lottie.slice(1),
  ],
  lottie,
  'lottie-full': lottie.filter((it) => it.name !== 'lottie-light'),
  rive: [
    { name: 'built', title: 'Bloddie', note: 'player, optimized', load: 121695, ours: true },
    { name: 'rive-canvas', title: 'Rive', note: 'canvas', load: 1188526 },
    { name: 'rive-webgl2', title: 'Rive', note: 'WebGL2', load: 1367556 },
  ],
}
