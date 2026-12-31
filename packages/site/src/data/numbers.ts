/**
 * Every number on the page that this build does not measure itself. None is written down here: they are read from where
 * they are measured or explained in this repository, and the build stops if they are not there any more. The others are
 * from scripts/weigh.ts, or counted live in the browser.
 */
import visual from '../../../visual/README.md?raw'
import effects from '../../../../blood/eval/effects.blood?raw'
import rare from '../../../../blood/eval/effects_rare.blood?raw'
import lab from '../../benchmark/lab.json'
import { players } from '../scripts/players.ts'
import corpus from './corpus.json'
import measured from './measured.json'

/** The rows of the table after `title`, with their cells. */
function table(text: string, title: string): string[][] {
  const at = text.indexOf(title), rows = at < 0 ? undefined : /(?:^\|.*\n)+/m.exec(text.slice(at))?.[0]
  if (!rows) throw new Error(`src/data/numbers.ts: the documents have no table after "${title}" any more`)
  return rows.trim().split('\n').slice(2).map((row) => row.split('|').slice(1, -1).map((it) => it.trim()))
}

/** scripts/measure.ts, with src/anim/hop.json: a CPU four times slower, 1.6 Mbit/s, 150 ms, cold cache, medians of 7, chromium. */
export const cost = measured.cost.pages
/** KB of the player for compiled files. */
export const player = Math.round(measured.cost.sizes.compiled / 1024)
if (cost.raster.seen * 1.5 > cost.lottie.seen) throw new Error('src/pages/index.astro says that the first frame is there long before lottie-web draws it')
if (Math.abs(cost.raster.ms - cost.lottie.ms) > 25) throw new Error('src/pages/index.astro says that both start to move at the same time')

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

/** packages/visual/README.md, "On a desktop": at 2 megapixels, for how many files lottie-web's svg needs less CPU, and Bloddie less GPU. */
const pairs = table(visual, 'CPU of the whole browser and GPU, ms per frame on the development machine').map((it) => it.slice(1, 3).map((cell) => cell.split('+').map(Number)))
export const large = { all: pairs.length, cpu: pairs.filter(([ours, svg]) => svg![0]! < ours![0]!).length, gpu: pairs.filter(([ours, svg]) => ours![1]! < svg![1]!).length }

/** Shares in percent. Rounded one by one, they often add up to 99 or 101. So those that lose most by rounding down get what is missing. */
function sharesOf(counts: number[]) {
  const files = counts.reduce((a, b) => a + b), exact = counts.map((it) => (it / files) * 100), whole = exact.map(Math.floor), lost = (i: number) => exact[i]! - whole[i]!
  for (const i of counts.map((_, i) => i).sort((a, b) => lost(b) - lost(a)).slice(0, 100 - whole.reduce((a, b) => a + b))) whole[i]!++
  return whole
}

/** What a build makes of all files that we collected: packages/browser/scripts/count.ts. */
const collect = ({ files, css, compiled, ...others }: typeof corpus.lottie) => {
  const rest = others.engine + others.failed + others.refused, grouped = (it: number) => it.toLocaleString('en')
  if (css + compiled + rest !== files) throw new Error('src/data/corpus.json: the numbers do not add up')
  const [first = 0, second = 0, third = 0] = sharesOf([css, compiled, rest]), share = { css: first, compiled: second, rest: third }, light = 100 - third
  return { files: grouped(files), css: grouped(css), compiled: grouped(compiled), rest: grouped(rest), share, light }
}
/** `rest` stays as it is, or doesn't work if it is a Rive file. */
export const collected = { lottie: collect(corpus.lottie), rive: collect(corpus.rive) }

/** How many of the compiled Lottie files need which build of the player, by its size: packages/browser/scripts/count.ts. `kb` says how large a build is. */
export function parts(kb: (build: string) => number) {
  const order = ['shapes', 'lines', 'images', 'drawings', 'pictures', 'all'] as const
  const byBuild = Object.fromEntries(order.map((name, i) => [name, Object.values(corpus.players)[i] ?? 0]))
  const groups: [name: string, builds: string[]][] = [
    ['minimal base', ['shapes']],
    ['+ common modules', ['lines', 'images', 'drawings', 'pictures']],
    ['all modules*', ['all']],
  ]
  const counts = groups.map(([, builds]) => builds.reduce((sum, build) => sum + (byBuild[build] ?? 0), 0))
  const files = counts.reduce((a, b) => a + b)
  let sum = 0
  /** `enough` is for how many of the files, in percent, this and what is above it is all they need. */
  const rows = groups.map(([name, builds], i) => ({ name, kb: Math.max(...builds.map(kb)), enough: Math.round(((sum += counts[i]!) / files) * 100) }))
  return rows
}

/** scripts/bench-lab.ts: all players, the one with the soonest first frame first. */
export const measures = [['player size', 'KB'], ['first frame', 'ms'], ['animation starts', 'ms'], ['CPU', 'ms'], ['GPU', 'ms'], ['memory', 'MB']] as const
const raced = (format: 'lottie-css' | 'lottie' | 'lottie-full' | 'rive') => lab.results[format].map(({ name, kb, lines, cpu, gpu, mb }) => ({ ...players[format].find((it) => it.name === name)!, values: [kb, lines['4g'].seen, lines['4g'].moves, cpu, gpu, mb].map(Math.round) })).sort((a, b) => a.values[1]! - b.values[1]!)
export const results = { 'lottie-css': raced('lottie-css'), lottie: raced('lottie'), 'lottie-full': raced('lottie-full'), rive: raced('rive') }
{
  const [size, first, starts, cpu, gpu, mb] = [0, 1, 2, 3, 4, 5]
  const beatAll = (group: typeof results.lottie) => {
    const ours = group.find((it) => it.name === 'built')!.values
    const others = group.filter(({ ours }) => !ours)
    return group[0]!.name === 'built' && group[0]!.values[first]! < group[1]!.values[first]!
      && others.every(({ values }) => ours[starts]! < values[starts]! && ours[cpu]! < values[cpu]! && ours[gpu]! < values[gpu]! && ours[mb]! < values[mb]!)
  }
  const winsAll6 = (group: typeof results.lottie) => {
    const ours = group.find((it) => it.name === 'built')!.values
    return group.filter(({ ours }) => !ours).every(({ values }) => values.every((it, i) => it > ours[i]!))
  }
  const lightSize = results.lottie.find((it) => it.name === 'lottie-light')!.values[size]!
  const builtSize = results.lottie.find((it) => it.name === 'built')!.values[size]!
  const says = winsAll6(results['lottie-css']) && beatAll(results.lottie) && beatAll(results['lottie-full'])
    && winsAll6(results.rive) && lightSize < builtSize
  if (!says) throw new Error('src/pages/index.astro and benchmark.astro say that Bloddie wins all 6 columns for pure CSS Lottie and Rive, shows the first frame and starts soonest with the least CPU, GPU and memory in every group, and that lottie-web light is smaller for compiled simple Lottie files')
}

/** The effects that the engine knows by name, but for older versions of the same one and what is only a part of another. */
const twice = /Easy Levels2|Gaussian Blur"|Fast Blur|Box Blur2|PosPin/
const known = [...`${effects}${rare}`.matchAll(/model\.key\("(?:ADBE|CC) [^\n]*/g)].filter(([it]) => !twice.test(it)).length
if (known < 40) throw new Error(`src/data/numbers.ts: only ${known} effects found`)
/** Rounded down to tens. */
export const over = Math.floor(known / 10) * 10
