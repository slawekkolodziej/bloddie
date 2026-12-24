import { type ChildProcess, spawn } from "node:child_process"
import { readdirSync, readFileSync } from "node:fs"
import { type Browser, type CDPSession, chromium } from "playwright"

/** By default Playwright's Chromium draws in software. These make it use the GPU, on Linux with Vulkan. */
const GPU = ["--ignore-gpu-blocklist", "--ozone-platform=x11", "--use-angle=vulkan", "--enable-features=Vulkan,VulkanFromANGLE"]

export interface BenchBrowser {
  browser: Browser
  gpu: GpuStatus
  /** CPU seconds used so far by every process of the browser. */
  cpuSeconds(): Promise<number>
  /** Ends it even if it no longer answers. */
  kill(): void
}

export interface GpuStatus {
  accelerated: boolean
  renderer: string
  canvas: string
  rasterization: string
  webgl: string
}

/** Headed on a virtual display, because headless Chromium doesn't get the GPU. */
export async function openBrowser({ software }: { software: boolean }): Promise<BenchBrowser> {
  const display = software ? undefined : await virtualDisplay()
  const browser = await chromium.launch({
    headless: software,
    args: [...(software ? [] : GPU), "--disable-background-timer-throttling"],
    env: { ...process.env, ...(display && { DISPLAY: display.name }) } as Record<string, string>,
  })
  const session = await browser.newBrowserCDPSession()
  const { processInfo } = await session.send("SystemInfo.getProcessInfo")
  const main = processInfo.find((p) => p.type === "browser")!.id
  return {
    browser,
    gpu: await gpuStatus(browser),
    async cpuSeconds() {
      const { processInfo } = await session.send("SystemInfo.getProcessInfo")
      return processInfo.reduce((sum, p) => sum + processCpuSeconds(p.id), 0)
    },
    kill() {
      try {
        process.kill(main, "SIGKILL")
      } catch {
        // It crashed by itself.
      }
      display?.process.kill()
    },
  }
}

/** Hands out one browser, and a new one after a job that failed to end in time. */
export class Browsers {
  #current?: BenchBrowser
  #options: { software: boolean }

  constructor(options: { software: boolean }) {
    this.#options = options
  }

  async get(): Promise<BenchBrowser> {
    if (!this.#current?.browser.isConnected()) {
      this.kill()
      this.#current = await within(60_000, openBrowser(this.#options))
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
  const feature = (name: string) => new RegExp(`${name}:\\s*([^\\n*]+)`).exec(text)?.[1].trim() ?? "unknown"
  const renderer = /GL_RENDERER\s*:?\s*([^\n]+)/.exec(text)?.[1].trim() ?? "unknown"
  const status = { renderer, canvas: feature("Canvas"), rasterization: feature("Rasterization"), webgl: feature("WebGL") }
  const hardware = [status.canvas, status.rasterization, status.webgl].every((s) => s.startsWith("Hardware accelerated"))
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

function virtualDisplay(): Promise<{ name: string; process: ChildProcess }> {
  return new Promise((resolve, reject) => {
    const child = spawn("Xvfb", ["-displayfd", "1", "-screen", "0", "1600x1400x24"], { stdio: ["ignore", "pipe", "ignore"] })
    child.on("error", () => reject(new Error("Xvfb is missing; install it or pass --software")))
    child.stdout.once("data", (d) => resolve({ name: `:${String(d).trim()}`, process: child }))
  })
}

export async function mainThreadSeconds(session: CDPSession): Promise<number> {
  const { metrics } = await session.send("Performance.getMetrics")
  return metrics.find((m) => m.name === "TaskDuration")!.value
}
