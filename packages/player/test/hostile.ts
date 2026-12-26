/**
 * Files of a few KB that ask for hours of drawing or more memory than there is, each by another way to multiply work. What
 * they draw does not matter, but the page and everything else on it have to stay well.
 */
type Json = Record<string, unknown>

const k = (value: unknown) => ({ a: 0, k: value })
const tr = { ty: 'tr', p: k([0, 0]), a: k([0, 0]), s: k([100, 100]), r: k(0), o: k(100) }
const ks = { o: k(90), r: k(0), p: k([500, 500]), a: k([0, 0]), s: k([100, 100]) }
const shapes = (items: Json[], more: Json = {}): Json => ({ ty: 4, ip: 0, op: 60, st: 0, ks, shapes: items, ...more })
const file = (layers: Json[], assets: Json[] = []): Json => ({ v: '5.7.0', fr: 60, ip: 0, op: 60, w: 1000, h: 1000, assets, layers })

const fill = { ty: 'fl', c: k([1, 0, 0]), o: k(50) }
const stroke = { ty: 'st', c: k([0, 0, 1]), o: k(50), w: k(40), lc: 2, lj: 2 }
const ellipse = { ty: 'el', p: k([0, 0]), s: k([300, 300]) }
const box = { ty: 'rc', p: k([0, 0]), s: k([900, 900]), r: k(0) }
const star = { ty: 'sr', sy: 1, p: k([0, 0]), r: k(0), pt: k(1e6), ir: k(100), is: k(0), or: k(400), os: k(0) }
const zigzag = { ty: 'zz', s: k(10), r: k(300), pt: k(2) }
const offset = { ty: 'op', a: k(5), lj: 2, ml: k(4) }
const repeat = (copies: number, step = 1) => ({ ty: 'rp', c: k(copies), o: k(0), m: 1, tr: { ...tr, p: k([step, step]), so: k(100), eo: k(100) } })

/** Compositions within each other, each with some copies of the next, and `last` in the innermost. */
function nested(depth: number, copies: number, last: Json, more: Json[] = []): Json {
  const use = (i: number) =>
    Array.from({ length: copies }, (_, copy) => ({ ty: 0, refId: `${i}`, w: 1000, h: 1000, ip: 0, op: 60, st: 0, ks: { ...ks, p: k([0, 0]) }, ...more[copy] }))
  return file(use(0), Array.from({ length: depth }, (_, i) => ({ id: `${i}`, layers: i < depth - 1 ? use(i + 1) : [last] })))
}

const around = (at: number, radius: number) => [Math.round(radius * Math.cos(at * 0.105)), Math.round(radius * Math.sin(at * 0.105))]
const none = Array.from({ length: 60 }, () => [0, 0])
const spikes = (at: number) => ({ i: none, o: none, v: none.map((_, i) => around(i * 29 + at, 100 + (i & 1) * 300)), c: true })
const thorns = Array.from({ length: 40 }, (_, i) => ({ ty: 'sh', ks: { a: 1, k: [{ t: 0, s: [spikes(i)], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 60, s: [spikes(i + 7)] }] } }))
const mask = { inv: false, mode: 'a', pt: k({ i: none, o: none, v: none.map((_, i) => around(i, 400 + (i & 1) * 400)), c: true }), o: k(50), x: k(20), f: k([40, 40]) }
const stops = Array.from({ length: 300 }, (_, i) => [i / 300, i / 300, 0, 0]).flat()
const blur = { ty: 29, en: 1, ef: [{ ty: 0, v: k(80) }, { ty: 7, v: k(1) }, { ty: 7, v: k(1) }] }
const forever = 'var $bm_rt; var i = 0; while (true) { i = i + Math.sin(i); } $bm_rt = i;'

export const hostile: Record<string, Json> = {
  'copies of an outline with a million corners': file([shapes([star, offset, repeat(1000), stroke])]),
  'zigzags on copies of copies': file([shapes([ellipse, repeat(1000), zigzag, zigzag, repeat(1000), stroke])]),
  'booleans of copies': file([shapes([ellipse, repeat(1000), { ty: 'mm', mm: 5 }, repeat(1000), { ty: 'mm', mm: 5 }, fill])]),
  'booleans that move': file(Array.from({ length: 10 }, () => shapes([...thorns, { ty: 'mm', mm: 4 }, fill]))),
  'dashes on copies': file([shapes([ellipse, repeat(1000), { ...stroke, d: [{ n: 'd', v: k(0.01) }, { n: 'g', v: k(0.01) }] }, repeat(1000)])]),
  'gradients on copies': file([shapes([ellipse, { ty: 'gf', o: k(50), t: 1, s: k([0, 0]), e: k([400, 0]), g: { p: 300, k: k(stops) } }, repeat(1000), repeat(1000, 2)])]),
  'curves next to the canvas': file([shapes([{ ty: 'sh', ks: k({ i: none.map(() => [9e5, 9e5]), o: none.map(() => [-9e5, 9e5]), v: none.map((_, i) => [i & 1 ? 9e5 : -9e5, i * 3 - 90]), c: true }) }, repeat(1000), fill, repeat(1000)])]),
  'blurs in nested compositions': nested(10, 3, shapes([box, fill], { ef: [blur] }), [{ ef: [blur] }, { ef: [blur] }, { ef: [blur] }]),
  'mattes of mattes': nested(15, 2, shapes([ellipse, fill]), [{ td: 1 }, { tt: 1 }]),
  'soft masks in nested compositions': nested(8, 4, shapes([box, fill], { hasMask: true, masksProperties: [mask, mask, mask] })),
  'expressions that never end': nested(8, 4, shapes([ellipse, fill], { ks: { ...ks, r: { ...k(0), x: forever } } })),
}
