/** Compiles a file with blood/flat and draws it with packages/tiny in Chromium, the way its worker does. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { compile, pack } from "../../../tiny/compile.ts"
import { buildFor } from "../../../tiny/parts.ts"
import { canvasProblem } from "../../../vite/src/compiled.ts"
import playwright, { type Browser } from "playwright"
import type { RenderJob, RenderResult } from "../oracles.ts"
import { CORPUS, ensureDir, ROOT } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { serveStatic } from "../server.ts"

const dist = process.env.TINY_DIST ?? join(ROOT, "packages/vite/dist/compiled")
/** As the plugin decides: with "canvas", files that are not for it still get the rasterizer. */
const wanted = process.env.TINY_BACKEND ?? "raster"
/** Which browser draws. */
const kind = (process.env.TINY_BROWSER || "chromium") as "chromium" | "firefox" | "webkit"
const tmp = mkdtempSync(join(tmpdir(), "bloddie-tiny."))
const server = await serveStatic({ "/dist/": dist, "/file/": tmp }, { "/": "<!doctype html>" })
let browser: Browser | undefined

serveJobs<RenderJob, RenderResult>(async ({ path, size, frames, outDir }) => {
  const { data, facts } = await compile(join(CORPUS, path)).catch((e: Error) => { throw new Error(`does not fit: ${e.message}`) })
  const backend = canvasProblem(facts) ? "raster" : wanted
  writeFileSync(join(tmp, "a.fl"), pack(data))
  browser ??= await playwright[kind].launch()
  const page = await browser.newPage()
  try {
    await page.goto(server.origin)
    const pngs = await page.evaluate(drawFrames, { size, frames, backend, build: backend === "canvas" ? "clock" : buildFor(facts) })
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
  const { instantiate, open } = await import(`/dist/${backend}.test.js`)
  const canvas = new OffscreenCanvas(size.w, size.h)
  // Reading the pixels back every time is what this is for.
  canvas.getContext("2d", { willReadFrequently: true })
  const show = await open(await instantiate(`/dist/${build}.wasm`), new Uint8Array(await (await fetch("/file/a.fl")).arrayBuffer()), canvas)
  const pngs = []
  for (const f of frames) {
    show(f)
    const data = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
    let s = ""
    for (let i = 0; i < data.length; i += 4096) s += String.fromCharCode(...data.subarray(i, i + 4096))
    pngs.push(btoa(s))
  }
  return pngs
}
