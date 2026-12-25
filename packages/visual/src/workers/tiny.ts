/** Compiles a file with blood/flat and draws it with packages/tiny in Chromium, the way its worker does. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { compile } from "../../../tiny/compile.ts"
import { buildFor } from "../../../tiny/parts.ts"
import playwright, { type Browser } from "playwright"
import type { RenderJob, RenderResult } from "../oracles.ts"
import { CORPUS, ensureDir, ROOT } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { serveStatic } from "../server.ts"

const dist = process.env.TINY_DIST ?? join(ROOT, "packages/tiny/dist")
/** `draw` for a 2D canvas or `raster` for blood/tiny. */
const backend = process.env.TINY_BACKEND ?? "draw"
/** Which browser draws. */
const kind = (process.env.TINY_BROWSER || "chromium") as "chromium" | "firefox" | "webkit"
const tmp = mkdtempSync(join(tmpdir(), "bloddie-tiny."))
const server = await serveStatic({ "/dist/": dist, "/file/": tmp }, { "/": "<!doctype html>" })
let browser: Browser | undefined

serveJobs<RenderJob, RenderResult>(async ({ path, size, frames, outDir }) => {
  const { data, facts } = await compile(join(CORPUS, path)).catch((e: Error) => { throw new Error(`does not fit: ${e.message}`) })
  writeFileSync(join(tmp, "a.fl"), data)
  browser ??= await playwright[kind].launch()
  const page = await browser.newPage()
  try {
    await page.goto(server.origin)
    const pngs = await page.evaluate(drawFrames, { size, frames, backend, build: buildFor(facts) })
    ensureDir(outDir)
    frames.forEach((f, i) => writeFileSync(join(outDir, `${f}.png`), Buffer.from(pngs[i]!, "base64")))
  } catch (e) {
    if (!browser.isConnected()) throw new Fatal("browser went away")
    throw e
  } finally {
    await page.close()
  }
  return { warnings: [] }
})

async function drawFrames({ size, frames, backend, build }: { size: { w: number; h: number }; frames: number[]; backend: string; build: string }): Promise<string[]> {
  Object.assign(self, { TINY_WASM: `/dist/tiny.${build}.wasm` })
  const { read, ready } = await import(`/dist/${backend}.js`)
  await ready
  const bytes = new Uint8Array(await (await fetch("/file/a.fl")).arrayBuffer())
  const scene = read(bytes)
  await scene.images
  const c = new OffscreenCanvas(size.w, size.h).getContext("2d", { willReadFrequently: true })!
  const k = Math.min(size.w / scene.width, size.h / scene.height)
  const pngs = []
  for (const f of frames) {
    scene.draw(c, Math.min(f, scene.last - 0.002), [k, 0, 0, k, (size.w - scene.width * k) / 2, (size.h - scene.height * k) / 2])
    const data = new Uint8Array(await (await c.canvas.convertToBlob()).arrayBuffer())
    let s = ""
    for (let i = 0; i < data.length; i += 4096) s += String.fromCharCode(...data.subarray(i, i + 4096))
    pngs.push(btoa(s))
  }
  return pngs
}
