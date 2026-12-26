import { join } from "node:path"
import type { CorpusFile, Shot } from "./corpus.ts"
import { DICE, EXPRESSION, LEGACY_COLORS, MOTION_BLUR, PATH_IN_DEPTH, PREPARED } from "./features.ts"
import { DETAILED, ORACLES, type OracleName, type Renderer, RENDERERS, rendering, type Rendering } from "./oracles.ts"
import { CORPUS, ensureDir, OUT } from "./paths.ts"
import { type Pair, type ScoreJob, type Scores, scoreAll } from "./score.ts"

/** Up to this two renderings count as the same picture. See README.md for how these were chosen. */
const LIMIT = { wrong: 1, peak: 60, mean: 2.5 }

/** `agree`, `lone` and `none` only appear when the oracles are compared without the engine. */
export type Verdict = "pass" | "fail" | "disputed" | "unjudged" | "agree" | "lone" | "none"

/** The worst frame of one rendering against another. */
export interface Distance {
  wrong: number
  peak: number
  mean: number
  frame: number
}

export interface FileResult {
  path: string
  folder: string
  features: string[]
  verdict: Verdict
  /** How far the worst frame is over the limit, against the closest judge: up to 1 is a match, 100 is nothing right. */
  score: number
  /** Passed, but the oracles disagree, so it may have the same gap as the one it matches. */
  contested: boolean
  closest?: string
  /** Why the engine drew nothing. */
  error?: string
  oracles: Record<string, { status: string; error?: string; judge: boolean }>
  /** Engine against each judge. */
  engine: Record<string, Distance>
  /** Oracles against each other, `a/b`. */
  mutual: Record<string, Distance>
  /** Everything against the After Effects reference. */
  ae: Record<string, Distance>
  missingAssets: string[]
  size: { w: number; h: number }
  frames: FrameImages[]
}

export interface FrameImages {
  frame: number
  images: Record<string, string>
  heatmap?: string
  score: number
}

interface Candidate {
  name: string
  image(frame: number): string
}

const ENGINE = "engine"
const AE = "after-effects"
/** After the name of an oracle: its picture drawn large and averaged. */
const EXACT = " exact"

export async function judgeAll(files: CorpusFile[], engine: Renderer | undefined, processes: number): Promise<FileResult[]> {
  const jobs: { file: number; frame: number; names: string[]; ae: boolean; area: number; job: ScoreJob }[] = []
  files.forEach((file, index) => {
    const add = (shot: Shot, ae: boolean) => {
      const candidates = usable(file, shot, engine)
      if (ae) candidates.push({ name: AE, image: (f) => join(CORPUS, file.ae!.images[f]) })
      const heat = !ae && candidates[0]?.name === ENGINE ? ensureDir(join(OUT, "heat", file.hash)) : undefined
      for (const frame of shot.frames) {
        jobs.push({
          file: index, frame, ae, area: shot.size.w * shot.size.h, names: candidates.map((c) => c.name),
          job: { images: candidates.map((c) => c.image(frame)), heatmap: heat && join(heat, `${frame}.png`) },
        })
      }
    }
    add(file.shot, false)
    if (file.ae) add(file.ae, true)
  })
  const scores = await scoreAll(jobs.map((j) => j.job), (i) => jobs[i].area, processes)
  const perFile = files.map((): Scored[] => [])
  jobs.forEach((j, i) => perFile[j.file].push({ ...j, images: Object.fromEntries(j.names.map((n, k) => [n, j.job.images[k]])), ...oncePerOracle(j.names, scores[i]) }))
  return files.map((file, i) => judge(file, engine, perFile[i]))
}

type Scored = { frame: number; names: string[]; ae: boolean; images: Record<string, string>; job: ScoreJob; scores: Scores }

/**
 * Counts the two pictures of an oracle as one: a frame is as far from it as from the closer of them. Oracles are
 * compared like with like.
 */
