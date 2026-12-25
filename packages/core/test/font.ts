/** Makes font files with a few letters that no other font has, so that nobody can mistake one for the other. */
import { brotliCompressSync, deflateSync } from 'node:zlib'

const words = (...all: number[]) => Buffer.from(all.flatMap((x) => [(x >> 8) & 255, x & 255]))
const long = (...all: number[]) => Buffer.from(all.flatMap((x) => [(x >>> 24) & 255, (x >> 16) & 255, (x >> 8) & 255, x & 255]))

/** For halving: the numbers that some tables have for `n` entries of `size` bytes. Browsers insist on them. */
function search(n: number, size: number) {
  const steps = Math.floor(Math.log2(n))
  return [2 ** steps * size, steps, (n - 2 ** steps) * size] as const
}

export interface Letters {
  family?: string
  style?: string
  weight?: number
  /** Characters, and the corners of the one shape each has, clockwise. 1000 units are a line. */
  letters?: Record<string, [x: number, y: number][]>
  /** How much closer two of them are, by both. */
  pairs?: Record<string, number>
  /** What it says about its license, by their numbers in `name`, and in `fsType`. */
  says?: Partial<Record<0 | 13 | 14, string>>
  embedding?: number
}

const LETTERS: Letters['letters'] = {
  A: [[50, 0], [50, 700], [550, 700], [550, 0]],
  V: [[50, 700], [650, 700], [350, 0]],
  x: [[50, 250], [300, 500], [550, 250], [300, 0]],
  ' ': [],
}
const ADVANCE = 600

function tables({ family = 'Sample', style = 'Regular', weight = 400, letters = LETTERS!, pairs = { AV: -200 }, says = {}, embedding = 0 }: Letters) {
  const all = Object.entries(letters).sort(([a], [b]) => a.codePointAt(0)! - b.codePointAt(0)!)
  const glyphs = all.map(([, corners]) => {
    if (!corners.length) return Buffer.alloc(0)
    const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)]
    const steps = (list: number[]) => list.map((x, i) => x - (list[i - 1] ?? 0))
    const data = Buffer.concat([words(1, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), corners.length - 1, 0), Buffer.alloc(corners.length, 1), words(...steps(xs), ...steps(ys))])
    return Buffer.concat([data, Buffer.alloc(data.length % 2)])
  })
  const places = [0, 0]
  for (const { length } of glyphs) places.push(places.at(-1)! + length)
  const codes = all.map(([c]) => c.codePointAt(0)!)
  const n = codes.length + 1
  const names = Object.entries({ 1: family, 2: style, 4: `${family} ${style}`, 6: `${family}-${style}`.replace(/ /g, ''), ...says }).map(([id, text]) => [Number(id), text] as const)
  const texts = names.map(([, text]) => Buffer.from(text, 'utf16le').swap16())
  const both = Object.entries(pairs).map(([two, by]) => [codes.indexOf(two.charCodeAt(0)) + 1, codes.indexOf(two.charCodeAt(1)) + 1, by] as const).sort(([a, b], [c, d]) => a - c || b - d)
  return {
    counts: all.map(([, corners]) => corners),
    'OS/2': Buffer.concat([words(4, ADVANCE, weight, 5, embedding), Buffer.alloc(58), words(700, -300, 0, 700, 300), Buffer.alloc(18)]),
    cmap: Buffer.concat([words(0, 1, 3, 1), long(12), words(4, 16 + n * 8, 0, n * 2, ...search(n, 2), ...codes, 0xffff, 0, ...codes, 0xffff, ...codes.map((c, i) => i + 1 - c), 1, ...Array(n).fill(0))]),
    glyf: Buffer.concat(glyphs),
    head: Buffer.concat([long(0x10000, 0x10000, 0, 0x5f0f3cf5), words(0, 1000), Buffer.alloc(16), words(0, 0, 700, 700, 0, 8, 2, 1, 0)]),
    hhea: words(1, 0, 700, -300, 0, ADVANCE, 0, 0, 0, 1, ...Array(7).fill(0), n),
    hmtx: words(...Array(n).fill(0).flatMap((_, i) => [ADVANCE, Math.min(...(all[i - 1]?.[1].map(([x]) => x) ?? []), 9999) % 9999])),
    kern: words(0, 1, 0, 14 + both.length * 6, 1, both.length, ...search(both.length || 1, 6), ...both.flat()),
    loca: long(...places),
    maxp: Buffer.concat([words(1, 0, n, 100, 10, 0, 0, 2), Buffer.alloc(16)]),
    name: Buffer.concat([words(0, names.length, 6 + names.length * 12, ...names.flatMap(([id], i) => [3, 1, 0x409, id, texts[i]!.length, texts.slice(0, i).reduce((sum, { length }) => sum + length, 0)])), ...texts]),
    post: Buffer.concat([long(0x30000), Buffer.alloc(28)]),
  }
}

/** A table starts at a multiple of 4. */
const even = (data: Buffer) => Buffer.concat([data, Buffer.alloc(-data.length & 3)])
const sum = (data: Buffer) => { let all = 0; for (let i = 0; i < data.length; i += 4) all = (all + even(data).readUInt32BE(i)) >>> 0; return all }

