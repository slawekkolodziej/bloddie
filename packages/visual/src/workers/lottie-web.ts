import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { type Browser, chromium } from "playwright"
import { readLottie, type Size } from "../corpus.ts"
import { fontFiles } from "../fonts.ts"
import { packageFile, type RenderJob, type RenderResult } from "../oracles.ts"
import { CORPUS, ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { serveStatic } from "../server.ts"
import { averaged, skia } from "../skia.ts"

const PAGE = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:transparent}#stage{overflow:hidden}#stage>*{display:block;font-synthesis:none}</style>
<div id="stage"></div><script src="/lottie/lottie.min.js"></script>`

declare const lottie: any

let browser: Browser | undefined
const mounts: Record<string, string> = { "/lottie/": dirname(packageFile("lottie-web", "build/player/lottie.min.js")), "/corpus/": CORPUS }
const pages: Record<string, string> = { "/": PAGE }
const server = await serveStatic(mounts, pages)

serveJobs<RenderJob, RenderResult>(async ({ renderer, path, inPoint, size, detail, frames, outDir }) => {
  // Files name fonts and images on the web. Results must not depend on the network.
  browser ??= await chromium.launch({ args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] })
  const kind = renderer === "lottie-svg" ? "svg" : "canvas"
  const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: detail })
  const warnings = new Set<string>()
  const lottie = readLottie(path)
  const files = fontFiles(lottie)
  // Regular and SemiBold of a family are the same to lottie-web. Embedded glyphs go by the family, so it stays then.
  const alone = !lottie.chars?.length && new Set(files.map((f) => f.family)).size < files.length
  const fonts = files.map((f, i) => {
    mounts[`/font/${i}.`] = f.file
    const family = alone ? `font-${i}` : f.family
    if (alone) for (const font of lottie.fonts!.list!) if (font?.fName === f.name) font.fFamily = family
    return { family, url: `/font/${i}.` }
  })
  // The browser can't open archives. The name stays next to the original, where relative images are.
  const plain = path.endsWith(".json") ? path : `${path}.json`
  if (plain !== path || alone || path.startsWith("made/")) pages[`/corpus/${plain}`] = JSON.stringify(lottie)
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
      const bytes = png ? Buffer.from(png, "base64") : await page.screenshot({ omitBackground: true, timeout: 20_000 })
      writeFileSync(join(outDir, `${frame}.png`), detail > 1 ? await shrink(bytes, size, detail) : bytes)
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

async function shrink(png: Uint8Array, size: Size, detail: number): Promise<Uint8Array> {
  const image = (await skia()).MakeImageFromEncoded(png)!
  const small = await averaged(await skia(), image, size, detail)
  image.delete()
  return small
}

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
      // The file is the one for the style asked for: the browser must not make it bold once more.
      const face = new FontFace(f.family, `url("${f.url}")`, { weight: "1 1000" })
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
  await Promise.all(
    [...document.querySelectorAll("image")].map((i) =>
      Object.assign(new Image(), { src: i.href.baseVal })
        .decode()
        // Players leave a picture out if there is none. The browser draws an icon for it.
        .catch(() => void (i.style.visibility = "hidden")),
    ),
  )
}

/** Runs in the page. Answers the canvas as base64 PNG, or nothing for SVG, which needs a screenshot. */
async function drawFrame(offset: number): Promise<string | undefined> {
  ;(window as any).animation.goToAndStop(offset, true)
  const canvas = document.querySelector("canvas")
  return canvas?.toDataURL("image/png").split(",")[1]
}