function oncePerOracle(names: string[], { ink, pairs }: Scores): { names: string[]; scores: Scores } {
  const exact = (i: number) => names[i].endsWith(EXACT)
  const plain = names.filter((n) => !n.endsWith(EXACT))
  const base = (i: number) => plain.indexOf(names[i].replace(EXACT, ""))
  const twofold = (i: number) => names.includes(names[i] + EXACT) || exact(i)
  const closest = new Map<string, Pair>()
  for (const pair of pairs) {
    if (twofold(pair.a) && twofold(pair.b) && exact(pair.a) !== exact(pair.b)) continue
    const p = { ...pair, a: base(pair.a), b: base(pair.b) }
    const known = closest.get(`${p.a}/${p.b}`)
    if (!known || badness(p) < badness(known)) closest.set(`${p.a}/${p.b}`, p)
  }
  return { names: plain, scores: { ink: ink.filter((_, i) => !exact(i)), pairs: [...closest.values()] } }
}

/** Renderings worth comparing. An oracle that threw while drawing left half a picture. */
function usable(file: CorpusFile, shot: Shot, engine: Renderer | undefined): Candidate[] {
  const all: [string, Rendering | undefined][] = ORACLES.flatMap((o) => [
    [o, rendering(RENDERERS[o], file, shot.size)],
    [o + EXACT, rendering(DETAILED[o], file, shot.size)],
  ])
  if (engine) all.unshift([ENGINE, rendering(engine, file, shot.size)])
  const found = all.flatMap(([name, r]) => (r?.status === "ok" && !brokeWhileDrawing(r) ? [{ name, image: r.image }] : []))
  return found.filter(({ name }) => !name.endsWith(EXACT) || found.some((c) => c.name + EXACT === name))
}

const brokeWhileDrawing = (r: Rendering) => r.warnings.some((w) => w.startsWith("renderFrameError"))

function judge(file: CorpusFile, engine: Renderer | undefined, scored: Scored[]): FileResult {
  const main = scored.filter((s) => !s.ae)
  const distances = worstDistances(main)
  const ae = versus(worstDistances(scored.filter((s) => s.ae)), AE, [ENGINE, ...ORACLES])
  const judges = trusted(file, inkByName(main), ae)
  const ours = versus(distances, ENGINE, judges)
  const mutual = Object.fromEntries(Object.entries(distances).filter(([pair]) => !pair.startsWith(ENGINE)))

  const drawn = engine && rendering(engine, file, file.shot.size)
  const failed = drawn?.status !== "ok"
  const facts = { judges, ours, ae, failed, dice: file.features.includes(DICE) }
  const [closest, best] = Object.entries(judges.length ? ours : { [AE]: ae[ENGINE] })
    .filter(([, d]) => d)
    .sort((a, b) => badness(a[1]) - badness(b[1]))[0] ?? []
  const between = independent(judges, mutual)
  const measured = engine ? best : between
  const verdict = engine ? engineVerdict(facts, main) : oracleVerdict(judges, between)
  return {
    path: file.path, folder: file.folder, features: file.features,
    verdict,
    score: engine && failed ? 100 : measured && verdict !== "unjudged" ? round(badness(measured)) : 0,
    contested: verdict === "pass" && between !== undefined && !isClose(between),
    closest,
    error: drawn?.error,
    oracles: Object.fromEntries(
      ORACLES.map((o) => {
        const r = rendering(RENDERERS[o], file, file.shot.size)
        return [o, { status: r?.status ?? "missing", error: r?.error ?? r?.warnings[0], judge: judges.includes(o) }]
      }),
    ),
    engine: ours, mutual, ae,
    missingAssets: file.missingAssets,
    size: file.shot.size,
    frames: main.map((s) => ({
      frame: s.frame,
      images: s.images,
      heatmap: s.job.heatmap,
      score: round(Math.min(...s.scores.pairs.filter((p) => s.names[p.a] === ENGINE && judges.includes(s.names[p.b] as OracleName)).map(badness))),
    })),
  }
}

/**
 * Skottie reads the 0..255 colors of early exporters as 0..1 and draws everything white, adds the tangents of
 * prepared files to their vertices once more, moves 3D layers and cameras in straight lines from key to key, and
 * its web build runs no expressions.
 */
