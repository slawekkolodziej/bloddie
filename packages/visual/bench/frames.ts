import { join } from "node:path"
import type { Page } from "playwright"
import type { CorpusFile, Size } from "../src/corpus.ts"
import { RENDERERS, rendering } from "../src/oracles.ts"
import { ensureDir, OUT } from "../src/paths.ts"
import { type ScoreJob, scoreAll } from "../src/score.ts"
import type { BenchBrowser, Browsers } from "./browser.ts"
import type { Drawing, Subject } from "./players.ts"

export interface FrameCost {
  /** Mean milliseconds of script per frame, drawing as fast as it goes. */
  script: number
  /** CPU milliseconds per frame of all browser processes at 60 frames per second, less an idle page's. */
  cpu: number
  /** Clearly wrong pixels in a middle frame against the closest oracle, in percent. */
  wrong?: number
  error?: string
}

/** Other work on the machine only ever adds time, so the best of these is the closest to the truth. */
const ROUNDS = 3
/** Frames in a row, as in playback, at even distances, because many files begin or end with a quiet part. */
const STRETCHES = 5
const STRETCH = 15
const LAP = 60
/** For one player and file, page load included. */
const LIMIT_MS = 30_000

type Measured = { script: number; cpu: number }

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
        const m = await browsers.limited(LIMIT_MS, (b) => measure(b, origin, file, size, name, round === 0 ? middle : undefined))
        const known = best.get(name) ?? m
        best.set(name, { script: Math.min(known.script, m.script), cpu: Math.min(known.cpu, m.cpu) })
      } catch (e) {
        errors.set(name, (e as Error).message.split("\n")[0])
      }
    }
  }
  const wrong = await compare(names.filter((n) => best.has(n)), file, size, middle)
  const idle = best.get("idle")?.cpu ?? 0
  return Object.fromEntries(
    names.map((name): [string, FrameCost] => {
      const m = best.get(name)
      if (!m || errors.has(name)) return [name, { script: NaN, cpu: NaN, error: errors.get(name) ?? "not measured" }]
      return [name, { script: m.script, cpu: Math.max(0, m.cpu - idle), wrong: wrong[name] }]
    }),
  )
}

const shotOf = (name: string, file: CorpusFile) => join(OUT, "bench", `${name.replaceAll(" ", "-")}-${file.hash}.png`)

async function compare(names: string[], file: CorpusFile, size: Size, frame: number): Promise<Record<string, number>> {
  const references = Object.values(RENDERERS).flatMap((r) => {
    const drawn = rendering(r, file, size)
    return drawn?.status === "ok" ? [drawn.image(frame)] : []
  })
  if (!references.length) return {}
  const jobs = names.map((name): ScoreJob => ({ images: [shotOf(name, file), ...references] }))
  const scores = await scoreAll(jobs, () => size.w * size.h, 1)
  return Object.fromEntries(names.map((name, i) => [name, Math.min(...scores[i].pairs.filter((p) => p.a === 0).map((p) => p.wrong))]))
}

/** Every measurement gets a page of its own, so no player inherits another's heap or caches. */
async function measure(b: BenchBrowser, origin: string, file: CorpusFile, size: Size, name: string, shot: number | undefined): Promise<Measured> {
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
      { name, url: "/animation.json", w: size.w, h: size.h, first: file.inPoint },
    )
    await page.evaluate(drawLap, { length: file.length, count: LAP })
    const script = await page.evaluate(drawLap, { length: file.length, count: LAP })
    const cpu = await presentedCpu(b, page, file.length)
    if (shot !== undefined && name !== "idle") {
      await page.evaluate((frame) => (window as any).drawing.draw(frame), shot - Math.round(file.inPoint))
      ensureDir(join(OUT, "bench"))
      await page.screenshot({ path: shotOf(name, file), omitBackground: true, clip: { x: 0, y: 0, width: size.w, height: size.h } })
    }
    return { script, cpu }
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

async function presentedCpu(b: BenchBrowser, page: Page, length: number): Promise<number> {
  const before = await b.cpuSeconds()
  await page.evaluate(
    async ({ stretches, stretch, length }) => {
      const { drawing } = window as unknown as { drawing: Drawing }
      const frames = Math.max(1, Math.floor(length))
      for (let s = 0; s < stretches; s++) {
        const start = Math.floor((s * frames) / stretches)
        for (let i = 0; i < stretch; i++) {
          await new Promise(requestAnimationFrame)
          await drawing.draw((start + i) % frames)
        }
      }
    },
    { stretches: STRETCHES, stretch: STRETCH, length },
  )
  return (((await b.cpuSeconds()) - before) * 1000) / (STRETCHES * STRETCH)
}
