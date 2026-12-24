import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { basename, join } from "node:path"
import type { Lottie } from "./corpus.ts"
import { CORPUS } from "./paths.ts"

export interface FontFile {
  /** `fName`: what Skottie asks for. */
  name: string
  /** `fFamily`: what the browser asks for. */
  family: string
  file: string
}

const WEIGHTS: [RegExp, string][] = [
  [/black|heavy/i, "black"], [/semi ?bold|demi/i, "demibold"], [/bold/i, "bold"],
  [/medium/i, "medium"], [/light/i, "light"], [/thin/i, "thin"],
]
/** The corpus's Helvetica.ttf is malformed: Chromium's font sanitizer refuses it, Skia doesn't. */
const UNUSABLE = ["Helvetica"]
const matched = new Map<string, string>()

/**
 * Both oracles get the same font files, so a text difference is a layout difference. The corpus
 * ships a few fonts; the rest are whatever fontconfig substitutes on this machine.
 */
export function fontFiles(lottie: Lottie): FontFile[] {
  return (lottie.fonts?.list ?? [])
    .filter((f) => typeof f?.fFamily === "string" && typeof f.fName === "string")
    .map((f) => ({ name: f.fName, family: f.fFamily, file: resolveFont(f.fFamily, String(f.fStyle ?? "")) }))
}

function resolveFont(family: string, style: string): string {
  const shipped = join(CORPUS, "android/fonts", `${basename(family)}.ttf`)
  if (!UNUSABLE.includes(family) && existsSync(shipped)) return shipped
  const weight = WEIGHTS.find(([pattern]) => pattern.test(style))?.[1] ?? "regular"
  const slant = /italic|oblique/i.test(style) ? ":italic" : ""
  const pattern = `${family.replace(/[:,\-\\]/g, " ")}:${weight}${slant}`
  let file = matched.get(pattern)
  if (!file) matched.set(pattern, (file = execFileSync("fc-match", ["-f", "%{file}", pattern], { encoding: "utf8" })))
  return file
}
