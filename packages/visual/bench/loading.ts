import type { CorpusFile, Size } from "../src/corpus.ts"
import type { StaticServer } from "../src/server.ts"
import { type BenchBrowser, mainThreadSeconds } from "./browser.ts"
import type { Subject } from "./players.ts"

export interface LoadCost {
  /** Gzipped kilobytes of the player: scripts and wasm, not the animation. */
  kilobytes: number
  requests: number
  /** Milliseconds from navigation until the first frame is drawn. */
  firstFrame: number
  /** Milliseconds the main thread was busy until then, less a page without a player. */
  mainThread: number
  /** The part of every main-thread task beyond 50 ms, added up: what a user would feel. */
  blocking: number
  error?: string
}

const RUNS = 5
const PLAYER_FILES = /^\/(npm|player)\//

export async function loadCosts(b: BenchBrowser, server: StaticServer, file: CorpusFile, size: Size, names: string[], throttle: number): Promise<Record<string, LoadCost>> {
  const costs: Record<string, LoadCost> = {}
  const idle = await medianLoad(b, server, file, size, "idle", throttle)
  for (const name of names) {
    try {
      const cost = await medianLoad(b, server, file, size, name, throttle)
      costs[name] = { ...cost, mainThread: Math.max(0, cost.mainThread - idle.mainThread) }
    } catch (e) {
      costs[name] = { kilobytes: NaN, requests: NaN, firstFrame: NaN, mainThread: NaN, blocking: NaN, error: (e as Error).message.split("\n")[0] }
    }
  }
  return costs
}

async function medianLoad(...args: Parameters<typeof loadOnce>): Promise<LoadCost> {
  const runs: LoadCost[] = []
  for (let i = 0; i < RUNS; i++) runs.push(await loadOnce(...args))
  const median = (key: "firstFrame" | "mainThread" | "blocking") => runs.map((r) => r[key]).sort((a, b) => a - b)[RUNS >> 1]
  return { ...runs[0], firstFrame: median("firstFrame"), mainThread: median("mainThread"), blocking: median("blocking") }
}

/** A new context each time, so nothing comes from a cache. */
async function loadOnce(b: BenchBrowser, server: StaticServer, file: CorpusFile, size: Size, name: string, throttle: number): Promise<LoadCost> {
  const context = await b.browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  page.setDefaultTimeout(60_000)
  try {
    const session = await context.newCDPSession(page)
    await session.send("Performance.enable")
    await session.send("Emulation.setCPUThrottlingRate", { rate: throttle })
    server.sent.clear()
    await page.goto(`${server.origin}/loading`)
    const result = await page.evaluate(
      async ({ name, ...subject }) => {
        const { players } = await import("/bench/players.ts" as string)
        const drawing = await players[name]({ ...subject, stage: document.getElementById("stage")! } satisfies Subject)
        await drawing.draw(0)
        await new Promise(requestAnimationFrame)
        const firstFrame = performance.now()
        // Long tasks are reported late.
        await new Promise((resolve) => setTimeout(resolve, 300))
        return { firstFrame, blocking: (window as any).longTasks.reduce((sum: number, ms: number) => sum + ms - 50, 0) }
      },
      { name, url: `/corpus/${file.path.split("/").map(encodeURIComponent).join("/")}`, w: size.w, h: size.h, first: file.inPoint },
    )
    const mainThread = (await mainThreadSeconds(session)) * 1000
    const files = [...server.sent].filter(([path]) => PLAYER_FILES.test(path))
    return { ...result, mainThread, kilobytes: files.reduce((sum, [, n]) => sum + n, 0) / 1024, requests: files.length }
  } finally {
    await context.close()
  }
}
