import { join } from "node:path"
import type { Page } from "playwright"
import type { CorpusFile, Size } from "../src/corpus.ts"
import { RENDERERS, rendering } from "../src/oracles.ts"
import { ensureDir, OUT } from "../src/paths.ts"
import { type ScoreJob, scoreAll } from "../src/score.ts"
import type { BenchBrowser } from "./browser.ts"
import type { Drawing, Subject } from "./players.ts"

export interface FrameCost {
  /** Median milliseconds of script per frame, drawing as fast as it goes. */
  script: number
  p95: number
  /** CPU milliseconds per frame of all browser processes at 60 frames per second, less an idle page's. */
  cpu: number
  /** Clearly wrong pixels in a middle frame against the closest oracle, in percent. */
  wrong?: number
  error?: string
}

const PRESENTED = 120
const LAP = 90

export async function frameCosts(b: BenchBrowser, origin: string, file: CorpusFile, size: Size, names: string[]): Promise<Record<string, FrameCost>> {
  const costs: Record<string, FrameCost> = {}
  const shots: { name: string; job: ScoreJob }[] = []
  const middle = file.shot.frames[Math.floor(file.shot.frames.length / 2)]
  const references = Object.values(RENDERERS).flatMap((r) => {
    const drawn = rendering(r, file, size)
    return drawn?.status === "ok" ? [drawn.image(middle)] : []
  })
  const idle = await onPage(b, origin, file, size, "idle", (page) => presentedCpu(b, page, 1))
  for (const name of names) {
    try {
      costs[name] = await onPage(b, origin, file, size, name, async (page, length) => {
        await page.evaluate(drawLap, { length, count: LAP })
        const lap = await page.evaluate(drawLap, { length, count: LAP })
        const cpu = await presentedCpu(b, page, length)
        await page.evaluate((frame) => (window as any).drawing.draw(frame), middle - Math.round(file.inPoint))
        const image = join(ensureDir(join(OUT, "bench")), `${name.replaceAll(" ", "-")}-${file.hash}.png`)
        await page.screenshot({ path: image, omitBackground: true, clip: { x: 0, y: 0, width: size.w, height: size.h } })
        if (references.length) shots.push({ name, job: { images: [image, ...references] } })
        return { ...lap, cpu: Math.max(0, cpu - idle) }
      })
    } catch (e) {
      costs[name] = { script: NaN, p95: NaN, cpu: NaN, error: (e as Error).message.split("\n")[0] }
    }
  }
  const scores = await scoreAll(shots.map((s) => s.job), () => size.w * size.h, 1)
  shots.forEach((s, i) => (costs[s.name].wrong = Math.min(...scores[i].pairs.filter((p) => p.a === 0).map((p) => p.wrong))))
  return costs
}

/** Every measurement gets a page of its own, so no player inherits another's heap or caches. */
async function onPage<T>(b: BenchBrowser, origin: string, file: CorpusFile, size: Size, name: string, run: (page: Page, length: number) => Promise<T>): Promise<T> {
  const page = await b.browser.newPage({ viewport: { width: Math.max(size.w, 200), height: Math.max(size.h, 200) }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(60_000)
  try {
    await page.goto(`${origin}/frames`)
    await page.evaluate(
      async ({ name, ...subject }) => {
        const { players } = await import("/bench/players.ts" as string)
        const drawing: Drawing = await players[name]({ ...subject, stage: document.getElementById("stage")! } satisfies Subject)
        await drawing.draw(0)
        Object.assign(window, { drawing })
      },
      { name, url: `/corpus/${file.path.split("/").map(encodeURIComponent).join("/")}`, w: size.w, h: size.h, first: file.inPoint },
    )
    return await run(page, file.length)
  } finally {
    await page.close()
  }
}

/** Runs in the page: one lap over the whole file in even steps, with nothing presented in between. */
async function drawLap({ length, count }: { length: number; count: number }): Promise<{ script: number; p95: number }> {
  const { drawing } = window as unknown as { drawing: Drawing }
  const times: number[] = []
  const steps = Math.min(count, Math.max(2, Math.floor(length)))
  for (let i = 0; i < steps; i++) {
    const start = performance.now()
    await drawing.draw(Math.floor((i * length) / steps))
    times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  return { script: times[steps >> 1], p95: times[Math.floor((steps - 1) * 0.95)] }
}

async function presentedCpu(b: BenchBrowser, page: Page, length: number): Promise<number> {
  const before = await b.cpuSeconds()
  await page.evaluate(
    async ({ count, length }) => {
      const { drawing } = window as unknown as { drawing: Drawing }
      for (let i = 0; i < count; i++) {
        await new Promise(requestAnimationFrame)
        await drawing.draw(i % Math.max(1, Math.floor(length)))
      }
    },
    { count: PRESENTED, length },
  )
  return ((await b.cpuSeconds()) - before) * 1000 / PRESENTED
}
