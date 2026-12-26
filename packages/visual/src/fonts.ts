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

/**
 * Skottie draws with the font files it is given and leaves the glyphs a file embeds alone, unless one of them
 * is a composition. Adds an empty one of those, so that text is drawn as the file has it, like in lottie-web.
 * Only if every character is embedded: with this Skottie looks for none elsewhere.
 */
export function preferEmbedded(lottie: Lottie): void {
  const chars = Array.isArray(lottie.chars) ? lottie.chars : []
  const known = new Set(chars.map((c) => JSON.stringify([c?.fFamily, c?.style, c?.ch])))
  const fonts = new Map((lottie.fonts?.list ?? []).map((f) => [f?.fName, f]))
  const covered = (doc: any): boolean => {
    const font = fonts.get(doc?.f)
    return [...String(doc?.t ?? "")].every((ch) => /\s|\x03/.test(ch) || known.has(JSON.stringify([font?.fFamily, font?.fStyle, ch])))
  }
  const layers = [lottie, ...(lottie.assets ?? [])].flatMap((c) => (Array.isArray(c?.layers) ? c.layers : []))
  const docs = layers.flatMap((l: any) => (l?.ty === 5 && Array.isArray(l.t?.d?.k) ? l.t.d.k : []))
  const first = chars[0]
  if (first && docs.every((k: any) => covered(k?.s))) {
    lottie.chars = [...chars, { t: 1, ch: "\uFFFE", fFamily: first.fFamily, style: first.style, size: 100, w: 0, data: {} }]
  }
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