export function font(letters: Letters = {}, kind: 'ttf' | 'woff' | 'woff2' = 'ttf') {
  const { counts, ...made } = tables(letters)
  const all = Object.entries(made)
  const head = (size: number) => Buffer.concat([long(size), words(0), Buffer.alloc(size - 6)])
  if (kind === 'woff2') {
    // As every encoder writes it: outlines in streams of their own, and no `loca`. Points have the longest of all forms.
    const drawn = counts.map((corners) => corners.map(([x, y], i) => [x - (corners[i - 1]?.[0] ?? 0), y - (corners[i - 1]?.[1] ?? 0)] as const))
    const streams = [
      words(0, ...drawn.map((it) => Math.min(it.length, 1))),
      Buffer.from(drawn.filter((it) => it.length).map((it) => it.length)),
      Buffer.from(drawn.flat().map(([x, y]) => 124 + (x >= 0 ? 1 : 0) + (y >= 0 ? 2 : 0))),
      Buffer.concat(drawn.flatMap((it) => (it.length ? [...it.map(([x, y]) => words(Math.abs(x), Math.abs(y))), Buffer.from([0])] : []))),
      Buffer.alloc(0), Buffer.alloc(4 * Math.ceil((drawn.length + 1) / 32)), Buffer.alloc(0),
    ]
    const woven = Buffer.concat([words(0, 0, drawn.length + 1, 1), long(...streams.map((it) => it.length)), ...streams])
    const tags = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern']
    const size = (n: number) => Buffer.from([...(n > 16383 ? [(n >> 14) | 128] : []), ...(n > 127 ? [((n >> 7) & 127) | 128] : []), n & 127])
    const entries = all.map(([tag, data]) => Buffer.concat([Buffer.from([tags.indexOf(tag)]), size(data.length), ...(tag === 'glyf' ? [size(woven.length)] : tag === 'loca' ? [size(0)] : [])]))
    const packed = brotliCompressSync(Buffer.concat(all.map(([tag, data]) => (tag === 'glyf' ? woven : tag === 'loca' ? Buffer.alloc(0) : data))))
    const front = Buffer.concat([Buffer.from('wOF2'), long(0x10000), Buffer.alloc(40), ...entries])
    front.writeUInt16BE(all.length, 12)
    front.writeUInt32BE(12 + 16 * all.length + all.reduce((sum, [, data]) => sum + even(data).length, 0), 16)
    front.writeUInt32BE(packed.length, 20)
    const file = even(Buffer.concat([front, packed]))
    file.writeUInt32BE(file.length, 8)
    return file
  }
  const woff = kind === 'woff'
  const front = woff ? head(44) : Buffer.concat([long(0x10000), words(all.length, ...search(all.length, 16))])
  let at = front.length + all.length * (woff ? 20 : 16)
  const bodies: Buffer[] = []
  const entries = all.map(([tag, data]) => {
    const packed = woff ? deflateSync(data) : data
    const body = packed.length < data.length ? packed : data
    const entry = Buffer.concat([Buffer.from(tag), woff ? long(at, body.length, data.length, sum(data)) : long(sum(data), at, data.length)])
    bodies.push(even(body))
    at += even(body).length
    return entry
  })
  const file = Buffer.concat([front, ...entries, ...bodies])
  if (woff) {
    file.write('wOFF', 0)
    file.writeUInt32BE(0x10000, 4)
    file.writeUInt32BE(file.length, 8)
    file.writeUInt16BE(all.length, 12)
    file.writeUInt32BE(12 + 16 * all.length + all.reduce((sum, [, data]) => sum + even(data).length, 0), 16)
  }
  return file
}

/** Several TrueType fonts in one file. */
export function collection(...fonts: Buffer[]) {
  let at = 12 + fonts.length * 4
  const moved = fonts.map((font) => {
    const own = Buffer.from(font)
    for (let i = 0; i < own.readUInt16BE(4); i++) own.writeUInt32BE(own.readUInt32BE(20 + i * 16) + at, 20 + i * 16)
    const start = at
    at += own.length
    return { own, start }
  })
  return Buffer.concat([Buffer.from('ttcf'), long(0x10000, fonts.length, ...moved.map(({ start }) => start)), ...moved.map(({ own }) => own)])
}

/** An animation that writes `text` in it. */
export const sign = (text: string, { font = {}, doc = {}, ...more }: { font?: { fName?: string; [more: string]: unknown }; doc?: object } = {}) => ({
  v: '5.7.0', w: 200, h: 200, ip: 0, op: 60, fr: 60, ...more,
  fonts: { list: [{ fName: 'Sample-Regular', fFamily: 'Sample', fStyle: 'Regular', ...font }] },
  layers: [{ ty: 5, ind: 1, ip: 0, op: 60, st: 0, ks: { p: { a: 1, k: [{ t: 0, s: [10, 100], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 59, s: [10, 130] }] } }, t: { a: [], m: { g: 1, a: { a: 0, k: [0, 0] } }, p: {}, d: { k: [{ t: 0, s: { s: 60, f: font.fName ?? 'Sample-Regular', t: text, j: 0, tr: 0, lh: 60, ls: 0, fc: [1, 0, 0], ...doc } }] } } }],
})
