/**
 * Every number on the page that this build does not measure itself. None is written down here: they are read from where
 * they are measured or explained in this repository, and the build stops if they are not there any more. The others are
 * from scripts/weigh.ts, or counted live in the browser.
 */
import flat from '../../../../docs/decisions/0003-flat-files.md?raw'
import visual from '../../../visual/README.md?raw'
import effects from '../../../../blood/eval/effects.blood?raw'
import rare from '../../../../blood/eval/effects_rare.blood?raw'
import lab from '../../benchmark/lab.json'
import corpus from './corpus.json'
import measured from './measured.json'

/** The rows of the table after `title`, with their cells. */
function table(text: string, title: string): string[][] {
  const at = text.indexOf(title), rows = at < 0 ? undefined : /(?:^\|.*\n)+/m.exec(text.slice(at))?.[0]
  if (!rows) throw new Error(`src/data/numbers.ts: the documents have no table after "${title}" any more`)
  return rows.trim().split('\n').slice(2).map((row) => row.split('|').slice(1, -1).map((it) => it.trim()))
}
const row = (rows: string[][], name: string) => {
  const found = rows.find((it) => it[0] === name)?.slice(1).map(Number)
  if (!found || found.some(Number.isNaN)) throw new Error(`src/data/numbers.ts: no "${name}" in its table any more`)
  return found
}

/** scripts/measure.ts, with src/anim/hop.json: a CPU four times slower, 1.6 Mbit/s, 150 ms, cold cache, medians of 7, chromium. */
export const cost = measured.cost.pages
/** KB of the player for compiled files. */
export const player = Math.round(measured.cost.sizes.compiled / 1024)
// The texts below the bars say so.
if (cost.light.ms >= cost.raster.ms || Math.abs(cost.light.kb / cost.raster.kb - 1) > 0.1 || cost.live.kb < cost.lottie.kb) throw new Error('src/pages/index.astro says that lottie-web light starts sooner than what is compiled and is as small, and that the engine is the largest')
if (cost.raster.seen * 1.5 > cost.light.seen) throw new Error('src/pages/index.astro says that the first frame is there long before lottie-web draws it')
/** Bars with the best first. */
export const best = <T extends { value: number }>(rows: T[]) => rows.sort((a, b) => a.value - b.value)

/** scripts/measure.ts: renderings at 80 px that match the reference picture of After Effects. */
const { files, same } = measured.looks
if (same.engine !== files) throw new Error('src/pages/index.astro says that Bloddie draws all of them as After Effects does')
export const faithful = { files, rows: [
  { name: 'bloddie', value: same.engine, ours: true },
  { name: 'lottie-web, svg', value: same['lottie-svg'] },
  { name: 'lottie-web, canvas', value: same['lottie-canvas'] },
  { name: 'skottie', value: same.skottie },
] }

/** packages/visual/README.md, "On a phone": an iPhone with Safari 27.2, one run of 5 s each. Three rows a file, frames per second in the third cell. */
const runs = table(visual, 'An iPhone with Safari 27.2 on 2026-12-25').map((it) => Number(it[2]))
if (runs.length !== 18 || runs.some(Number.isNaN)) throw new Error('src/data/numbers.ts: the table of the phone has changed')
export const phone = ['A', 'B', 'C', 'D', 'E', 'F'].map((file, i) => ({ file, bloddie: runs[i * 3]!, svg: runs[i * 3 + 1]!, canvas: runs[i * 3 + 2]! }))

/** docs/decisions/0003-flat-files.md, "Measurements": ms per frame, geometric mean of 10 website files. */
const frames = table(flat, 'CPU of the whole browser and GPU, ms per frame, geometric mean of 10 files')
export const frame = ([['compiled', 'Rasterizer'], ['full engine', 'Live engine'], ['lottie-web, svg', 'lottie-web svg'], ['compiled, 2d canvas', '2D canvas']] as const).map(([name, its]) => {
  const [cpu, gpu, cpu1000, gpu1000] = row(frames, its)
  return { name, cpu: cpu!, gpu: gpu!, cpu1000: cpu1000!, gpu1000: gpu1000!, ours: !its.startsWith('lottie-web') }
})

/** packages/visual/README.md, "On a desktop": at 2 megapixels, for how many files lottie-web's svg needs less CPU, and Bloddie less GPU. */
const pairs = table(visual, 'CPU of the whole browser and GPU, ms per frame on the development machine').map((it) => it.slice(1, 3).map((cell) => cell.split('+').map(Number)))
export const large = { all: pairs.length, cpu: pairs.filter(([ours, svg]) => svg![0]! < ours![0]!).length, gpu: pairs.filter(([ours, svg]) => ours![1]! < svg![1]!).length }

/** What a build makes of all files that we collected: packages/browser/scripts/count.ts. */
const { lottie, rive } = corpus, plays = rive.css + rive.compiled
const percent = (it: number, all = lottie.files) => ((it / all) * 100).toFixed(1), grouped = (it: number) => it.toLocaleString('en')
if (lottie.css + lottie.compiled + lottie.engine + lottie.failed !== lottie.files || plays + rive.refused !== rive.files) throw new Error('src/data/corpus.json: the numbers do not add up')
export const collected = {
  all: grouped(lottie.files + rive.files), lottie: grouped(lottie.files), rive: grouped(rive.files),
  css: grouped(lottie.css), compiled: grouped(lottie.compiled), engine: grouped(lottie.engine + lottie.failed),
  share: { css: percent(lottie.css), compiled: percent(lottie.compiled), engine: percent(lottie.engine + lottie.failed), light: percent(lottie.css + lottie.compiled), rive: Math.round((plays / rive.files) * 100) },
  riv: {
    works: percent(plays, rive.files), not: percent(rive.refused, rive.files), css: percent(rive.css, rive.files), compiled: percent(rive.compiled, rive.files),
    refused: grouped(rive.refused), light: grouped(rive.css), built: grouped(rive.compiled),
  },
}

/** scripts/bench-lab.ts, as on the benchmark page. */
const shown = lab.results.rive.map(({ name, kb, lines, cpu, gpu, mb }) => ({ name: { built: 'bloddie', 'rive-canvas': 'rive, canvas', 'rive-webgl2': 'rive, webgl2' }[name]!, ours: name === 'built', values: [kb, lines['4g'].seen, lines['4g'].moves, cpu, gpu, mb].map(Math.round) }))
export const outside = { rows: shown, what: ['download', 'first frame', 'it moves', 'cpu', 'gpu', 'memory'], units: ['KB', 'ms', 'ms', 'ms', 'ms', 'MB'] }

/** The effects that the engine knows by name, but for older versions of the same one and what is only a part of another. */
const twice = /Easy Levels2|Gaussian Blur"|Fast Blur|Box Blur2|PosPin/
const known = [...`${effects}${rare}`.matchAll(/model\.key\("(?:ADBE|CC) [^\n]*/g)].filter(([it]) => !twice.test(it)).length
if (known < 40) throw new Error(`src/data/numbers.ts: only ${known} effects found`)
/** Rounded down to tens. */
export const over = Math.floor(known / 10) * 10
