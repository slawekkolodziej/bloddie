/**
 * Every number on the page that this build does not measure itself, with its source in this repository. Nothing goes on
 * the page that is not here, in scripts/weigh.ts, or counted live in the browser.
 */

/**
 * `RUNS=7 node test/page-cost.ts hop.json` in packages/vite with src/anim/hop.json, 2026-12-25: a CPU four times slower,
 * 1.6 Mbit/s, 150 ms, cold cache, medians, chromium. `kb` is the whole page in gzip, `ms` until it moves, `busy` what the main
 * thread works in each second while it plays, where the page without an animation has up to 8.
 */
export const cost = {
  css: { kb: 6.4, ms: 459, busy: 1 },
  canvas: { kb: 23.8, ms: 785, busy: 1 },
  raster: { kb: 45.7, ms: 853, busy: 2 },
  light: { kb: 47.8, ms: 800, busy: 89 },
  lottie: { kb: 77.0, ms: 944, busy: 83 },
  live: { kb: 90.5, ms: 995, busy: 1 },
}

/** packages/visual/README.md, "On a phone": iPhone, Safari 27.2, `7c480d5`, one run of 5 s each. Six files of websites. */
export const phone = [
  { file: 'A', bloddie: 60.0, svg: 6.0, canvas: 27.2 },
  { file: 'B', bloddie: 60.0, svg: 59.8, canvas: 60.0 },
  { file: 'C', bloddie: 59.8, svg: 60.0, canvas: 60.0 },
  { file: 'D', bloddie: 60.0, svg: 60.0, canvas: 59.6 },
  { file: 'E', bloddie: 59.6, svg: 22.2, canvas: 13.2 },
  { file: 'F', bloddie: 59.8, svg: 5.0, canvas: 49.2 },
]

/** docs/decisions/0003-flat-files.md, "Measurements": ms per frame, geometric mean of 10 website files. */
export const frame = [
  { name: 'compiled', cpu: 0.7, gpu: 0.86, cpu1000: 1.11, gpu1000: 1.44, ours: true },
  { name: 'full engine', cpu: 0.74, gpu: 0.76, cpu1000: 1.14, gpu1000: 1.42, ours: true },
  { name: 'lottie-web, svg', cpu: 1.12, gpu: 1.04, cpu1000: 1.42, gpu1000: 1.69 },
  { name: 'compiled, 2d canvas', cpu: 1.38, gpu: 2.16, cpu1000: 1.4, gpu1000: 3.88, ours: true },
]

/** `pnpm visual lottiefiles`, 2026-12-25: renderings at 80 px that match the reference picture of After Effects, of 80 files. */
export const faithful = [
  { name: 'bloddie', value: 79, ours: true },
  { name: 'lottie-web, svg', value: 78 },
  { name: 'lottie-web, canvas', value: 76 },
  { name: 'skottie', value: 72 },
]

/** docs/decisions: 0002 says how many of the 352 website files become CSS, 0003 ("What fits since then") how many compile. */
export const websites = { all: 352, css: 73, compiled: 336 }
