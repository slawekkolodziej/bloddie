import { writeFileSync } from "node:fs"
import { cpus } from "node:os"
import { basename, join } from "node:path"
import { ensureDir, OUT } from "../src/paths.ts"
import type { GpuStatus, Mode } from "./browser.ts"
import type { FrameCost } from "./frames.ts"
import type { LoadCost } from "./loading.ts"
import type { EngineCost } from "./native.ts"

export interface BenchResults {
  mode: Mode
  machine: string
  browser: string
  gpu: GpuStatus
  /** Pixels of the longest side, or as many pixels as a player draws at most. */
  side: number | "large"
  /** One-minute load average when each file started. */
  load: number[]
  /** Files that were asked for; fewer if the time ran out. */
  planned: number
  /** The file the page loads used. */
  loaded?: string
  frames: Record<string, Record<string, FrameCost>>
  engine: Record<string, EngineCost>
  /** By CPU throttling rate. */
  loading: Record<string, Record<string, LoadCost>>
}

/** More than this and the player isn't drawing the same animation, so its time says little. */
const DIFFERENT = 5
/** The best two rounds of a trustworthy figure are closer than this. */
const UNSURE = 0.15
const UNSURE_MS = 0.1

const ABOUT: Record<Mode, string> = {
  headless: "on the GPU, at the cost of a desktop with a compositor.",
  xvfb: "an X server without a GPU, which copies every changed pixel once more on the CPU. Real computers don't.",
  software: "everything drawn by the CPU.",
}

function engineTable(r: BenchResults): [string, string[][]] {
  const rows = Object.entries(r.engine).map(([f, { native: n, wasm, error }]) => [
    basename(f).replace(/\.\w+$/, "").slice(0, 40),
    ...(n ? [n.eval, n.raster, n.full, n.parse, wasm!].map(ms) : [error ?? "failed", "", "", "", ""]),
  ])
  return ["The engine alone, mean ms per frame", [["file", "native eval", "native raster", "native raster, all of it", "native parse", "wasm in Node"], ...rows]]
}

