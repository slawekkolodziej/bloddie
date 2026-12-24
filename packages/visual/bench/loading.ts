import type { CorpusFile, Size } from "../src/corpus.ts"
import type { StaticServer } from "../src/server.ts"
import { type BenchBrowser, type Browsers, mainThreadSeconds } from "./browser.ts"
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

const ROUNDS = 7
const LIMIT_MS = 30_000
const PLAYER_FILES = /^\/(npm|player)\//

/** Players take turns, and the best of each counts; see frames.ts. */
export async function loadCosts(browsers: Browsers, server: StaticServer, file: CorpusFile, size: Size, names: string[], throttle: number): Promise<Record<string, LoadCost>> {
  const best: Record<string, LoadCost> = {}
  for (let round = 0; round < ROUNDS; round++) {
    for (const name of ["idle", ...names]) {
      if (best[name]?.error) continue
      try {
        const cost = await browsers.limited(LIMIT_MS, (b) => loadOnce(b, server, file, size, name, throttle))
        const known = best[name] ?? cost
        const least = (key: "firstFrame" | "mainThread" | "blocking") => Math.min(known[key], cost[key])
        best[name] = { ...cost, firstFrame: least("firstFrame"), mainThread: least("mainThread"), blocking: least("blocking") }
      } catch (e) {
        best[name] = { kilobytes: NaN, requests: NaN, firstFrame: NaN, mainThread: NaN, blocking: NaN, error: (e as Error).message.split("\n")[0] }
      }
    }
  }
  const { idle, ...costs } = best
  for (const cost of Object.values(costs)) cost.mainThread = Math.max(0, cost.mainThread - idle.mainThread)
  return costs
}

/** A new context each time, so nothing comes from a cache. */
async function loadOnce(b: BenchBrowser, server: StaticServer, file: CorpusFile, size: Size, name: string, throttle: number): Promise<LoadCost> {
  const context = await b.browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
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
      { name, url: "/animation.json", w: size.w, h: size.h, rate: file.rate, first: file.inPoint },
    )
    const mainThread = (await mainThreadSeconds(session)) * 1000
    const files = [...server.sent].filter(([path]) => PLAYER_FILES.test(path))
    return { ...result, mainThread, kilobytes: files.reduce((sum, [, n]) => sum + n, 0) / 1024, requests: files.length }
  } finally {
    context.close().catch(() => {})
  }
}
