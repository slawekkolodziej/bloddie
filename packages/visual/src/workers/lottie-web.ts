import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { type Browser, chromium } from "playwright"
import { readLottie } from "../corpus.ts"
import { fontFiles } from "../fonts.ts"
import { packageFile, type RenderJob, type RenderResult } from "../oracles.ts"
import { CORPUS, ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { serveStatic } from "../server.ts"

const PAGE = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:transparent}#stage{overflow:hidden}#stage>*{display:block}</style>
<div id="stage"></div><script src="/lottie/lottie.min.js"></script>`

declare const lottie: any

let browser: Browser | undefined
const mounts: Record<string, string> = { "/lottie/": dirname(packageFile("lottie-web", "build/player/lottie.min.js")), "/corpus/": CORPUS }
const pages: Record<string, string> = { "/": PAGE }
const server = await serveStatic(mounts, pages)

serveJobs<RenderJob, RenderResult>(async ({ renderer, path, inPoint, size, frames, outDir }) => {
  // Files name fonts and images on the web. Results must not depend on the network.
  browser ??= await chromium.launch({ args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] })
  const kind = renderer === "lottie-svg" ? "svg" : "canvas"
  const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 })
  const warnings = new Set<string>()
  const lottie = readLottie(path)
  const fonts = fontFiles(lottie).map((f, i) => {
    mounts[`/font/${i}.`] = f.file
    return { family: f.family, url: `/font/${i}.` }
  })
  // The browser can't open archives. The name stays next to the original, where relative images are.
  const plain = path.endsWith(".json") ? path : `${path}.json`
  if (plain !== path) pages[`/corpus/${plain}`] = JSON.stringify(lottie)
  page.on("pageerror", (e) => warnings.add(e.message))
  page.on("crash", () => process.exit(1))
  try {
    await page.goto(server.origin)
    await page.evaluate<void, Load>(loadAnimation, {
      kind,
      size,
      url: `/corpus/${encodeURI(plain).replace(/[?#&]/g, encodeURIComponent)}`,
      fonts,
    })
    ensureDir(outDir)
    for (const frame of frames) {
      const png = await page.evaluate(drawFrame, frame - Math.round(inPoint))
      writeFileSync(
        join(outDir, `${frame}.png`),
        png ? Buffer.from(png, "base64") : await page.screenshot({ omitBackground: true, timeout: 20_000 }),
      )
    }
    for (const e of await page.evaluate(() => (window as any).problems as string[])) warnings.add(e)
  } catch (e) {
    if (!browser.isConnected()) throw new Fatal("browser went away")
    throw e
  } finally {
    delete pages[`/corpus/${plain}`]
    await page.close()
  }
  return { warnings: [...warnings] }
})

interface Load {
  kind: "svg" | "canvas"
  size: { w: number; h: number }
  url: string
  fonts: { family: string; url: string }[]
}

/** Runs in the page. Resolves once every image and font the first frame could need is decoded. */
async function loadAnimation({ kind, size, url, fonts }: Load): Promise<void> {
  const w = window as any
  w.problems = []
  await Promise.all(
    fonts.map(async (f) => {
      const face = new FontFace(f.family, `url("${f.url}")`)
      document.fonts.add(await face.load())
    }),
  )
  const stage = document.getElementById("stage")!
  stage.style.width = `${size.w}px`
  stage.style.height = `${size.h}px`
  await new Promise<void>((resolve, reject) => {
    const animation = (w.animation = lottie.loadAnimation({
      container: stage,
      renderer: kind,
      path: url,
      loop: false,
      autoplay: false,
      rendererSettings: { preserveAspectRatio: "xMidYMid meet", progressiveLoad: false },
    }))
    animation.addEventListener("DOMLoaded", () => resolve())
    animation.addEventListener("data_failed", () => reject(new Error("lottie-web could not load the file")))
    animation.addEventListener("error", (e: any) => {
      if (e.type === "configError") reject(e.nativeError)
      else w.problems.push(`${e.type}: ${e.nativeError?.message}`)
    })
  })
  const hrefs = [...document.querySelectorAll("image")].map((i) => i.href.baseVal)
  await Promise.all(hrefs.map((src) => Object.assign(new Image(), { src }).decode().catch(() => {})))
}

/** Runs in the page. Answers the canvas as base64 PNG, or nothing for SVG, which needs a screenshot. */
async function drawFrame(offset: number): Promise<string | undefined> {
  ;(window as any).animation.goToAndStop(offset, true)
  const canvas = document.querySelector("canvas")
  return canvas?.toDataURL("image/png").split(",")[1]
}