/** Prints the tables and writes the same as a page. */
export function writeReport(r: BenchResults): string {
  const files = Object.keys(r.frames)
  const players = Object.keys(r.frames[files[0]])
  const fair = files.filter((f) => players.every((p) => !r.frames[f][p].error && (r.frames[f][p].wrong ?? Infinity) <= DIFFERENT))
  const cell = (cost: FrameCost, value: number) => (cost.error ? "failed" : `${ms(value)}${(cost.wrong ?? 0) > DIFFERENT ? "*" : ""}`)
  const short = (f: string) => f.replace(/^real\/website\//, "").replace(/(\/data)?\.\w+$/, "").slice(0, 40)
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
  const frameTable = (value: (c: FrameCost) => number) => [
    ["file", ...players],
    ...files.map((f) => [short(f), ...players.map((p) => cell(r.frames[f][p], value(r.frames[f][p])))]),
    [`geometric mean of ${fair.length} files`, ...players.map((p) => ms(geometricMean(fair.map((f) => value(r.frames[f][p])))))],
    [`arithmetic mean of the same`, ...players.map((p) => ms(mean(fair.map((f) => value(r.frames[f][p])))))],
  ]
  const others = players.filter((p) => p.startsWith("lottie-web"))
  const lost = fair.filter((f) => r.frames[f].bloddie.cpu > Math.min(...others.map((p) => r.frames[f][p].cpu)))
  const unsure = files.flatMap((f) => players.filter((p) => spread(r.frames[f][p]) > UNSURE).map((p) => `${short(f)} ${p}`))
  const woken = files.map((f) => r.frames[f].bloddie.woken ?? 0)
  const shown = files.map((f) => r.frames[f].bloddie.shown ?? 0)
  const sections: [title: string, rows: string[][]][] = [
    ["CPU of the whole browser, ms per frame at 60 fps (idle page subtracted)", frameTable((c) => c.cpu)],
    ...(files.some((f) => r.frames[f].bloddie.gpu) ? [["GPU, ms per frame, on top of that", frameTable((c) => c.gpu)] as [string, string[][]]] : []),
    ["Script on the calling thread, mean ms per frame", frameTable((c) => c.script)],
    ...(Object.keys(r.engine).length ? [engineTable(r)] : []),
    ...Object.entries(r.loading).map(([rate, costs]): [string, string[][]] => [
      `Page load of ${basename(r.loaded ?? "")}, main thread slowed ${rate}`,
      [
        ["player", "KB gzip", "requests", "first frame ms", "main thread ms", "blocking ms"],
        ...Object.entries(costs).map(([p, c]) => (c.error ? [p, "failed", "", "", "", ""] : [p, c.kilobytes.toFixed(1), `${c.requests}`, c.firstFrame.toFixed(0), c.mainThread.toFixed(0), c.blocking.toFixed(0)])),
      ],
    ]),
  ]
  const facts = [
    `${r.machine}, Chromium ${r.browser}, ${r.side === "large" ? "2 megapixels each" : `longest side ${r.side} px`}, mode ${r.mode}: ${ABOUT[r.mode]}`,
    r.gpu.accelerated
      ? `GPU in use, per chrome://gpu: ${r.gpu.renderer}; canvas, compositing, rasterization and WebGL hardware accelerated.`
      : `NO GPU: ${r.gpu.renderer}; canvas ${r.gpu.canvas}, compositing ${r.gpu.compositing}, WebGL ${r.gpu.webgl}. Rows for lottie-web and skottie webgl are software-rendered and slower than on a real computer.`,
    `Load average ${Math.min(...r.load).toFixed(0)} to ${Math.max(...r.load).toFixed(0)} on ${cpus().length} threads. Players took turns; every figure is the best of several rounds.`,
    `Means are over the ${fair.length} of ${files.length} files that every player draws right.`,
    `Bloddie costs more than the better of lottie-web's renderers on ${lost.length} of these ${fair.length}${lost.length ? ": " + lost.map((f) => `${short(f)} (${ms(r.frames[f].bloddie.cpu)} against ${ms(Math.min(...others.map((p) => r.frames[f][p].cpu)))})`).join(", ") : ""}.`,
    `"bloddie" is the shipped player in its worker. It plays by its own clock: ${(100 * Math.min(...woken)).toFixed(0)}% or more of the frames asked for, of which it showed ${(100 * mean(shown)).toFixed(0)}%, because the others changed nothing.`,
    `The best two rounds are more than ${100 * UNSURE}% and ${UNSURE_MS} ms apart in ${unsure.length} of ${files.length * players.length} cells${unsure.length ? `, so measure these files again: ${unsure.join(", ")}` : ""}.`,
    `* more than ${DIFFERENT}% of the picture is clearly wrong, so the time is for a different animation.`,
  ]
  if (files.length < r.planned) facts.push(`TIME RAN OUT: ${files.length} of ${r.planned} files measured.`)
  const file = join(ensureDir(OUT), `bench-${r.mode}-${r.side}.html`)
  writeFileSync(file, html(facts, sections))
  return [...facts, "", ...sections.flatMap(([title, rows]) => [title, text(rows), ""]), file].join("\n")
}

/** How far the second best round is above the best, as a share of it; 0 if that is too little to matter. */
function spread({ rounds = [] }: FrameCost): number {
  const [best, second] = rounds
  return second - best > UNSURE_MS ? (second - best) / best : 0
}

const ms = (x: number) => (Number.isFinite(x) ? x.toFixed(x < 10 ? 2 : 1) : "-")

/** A mean of ratios: no single heavy file decides the ranking. */
function geometricMean(values: number[]): number {
  if (!values.length) return NaN
  const valid = values.filter(Number.isFinite).map((v) => Math.max(v, 0.001))
  return Math.exp(valid.reduce((sum, v) => sum + Math.log(v), 0) / valid.length)
}

function text(rows: string[][]): string {
  const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => (r[c] ?? "").length)))
  return rows.map((r) => r.map((v, c) => (c ? v.padStart(widths[c]) : v.padEnd(widths[c]))).join("  ")).join("\n")
}

function html(facts: string[], sections: [string, string[][]][]): string {
  const escape = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)
  const row = (cells: string[], tag: string) => `<tr>${cells.map((c) => `<${tag}>${escape(c)}</${tag}>`).join("")}</tr>`
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Bloddie benchmark</title>
<style>:root{color-scheme:light dark}body{font:14px/1.5 system-ui,sans-serif;margin:24px auto;max-width:1100px;padding:0 16px}
h2{font-size:16px;margin:28px 0 8px}div{overflow-x:auto}table{border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:4px 10px;text-align:right;border-bottom:1px solid light-dark(#ddd,#333);white-space:nowrap}th:first-child,td:first-child{text-align:left}</style>
<h1>Bloddie benchmark</h1>${facts.map((f) => `<p>${escape(f)}</p>`).join("")}<p>Method and caveats: packages/visual/README.md.</p>
${sections.map(([title, [head, ...body]]) => `<h2>${escape(title)}</h2><div><table>${row(head, "th")}${body.map((r) => row(r, "td")).join("")}</table></div>`).join("\n")}`
}
