import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

export interface Glyph {
  /** For a font of size 100, as in Lottie. */
  width: number
  /** Outlines with `[x, y, x of the control point before, y, after, y]`, y down. */
  contours: number[][][]
}

/** Reads the outlines out of a TrueType file: just enough for the letters of a Latin font. */
export class Font {
  readonly ascent: number
  #b: DataView
  #at: Record<string, number> = {}
  #units: number
  #cmap = 0

  /** `pattern` is one of fontconfig's, such as `Lato:bold`. */
  constructor(pattern: string) {
    const file = execFileSync("fc-match", ["-f", "%{file}", pattern], { encoding: "utf8" })
    if (!file.includes(pattern.split(":")[0]!)) throw new Error(`${pattern} is not installed`)
    const bytes = readFileSync(file)
    this.#b = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
    for (let i = 0; i < this.#b.getUint16(4); i++) {
      const at = 12 + i * 16
      this.#at[bytes.toString("latin1", at, at + 4)] = this.#b.getUint32(at + 8)
    }
    this.#units = this.#b.getUint16(this.#at.head! + 18)
    this.ascent = (this.#b.getInt16(this.#at.hhea! + 4) / this.#units) * 100
    for (let i = 0; i < this.#b.getUint16(this.#at.cmap! + 2); i++) {
      const table = this.#at.cmap! + this.#b.getUint32(this.#at.cmap! + 8 + i * 8)
      if (this.#b.getUint16(table) === 4) this.#cmap = table
    }
  }

  glyph(char: string): Glyph {
    const id = this.#find(char.codePointAt(0)!)
    const count = this.#b.getUint16(this.#at.hhea! + 34)
    const width = this.#b.getUint16(this.#at.hmtx! + Math.min(id, count - 1) * 4)
    const scale = 100 / this.#units
    return { width: round(width * scale), contours: this.#points(id).map((c) => beziers(c, scale)) }
  }

  #find(code: number): number {
    const [b, t] = [this.#b, this.#cmap]
    const size = b.getUint16(t + 6)
    for (let i = 0; i < size; i += 2) {
      const first = b.getUint16(t + 16 + size + i)
      if (code > b.getUint16(t + 14 + i)) continue
      if (code < first) break
      const offset = b.getUint16(t + 16 + size * 3 + i)
      const delta = b.getUint16(t + 16 + size * 2 + i)
      const id = offset ? b.getUint16(t + 16 + size * 3 + i + offset + (code - first) * 2) : code
      return (id + delta) & 0xffff
    }
    throw new Error(`the font has no ${String.fromCodePoint(code)}`)
  }

  /** Contours of `[x, y, whether the point is on the line]`. */
  #points(id: number): [number, number, boolean][][] {
    const b = this.#b
    const long = b.getUint16(this.#at.head! + 50) === 1
    const place = (i: number) => (long ? b.getUint32(this.#at.loca! + i * 4) : b.getUint16(this.#at.loca! + i * 2) * 2)
    if (place(id) === place(id + 1)) return []
    let at = this.#at.glyf! + place(id)
    const contours = b.getInt16(at)
    at += 10
    if (contours < 0) return this.#parts(at)
    const ends = Array.from({ length: contours }, (_, i) => b.getUint16(at + i * 2))
    at += contours * 2
    at += 2 + b.getUint16(at)
    const flags: number[] = []
    while (flags.length <= ends.at(-1)!) {
      const flag = b.getUint8(at++)
      flags.push(...Array(flag & 8 ? b.getUint8(at++) + 1 : 1).fill(flag))
    }
    const coordinates = (short: number, same: number) => {
      let v = 0
      return flags.map((flag) => {
        if (flag & short) v += flag & same ? b.getUint8(at++) : -b.getUint8(at++)
        else if (!(flag & same)) (v += b.getInt16(at)), (at += 2)
        return v
      })
    }
    const x = coordinates(2, 16)
    const y = coordinates(4, 32)
    return ends.map((end, i) => {
      const start = i ? ends[i - 1]! + 1 : 0
      return flags.slice(start, end + 1).map((flag, k) => [x[start + k]!, y[start + k]!, (flag & 1) === 1])
    })
  }

  /** Letters with accents are made of others, moved. */
  #parts(at: number): [number, number, boolean][][] {
    const b = this.#b
    const all: [number, number, boolean][][] = []
    for (let flags = 32; flags & 32; ) {
      flags = b.getUint16(at)
      const id = b.getUint16(at + 2)
      const [dx, dy] = flags & 1 ? [b.getInt16(at + 4), b.getInt16(at + 6)] : [b.getInt8(at + 4), b.getInt8(at + 5)]
      if (flags & 0xc8) throw new Error("glyphs with scaled parts are not supported")
      at += flags & 1 ? 8 : 6
      for (const contour of this.#points(id)) all.push(contour.map(([x, y, on]) => [x + dx, y + dy, on]))
    }
    return all
  }
}

const round = (x: number) => Math.round(x * 100) / 100

/** Quadratic curves as cubic ones. */
function beziers(points: [number, number, boolean][], scale: number): number[][] {
  const all: [number, number, boolean][] = []
  points.forEach((p, i) => {
    const before = points.at(i - 1)!
    // Between two control points there is one on the line.
    if (!p[2] && !before[2]) all.push([(p[0] + before[0]) / 2, (p[1] + before[1]) / 2, true])
    all.push(p)
  })
  while (!all[0]![2]) all.push(all.shift()!)
  const out: number[][] = []
  all.forEach(([x, y, on], i) => {
    if (!on) return
    const near = (other: [number, number, boolean]) => (other[2] ? [x, y] : [x + ((other[0] - x) * 2) / 3, y + ((other[1] - y) * 2) / 3])
    out.push([x, y, ...near(all.at(i - 1)!), ...near(all[(i + 1) % all.length]!)].map((v, k) => round(k % 2 ? -v * scale : v * scale)))
  })
  return out
}
