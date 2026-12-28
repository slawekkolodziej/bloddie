import { type ChildProcess, spawn } from "node:child_process"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { type Browser, type CDPSession, chromium } from "playwright"

/**
 * What the browser shows its frames on. That decides what presenting costs, and thus who wins.
 *
 * - `headless`: nothing, but it composites on the GPU like a desktop, at the same cost.
 * - `xvfb`: an X server without a GPU. After every frame the changed rectangle is read back and copied by the CPU,
 *   5 ms for a million pixels, whoever drew them. No desktop does that.
 * - `software`: no GPU at all.
 */
export const MODES = ["headless", "xvfb", "software"] as const
export type Mode = (typeof MODES)[number]

/** By default Playwright's Chromium draws in software. These make it use the GPU on Linux. */
const FLAGS: Record<Mode, string[]> = {
  // Not with Vulkan and --disable-vulkan-surface, as one often reads: then the CPU composites, which chrome://gpu
  // does say, and a WebGL canvas costs several times as much.
  headless: ["--ignore-gpu-blocklist", "--enable-gpu", "--use-gl=angle", "--use-angle=gl-egl"],
  xvfb: ["--ignore-gpu-blocklist", "--ozone-platform=x11", "--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE"],
  software: [],
}

interface Display {
  env: Record<string, string>
  kill(): void
}

export interface BenchBrowser {
  browser: Browser
  gpu: GpuStatus
  /** Seconds that every process of the browser has kept a CPU and the GPU busy so far. */
  busy(): Promise<Busy>
  /** Ends it even if it no longer answers. */
  kill(): void
}

export interface Busy {
  cpu: number
  gpu: number
}

export interface GpuStatus {
  accelerated: boolean
  renderer: string
  canvas: string
  compositing: string
  rasterization: string
  webgl: string
}

export async function openBrowser(mode: Mode): Promise<BenchBrowser> {
  const display = mode === "xvfb" ? await virtualDisplay() : undefined
  const browser = await chromium.launch({
    headless: !display,
    // The whole browser without a window. The default is a small one that never uses the GPU.
    ...(mode === "headless" && { channel: "chromium" }),
    args: [...FLAGS[mode], "--disable-background-timer-throttling"],
    env: { ...process.env, ...display?.env } as Record<string, string>,
  })
  const session = await browser.newBrowserCDPSession()
  const { processInfo } = await session.send("SystemInfo.getProcessInfo")
  const main = processInfo.find((p) => p.type === "browser")!.id
  return {
    browser,
    gpu: await gpuStatus(browser),
    async busy() {
      const { processInfo } = await session.send("SystemInfo.getProcessInfo")
      const sum = (seconds: (pid: number) => number) => processInfo.reduce((total, p) => total + seconds(p.id), 0)
      return { cpu: sum(processCpuSeconds), gpu: sum(processGpuSeconds) }
    },
    kill() {
      try {
        process.kill(main, "SIGKILL")
      } catch {
        // It crashed by itself.
      }
      display?.kill()
    },
  }
}

/** Hands out one browser, and a new one after a job that failed to end in time. */
export class Browsers {
  #current?: BenchBrowser
  readonly mode: Mode

  constructor(mode: Mode) {
    this.mode = mode
  }

  async get(): Promise<BenchBrowser> {
    if (!this.#current?.browser.isConnected()) {
      this.kill()
      this.#current = await within(60_000, openBrowser(this.mode))
    }
    return this.#current!
  }

  /** Playwright has no time limit on what runs in a page, and a player may never answer. */
  async limited<T>(ms: number, run: (b: BenchBrowser) => Promise<T>): Promise<T> {
    const b = await this.get()
    try {
      return await within(ms, run(b))
    } catch (e) {
      if (e instanceof TimeLimit) this.kill()
      throw e
    }
  }

  kill(): void {
    this.#current?.kill()
    this.#current = undefined
  }
}

class TimeLimit extends Error {}

async function within<T>(ms: number, job: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const limit = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new TimeLimit(`no answer in ${ms / 1000} s`)), ms)))
  // If the limit wins, the job still fails later, when its browser is gone.
  job.catch(() => {})
  return await Promise.race([job, limit]).finally(() => clearTimeout(timer))
}

/** Read from chrome://gpu, which knows what's really in use, not what was asked for. */
async function gpuStatus(browser: Browser): Promise<GpuStatus> {
  const page = await browser.newPage()
  await page.goto("chrome://gpu")
  await page.waitForTimeout(1500)
  const text = await page.evaluate(() => {
    const read = (node: Node): string =>
      (node instanceof Element && node.shadowRoot ? read(node.shadowRoot) : "") +
      [...node.childNodes].map((n) => (n instanceof Text ? n.data : read(n))).join("\n")
    return read(document.body)
  })
  await page.close()
  const feature = (name: string) => new RegExp(`${name}:\\s*([^\\n*]+)`).exec(text)?.[1]!.trim() ?? "unknown"
  const renderer = /GL_RENDERER\s*:?\s*([^\n]+)/.exec(text)?.[1]!.trim() ?? "unknown"
  const status = { renderer, canvas: feature("Canvas"), compositing: feature("Compositing"), rasterization: feature("Rasterization"), webgl: feature("WebGL") }
  const hardware = [status.canvas, status.compositing, status.rasterization, status.webgl].every((s) => s.startsWith("Hardware accelerated"))
  return { ...status, accelerated: hardware && !/swiftshader|llvmpipe/i.test(renderer) }
}

/** Chromium's own figure moves in steps of 10 ms. The kernel's scheduler counts nanoseconds. */
function processCpuSeconds(pid: number): number {
  let nanoseconds = 0
  for (const thread of readdirSync(`/proc/${pid}/task`)) {
    try {
      nanoseconds += Number(readFileSync(`/proc/${pid}/task/${thread}/schedstat`, "utf8").split(" ")[0])
    } catch {
      // The thread ended in between.
    }
  }
  return nanoseconds / 1e9
}

/** As the graphics driver counts it, for each of its clients in nanoseconds. 0 with drivers that don't. */
function processGpuSeconds(pid: number): number {
  const clients = new Map<string, number>()
  const folder = `/proc/${pid}/fdinfo`
  for (const file of readdirSync(folder)) {
    try {
      const text = readFileSync(join(folder, file), "utf8")
      const client = /^drm-client-id:\s*(\d+)/m.exec(text)?.[1]
      const engines = [...text.matchAll(/^drm-engine-(?!capacity)[\w-]+:\s*(\d+) ns/gm)]
      if (client) clients.set(client, engines.reduce((sum, [, ns]) => sum + Number(ns), 0))
    } catch {
      // Closed in between.
    }
  }
  return [...clients.values()].reduce((sum, ns) => sum + ns, 0) / 1e9
}

function virtualDisplay(): Promise<Display> {
  return new Promise((resolve, reject) => {
    const child: ChildProcess = spawn("Xvfb", ["-displayfd", "1", "-screen", "0", "1600x1400x24"], { stdio: ["ignore", "pipe", "ignore"] })
    child.on("error", () => reject(new Error("Xvfb is missing; install it or pass --mode headless")))
    child.stdout!.once("data", (d) => resolve({ env: { DISPLAY: `:${String(d).trim()}` }, kill: () => child.kill() }))
  })
}

export async function mainThreadSeconds(session: CDPSession): Promise<number> {
  const { metrics } = await session.send("Performance.getMetrics")
  return metrics.find((m) => m.name === "TaskDuration")!.value
}
