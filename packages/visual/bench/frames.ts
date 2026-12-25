import { join } from "node:path"
import type { Page } from "playwright"
import type { CorpusFile, Size } from "../src/corpus.ts"
import { RENDERERS, rendering } from "../src/oracles.ts"
import { ensureDir, OUT } from "../src/paths.ts"
import { type ScoreJob, scoreAll } from "../src/score.ts"
import type { BenchBrowser, Browsers, Busy, Mode } from "./browser.ts"
import type { Drawing, Subject } from "./players.ts"

export interface FrameCost {
  /** Mean milliseconds of script per frame, drawing as fast as it goes. */
  script: number
  /** CPU milliseconds per frame of all browser processes at 60 frames per second, less an idle page's. */
  cpu: number
  /** The same for the GPU. */
  gpu: number
  /** `cpu` of every round, best first. If the first two are far apart, something disturbed them, and the best may still be too high. */
  rounds?: number[]
  /** Clearly wrong pixels in a middle frame against the closest oracle of another make, in percent. */
  wrong?: number
  /** For a player with a worker: how often it woke up and how often it showed something new, per frame asked for. */
  woken?: number
  shown?: number
  error?: string
}

/** Other work on the machine only ever adds time, so the best of these is the closest to the truth. */
const ROUNDS = 3
/** Frames in a row, as in playback, at even distances, because many files begin or end with a quiet part. */
const STRETCHES = 5
const STRETCH = 15
const LAP = 60
/** Until everything is decoded and compiled, playing gets cheaper from one time to the next. */
const WARM_UPS = 6
const WARM = 0.9
/** For one player and file, page load included. */
const LIMIT_MS = 30_000

type Measured = Busy & { script: number; rounds?: number[]; woken?: number; shown?: number }

/** Players take turns, so that a busy minute hits all of them and not one. */
export async function frameCosts(browsers: Browsers, origin: string, file: CorpusFile, size: Size, names: string[]): Promise<Record<string, FrameCost>> {
  const middle = file.shot.frames[Math.floor(file.shot.frames.length / 2)]
  const best = new Map<string, Measured>()
  const errors = new Map<string, string>()
  const order = ["idle", ...names]
  for (let round = 0; round < ROUNDS; round++) {
    for (const name of [...order.slice(round), ...order.slice(0, round)]) {
      if (errors.has(name)) continue
      try {
        const m = await browsers.limited(LIMIT_MS, (b) => measure(b, browsers.mode, origin, file, size, name, round === 0 ? middle : undefined))
        const known = best.get(name) ?? m
        best.set(name, { rounds: [...(known.rounds ?? []), m.cpu], script: Math.min(known.script, m.script), cpu: Math.min(known.cpu, m.cpu), gpu: Math.min(known.gpu, m.gpu), woken: m.woken, shown: m.shown })
      } catch (e) {
        errors.set(name, (e as Error).message.split("\n")[0])
      }
    }
  }
  const wrong = await compare(browsers.mode, names.filter((n) => best.has(n)), file, size, middle)
  const idle = best.get("idle") ?? { cpu: 0, gpu: 0 }
  return Object.fromEntries(
    names.map((name): [string, FrameCost] => {
      const m = best.get(name)
      if (!m || errors.has(name)) return [name, { script: NaN, cpu: NaN, gpu: NaN, error: errors.get(name) ?? "not measured" }]
      return [name, { script: m.script, cpu: Math.max(0, m.cpu - idle.cpu), gpu: Math.max(0, m.gpu - idle.gpu), rounds: m.rounds?.map((cpu) => cpu - idle.cpu).sort((a, b) => a - b), wrong: wrong[name], woken: m.woken, shown: m.shown }]
    }),
  )
}

const shotOf = (mode: Mode, name: string, file: CorpusFile) => join(OUT, "bench", mode, `${name.replaceAll(" ", "-")}-${file.hash}.png`)

