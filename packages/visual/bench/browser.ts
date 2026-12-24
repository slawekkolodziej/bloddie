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
  close(): Promise<void>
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
  return {
    browser,
    gpu: await gpuStatus(browser),
    async cpuSeconds() {
      const { processInfo } = await session.send("SystemInfo.getProcessInfo")
      return processInfo.reduce((sum, p) => sum + processCpuSeconds(p.id), 0)
    },
    async close() {
      await browser.close()
      display?.process.kill()
    },
  }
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