const SKOTTIE_LACKS = [LEGACY_COLORS, PREPARED, EXPRESSION, PATH_IN_DEPTH]

/** The oracles that may judge a file. */
function trusted(file: CorpusFile, ink: Record<string, number>, ae: Record<string, Distance>): OracleName[] {
  const anyInk = ORACLES.some((o) => ink[o] > 0)
  return ORACLES.filter((o) => {
    if (!(o in ink)) return false
    // One that shows nothing where another one shows something doesn't support the file.
    if (anyInk && !ink[o]) return false
    if (o !== "skottie" && file.features.includes(MOTION_BLUR)) return false
    if (o === "skottie" && SKOTTIE_LACKS.some((f) => file.features.includes(f) && !(f === EXPRESSION && file.expected))) return false
    return !file.ae || (ae[o] && isClose(ae[o]))
  })
}

function versus(from: Record<string, Distance>, one: string, others: readonly string[]): Record<string, Distance> {
  const found = others.map((o) => [o, distance(from, one, o)] as const)
  return Object.fromEntries(found.filter((e): e is [string, Distance] => e[1] !== undefined))
}

interface Facts {
  judges: readonly OracleName[]
  ours: Record<string, Distance>
  ae: Record<string, Distance>
  failed: boolean
  /** The judges draw another picture of it each time. */
  dice: boolean
}

function engineVerdict(f: Facts, frames: Scored[]): Verdict {
  if (f.failed) return "fail"
  if (Object.values(f.ours).some(isClose)) return "pass"
  // After Effects covers few frames, so it only decides where no oracle matches it.
  if (!f.judges.length) return f.ae[ENGINE] ? (isClose(f.ae[ENGINE]) ? "pass" : "fail") : "unjudged"
  // Another picture than one that would be another one next time says nothing. The same one does.
  if (f.dice) return "unjudged"
  return frames.some((frame) => aloneAgainstAll(f.judges, frame)) ? "fail" : "disputed"
}

/** Whether the engine matches no judge in a frame in which the judges match each other. */
function aloneAgainstAll(judges: readonly OracleName[], frame: Scored): boolean {
  const distances = worstDistances([frame])
  if (Object.values(versus(distances, ENGINE, judges)).some(isClose)) return false
  const between = independent(judges, distances)
  return !between || isClose(between)
}

function oracleVerdict(judges: readonly OracleName[], between: Distance | undefined): Verdict {
  if (between) return isClose(between) ? "agree" : "disputed"
  return judges.length ? "lone" : "none"
}

/** How far lottie-web is from Skottie. Its two renderers share too much code to confirm each other. */
function independent(judges: readonly OracleName[], mutual: Record<string, Distance>): Distance | undefined {
  return judges
    .filter((o) => o !== "skottie" && judges.includes("skottie"))
    .map((o) => distance(mutual, o, "skottie")!)
    .sort((a, b) => badness(a) - badness(b))[0]
}

export const isClose = (d: Distance) => badness(d) <= 1
const badness = (d: Omit<Distance, "frame">) => Math.min(100, Math.max(d.wrong / LIMIT.wrong, d.peak / LIMIT.peak, d.mean / LIMIT.mean))
const round = (x: number) => Math.round(x * 100) / 100
const distance = (from: Record<string, Distance>, a: string, b: string) => from[`${a}/${b}`] ?? from[`${b}/${a}`]

function worstDistances(scored: Scored[]): Record<string, Distance> {
  const worst: Record<string, Distance> = {}
  for (const { frame, names, scores } of scored) {
    for (const { a, b, wrong, peak, mean } of scores.pairs) {
      const d = { wrong, peak, mean, frame }
      const pair = `${names[a]}/${names[b]}`
      if (!worst[pair] || badness(d) > badness(worst[pair])) worst[pair] = d
    }
  }
  return worst
}

function inkByName(scored: Scored[]): Record<string, number> {
  const total: Record<string, number> = {}
  for (const { names, scores } of scored) names.forEach((n, i) => (total[n] = (total[n] ?? 0) + scores.ink[i]))
  return total
}