async function compare(mode: Mode, names: string[], file: CorpusFile, size: Size, frame: number): Promise<Record<string, number>> {
  // A player always agrees with itself, also where it draws half a picture.
  const own = (player: string, oracle: string) => player === oracle.replace("lottie-", "lottie-web ") || player.split(" ")[0] === oracle
  const jobs = names.flatMap((name): (ScoreJob & { name: string })[] => {
    const references = Object.values(RENDERERS).flatMap((r) => {
      const drawn = own(name, r.name) ? undefined : rendering(r, file, size)
      return drawn?.status === "ok" ? [drawn.image(frame)] : []
    })
    return references.length ? [{ name, images: [shotOf(mode, name, file), ...references] }] : []
  })
  const scores = await scoreAll(jobs, () => size.w * size.h, 1)
  return Object.fromEntries(jobs.map(({ name }, i) => [name, Math.min(...scores[i].pairs.filter((p) => p.a === 0).map((p) => p.wrong))]))
}

/** Every measurement gets a page of its own, so no player inherits another's heap or caches. */
async function measure(b: BenchBrowser, mode: Mode, origin: string, file: CorpusFile, size: Size, name: string, shot: number | undefined): Promise<Measured> {
  const page = await b.browser.newPage({ viewport: { width: Math.max(size.w, 200), height: Math.max(size.h, 200) }, deviceScaleFactor: 1 })
  try {
    await page.goto(`${origin}/frames`)
    await page.evaluate(
      async ({ name, ...subject }) => {
        const { players } = await import("/bench/players.ts" as string)
        const drawing: Drawing = await players[name]({ ...subject, stage: document.getElementById("stage")! } satisfies Subject)
        await drawing.draw(0)
        Object.assign(window, { drawing })
      },
      { name, url: "/animation.json", w: size.w, h: size.h, rate: file.rate, first: file.inPoint },
    )
    await page.evaluate(drawLap, { length: file.length, count: LAP })
    const script = await page.evaluate(drawLap, { length: file.length, count: LAP })
    const settle = () => page.evaluate(() => (window as any).drawing.settle?.() as Promise<{ wakeups: number; renders: number }> | undefined)
    let last = Infinity
    for (let i = 0; i < WARM_UPS; i++) {
      const { cpu } = await present(b, page, file.length)
      if (cpu > last * WARM) break
      last = cpu
    }
    const before = await settle()
    const busy = await present(b, page, file.length)
    const after = await settle()
    const count = STRETCHES * STRETCH
    const did = before && after && { woken: (after.wakeups - before.wakeups) / count, shown: (after.renders - before.renders) / count }
    if (shot !== undefined && name !== "idle") {
      await page.evaluate((frame) => (window as any).drawing.draw(frame), shot - Math.round(file.inPoint))
      await settle()
      ensureDir(join(OUT, "bench", mode))
      await page.screenshot({ path: shotOf(mode, name, file), omitBackground: true, clip: { x: 0, y: 0, width: size.w, height: size.h } })
    }
    return { script, ...busy, ...did }
  } finally {
    // Not awaited: a page that hangs would hang this too, and the time limit is already over then.
    page.close().catch(() => {})
  }
}

/** Runs in the page: one lap over the whole file in even steps, with nothing presented in between. */
async function drawLap({ length, count }: { length: number; count: number }): Promise<number> {
  const { drawing } = window as unknown as { drawing: Drawing }
  const start = performance.now()
  for (let i = 0; i < count; i++) await drawing.draw(Math.floor((i * length) / count))
  return (performance.now() - start) / count
}

/** Milliseconds per frame, shown one by one. */
async function present(b: BenchBrowser, page: Page, length: number): Promise<Busy> {
  const before = await b.busy()
  await page.evaluate(
    async ({ stretches, stretch, length }) => {
      const { drawing } = window as unknown as { drawing: Drawing }
      const frames = Math.max(1, Math.floor(length))
      for (let s = 0; s < stretches; s++) {
        const start = Math.floor((s * frames) / stretches)
        if (drawing.play) {
          await drawing.play(start, stretch)
          continue
        }
        for (let i = 0; i < stretch; i++) {
          await new Promise(requestAnimationFrame)
          await drawing.draw((start + i) % frames)
        }
      }
    },
    { stretches: STRETCHES, stretch: STRETCH, length },
  )
  const after = await b.busy()
  const perFrame = (seconds: number) => (seconds * 1000) / (STRETCHES * STRETCH)
  return { cpu: perFrame(after.cpu - before.cpu), gpu: perFrame(after.gpu - before.gpu) }
}
