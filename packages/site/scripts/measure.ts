/**
 * Measures what the page says about Bloddie next to others, and writes it to src/data/measured.json:
 *
 *     node scripts/measure.ts [cost] [looks]
 *
 * `cost` takes 7 runs of packages/vite/test/page-cost.ts, and refuses if the machine has much else to do: that makes the
 * others look worse than they are. `looks` runs `pnpm visual lottiefiles`. A test fails as soon as the players are of another size than those measured here.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism, loadavg } from 'node:os'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

export interface Cost { kb: number; text: number; seen: number; ms: number; busy: number }
export interface Measured {
  /** `kb` is the whole page in gzip, `text` the ms until there is text, `seen` until there is the first frame of the animation, `ms` until it moves, `busy` what the main thread works in each second while it plays, in ms. */
  cost: { date: string; commit: string; sizes: Record<string, number>; pages: Record<'none' | 'css' | 'canvas' | 'raster' | 'light' | 'lottie' | 'live', Cost> }
  /** How many of `files` look as in After Effects, and what Bloddie gets wrong. */
  looks: { date: string; commit: string; files: number; same: Record<'engine' | 'lottie-svg' | 'lottie-canvas' | 'skottie', number>; wrong: string[]; alone: string[] }
}

const root = fileURLToPath(new URL('../../../', import.meta.url))
const to = fileURLToPath(new URL('../src/data/measured.json', import.meta.url))

/** What decides how much a page has to download, in bytes of gzip. */
export function sizes(): Record<string, number> {
  const all = { canvas: ['player/dist/plugins/compiled/page.js', 'player/dist/plugins/compiled/canvas.js'], compiled: ['player/dist/plugins/compiled/page.js', 'player/dist/plugins/compiled/raster.js', 'player/dist/plugins/compiled/shapes.wasm'], engine: ['player/dist/index.js', 'player/dist/worker.js', 'player/dist/engine.wasm', 'player/dist/original.wasm'] }
  return Object.fromEntries(Object.entries(all).map(([name, files]) => [name, files.reduce((sum, file) => sum + gzipSync(readFileSync(`${root}packages/${file}`), { level: 9 }).length, 0)]))
}

function cost(): Measured['cost'] {
  const load = loadavg()[0]!
  if (load > availableParallelism() / 2) throw new Error(`a load of ${load.toFixed(0)} is too much to measure anything, try again later`)
  const names = { none: 'none', css: 'css', canvas: 'canvas', raster: 'raster', light: 'lottie-light', lottie: 'lottie', live: 'live' }
  const said = execFileSync('node', ['test/page-cost.ts', '../site/src/anim/hop.json'], { cwd: `${root}packages/vite`, encoding: 'utf8', env: { ...process.env, RUNS: '7', VARIANTS: Object.values(names).join(',') } })
  console.log(said)
  const pages = Object.fromEntries(Object.entries(names).map(([id, name]) => {
    const line = said.split('\n').find((it) => it.trim().startsWith(`${name} `)) ?? ''
    const of = (what: string) => Number(new RegExp(`\\b${what} ([\\d.]+)`).exec(line)?.[1])
    const it = { kb: of('kb'), text: of('fcp'), seen: of('seen'), ms: of('runs'), busy: of('playing') }
    if (Object.values(it).some(Number.isNaN)) throw new Error(`page-cost.ts says nothing about ${name}`)
    return [id, it]
  })) as Measured['cost']['pages']
  return { ...now(), sizes: sizes(), pages }
}

async function looks(): Promise<Measured['looks']> {
  execFileSync('pnpm', ['visual', 'lottiefiles'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  const { isClose } = (await import('../../visual/src/verdict.ts' as string)) as { isClose(it: object): boolean }
  const all = (JSON.parse(readFileSync(`${root}packages/visual/dist/results.json`, 'utf8')) as { path: string; ae: Record<string, object> }[]).filter((it) => Object.keys(it.ae).length)
  const right = (it: (typeof all)[number], who: string) => !!it.ae[who] && isClose(it.ae[who])
  const who = ['engine', 'lottie-svg', 'lottie-canvas', 'skottie'] as const
  const wrong = all.filter((it) => !right(it, 'engine'))
  return {
    ...now(), files: all.length, same: Object.fromEntries(who.map((name) => [name, all.filter((it) => right(it, name)).length])) as Measured['looks']['same'],
    wrong: wrong.map((it) => it.path), alone: wrong.filter((it) => who.some((name) => right(it, name))).map((it) => it.path),
  }
}

const now = () => ({ date: new Date().toISOString().slice(0, 10), commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() })

if (import.meta.main) {
  const which = process.argv.slice(2), had = existsSync(to) ? (JSON.parse(readFileSync(to, 'utf8')) as Measured) : undefined
  const wants = (it: string) => !which.length || which.includes(it) || !had
  const it: Measured = { cost: wants('cost') ? cost() : had!.cost, looks: wants('looks') ? await looks() : had!.looks }
  writeFileSync(to, JSON.stringify(it, null, 2) + '\n')
}
