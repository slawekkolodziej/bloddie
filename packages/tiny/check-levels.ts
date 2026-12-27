/**
 * node packages/tiny/check-levels.ts FOLDER...: compiles every .json, .lottie and .riv file below the folders, and plays each twice: with the finished
 * build that a page with one kind of file gets, and with the player that the base and a patch of levels.ts make. Every frame has to have the same pixels.
 * Needs `pnpm build` and `pnpm build:plugins`. `--every N` takes each Nth file.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { convertHere, type Film } from '../core/src/convert.ts'
import { rivPlayer } from '../core/src/program.ts'
import { convertRiv } from '../core/src/riv.ts'
import { FORMAT } from './format.ts'
import { BASE, fileOf, levelOf } from './levels.ts'
import { buildFor } from './parts.ts'
import { apply } from './src/apply.ts'
import type { Exports } from './src/engine.ts'
import { headOf, moreOf } from './src/head.ts'

const dist = (path: string) => readFileSync(fileURLToPath(new URL(`../core/dist/${path}`, import.meta.url)))
const SIDE = 300
const FRAMES = 12

type Machine = Exports & { tn_info?(h: bigint, out: number, n: number): number }

/** A player, which is made again after a trap. */
function player(name: string, wasm: Uint8Array) {
  const module = new WebAssembly.Module(wasm as BufferSource)
  let x: Machine
  let scratch = 0
  const start = () => {
    x = new WebAssembly.Instance(module).exports as unknown as Machine
    scratch = x.blood_alloc(64, 16) >>> 0
  }
  start()
  const lend = <T>(data: Uint8Array, use: (ptr: number) => T) => {
    const ptr = x.blood_alloc(data.length || 1, 16) >>> 0
    new Uint8Array(x.memory.buffer).set(data, ptr)
    const answer = use(ptr)
    x.blood_free(ptr, data.length || 1)
    return answer
  }
  return {
    name,
    /** All answers and pictures of some frames of a file, as text and bytes. A machine goes by the clock instead. */
    play(data: Uint8Array<ArrayBuffer>, acts: boolean): (string | Buffer)[] {
      const out: (string | Buffer)[] = []
      try {
        const h = lend(data, (ptr) => x.tn_load(ptr, data.length))
        if (!h) return ['not loaded']
        // As images.ts reads it: the images themselves come after what else there is to know.
        const { streams, words } = headOf(data)
        const length = words[0] && words[10]!
        const more = moreOf(data.subarray(streams[4], length ? streams[4]! + length : undefined)) as { images?: [index: number, first: number, length: number][] }
        // No codec here. Both get the same squares.
        const square = Uint8Array.from({ length: 8 * 8 * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 37) & 255))
        for (const [index] of more.images ?? []) out.push(`image ${lend(square, (ptr) => x.tn_image(h, index, 8, 8, ptr, square.length))}`)
        let { first, last } = headOf(data)
        if (x.tn_info) {
          x.tn_info(h, scratch, 5)
          ;[, , , first, last] = new Float32Array(x.memory.buffer, scratch, 5) as unknown as [number, number, number, number, number]
        }
        out.push(`view ${x.tn_view(h, SIDE, SIDE, 0, 0.5, 0.5, 1, scratch, 6)}`)
        const px = x.blood_alloc(SIDE * SIDE * 4, 16) >>> 0
        for (let i = 0; i < FRAMES; i++) {
          if (!acts) out.push(`seek ${x.tn_command(h, 3, first + ((last - first) * i) / FRAMES, 0)}`)
          out.push(`tick ${x.tn_tick(h, acts ? i * 170 : 0, scratch, 2)} render ${x.tn_render(h, +(i === 0), px, SIDE * SIDE * 4, scratch, 4)}`)
          out.push(Buffer.from(new Uint8Array(x.memory.buffer, px, SIDE * SIDE * 4)))
        }
        x.tn_unload(h)
        x.blood_free(px, SIDE * SIDE * 4)
      } catch (error) {
        if (!(error instanceof WebAssembly.RuntimeError)) throw error
        out.push(`${error}`)
        start()
      }
      return out
    },
  }
}

const players = new Map<string, ReturnType<typeof player>>()
const once = (name: string, wasm: () => Uint8Array) => players.get(name) ?? players.set(name, player(name, wasm())).get(name)!
const base = dist(`levels/${fileOf(BASE)}`)
/** The player of a level as a page makes it, and the finished build to compare it with. */
const pair = (build: string, folder: string) => {
  const level = levelOf(build)
  return level ? ([once(`${folder}/${build}`, () => dist(`${folder}/${build}.wasm`)), once(level, () => (level === BASE ? base : apply(base, dist(`levels/${fileOf(level)}`))))] as const) : undefined
}

const args = process.argv.slice(2)
const every = args.includes('--every') ? Number(args.splice(args.indexOf('--every'), 2)[1]) : 1
const files = args.flatMap((folder) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => /\.(json|lottie|riv)$/.test(name)).sort().map((name) => join(folder, name))).filter((_, i) => i % every === 0)
const [lottie, rive] = ['precompile.wasm', 'rive-compile.wasm'].map((name) => new WebAssembly.Module(dist(name) as BufferSource)) as [WebAssembly.Module, WebAssembly.Module]
const counts: Record<string, [files: number, frames: number]> = {}
let [wrong, skipped] = [0, 0]

async function check(file: string) {
  const source = readFileSync(file)
  const riv = file.endsWith('.riv')
  const made = riv ? convertRiv(source, { film: true, format: FORMAT }, rive) : await convertHere(source, { film: true, slots: true, format: FORMAT }, lottie)
  const all: [Film, string, string, boolean][] = []
  if (made.film) all.push([made.film, buildFor(made.film.facts), 'compiled', false])
  if (made.riv?.program) all.push([made.riv.program, rivPlayer([made.riv], [undefined]).build, 'riv', made.riv.acts])
  if (!all.length) skipped++
  for (const [film, build, folder, acts] of all) {
    const both = pair(build, folder)
    if (!both) continue
    const [whole, level] = both
    const data = new Uint8Array(film.data)
    const [a, b] = [whole.play(data, acts), level.play(data, acts)]
    const at = a.findIndex((it, i) => (typeof it === 'string' ? it !== b[i] : Buffer.compare(it, b[i] as Buffer) !== 0))
    const count = (counts[level.name] ??= [0, 0])
    count[0]++
    count[1] += a.filter((it) => typeof it !== 'string').length
    if (at < 0 && a.length === b.length) continue
    wrong++
    console.log(`${file}: ${level.name} differs from ${whole.name} at step ${at}: ${typeof a[at] === 'string' ? `${a[at]} / ${b[at]}` : 'other pixels'}`)
  }
}

// What can't be compiled says why in an Error of its own. Anything else is a fault of this check.
for (const file of files) await check(file).catch((error) => (error?.constructor === Error ? skipped++ : (wrong++, console.log(`${file}: ${error}`))))
for (const [name, [count, frames]] of Object.entries(counts)) console.log(`${name.padEnd(14)} ${String(count).padStart(5)} files, ${String(frames).padStart(6)} frames`)
console.log(`${files.length} files, ${skipped} that are not compiled, ${wrong} differ`)
if (wrong) process.exit(1)
