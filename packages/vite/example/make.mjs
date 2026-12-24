/** Writes the animations of this example, so that they belong to nobody else. `node make.mjs` */
import { writeFileSync } from 'node:fs'

const still = (k) => ({ a: 0, k })
const ease = { i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }
/** Values at frames, eased. */
const moving = (...keys) => ({ a: 1, k: keys.map(([t, ...s]) => ({ t, s, ...ease })) })
const ellipse = (w, h) => ({ ty: 'el', p: still([0, 0]), s: still([w, h]) })
const rect = (w, h, r = 0) => ({ ty: 'rc', p: still([0, 0]), s: still([w, h]), r: still(r) })
const fill = (hex) => ({ ty: 'fl', o: still(100), r: 1, c: still([0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(1)) })
const stroke = (hex, w) => ({ ty: 'st', o: still(100), w: still(w), lc: 2, lj: 2, c: fill(hex).c })
const gradient = (a, b, r) => ({ ty: 'gf', o: still(100), r: 1, t: 1, s: still([0, -r]), e: still([0, r]), g: { p: 2, k: still([0, ...fill(a).c.k.slice(0, 3), 1, ...fill(b).c.k.slice(0, 3)]) } })
const trim = (s, e) => ({ ty: 'tm', s, e, o: still(0), m: 1 })
const group = (it, tr = {}) => ({ ty: 'gr', it: [...it, { ty: 'tr', p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100), ...tr }] })
const layer = (nm, shapes, ks) => ({ ty: 4, nm, ip: 0, op: 180, st: 0, ks: { p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100), ...ks }, shapes })
const file = (w, h, layers) => ({ v: '5.9.0', fr: 60, ip: 0, op: 180, w, h, nm: 'example', ddd: 0, assets: [], layers: layers.map((l, i) => ({ ind: i + 1, ...l })) })

const cloud = (x, y, by, size) =>
  layer('cloud', [group([ellipse(70, 70), ellipse(0, 0), fill('ffffff')], { p: still([-40, 0]) }), group([ellipse(100, 100), fill('ffffff')], { p: still([10, -18]) }), group([rect(170, 50, 25), fill('ffffff')], { p: still([5, 12]) })], {
    p: moving([0, x, y], [90, x + by, y], [180, x, y]), s: still([size, size]), o: still(92),
  })
const hill = (hex, x, y, w, h) => layer('hill', [group([ellipse(w, h), fill(hex)])], { p: still([x, y]) })
const ray = (i) => group([rect(10, 46, 5), fill('ffd166')], { a: still([0, 122]), r: still(i * 30) })

writeFileSync(new URL('hero.json', import.meta.url), JSON.stringify(file(960, 540, [
  cloud(230, 150, 60, 100),
  cloud(740, 110, -80, 75),
  layer('balloon', [
    group([rect(44, 34, 8), fill('8d5524')], { p: still([0, 118]) }),
    group([{ ty: 'sh', ks: still({ c: false, v: [[-40, 48], [-18, 102]], i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]] }) }, { ty: 'sh', ks: still({ c: false, v: [[40, 48], [18, 102]], i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]] }) }, stroke('5b3a1a', 3)]),
    group([ellipse(52, 150), fill('ffffff')]),
    group([ellipse(150, 150), gradient('ff6b6b', 'c9184a', 75)]),
  ], { p: moving([0, 480, 250], [90, 480, 205], [180, 480, 250]), r: moving([0, -4], [90, 4], [180, -4]) }),
  hill('2a9d5c', 220, 620, 900, 380),
  hill('40b878', 760, 640, 980, 440),
  layer('sun', [...Array.from({ length: 12 }, (_, i) => ray(i)), group([ellipse(150, 150), fill('ffb703')])], { p: still([810, 190]), r: { a: 1, k: [{ t: 0, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 180, s: [30] }] } }),
  layer('sky', [group([rect(960, 540), gradient('8ecae6', 'e9f5fb', 270)])], { p: still([480, 270]) }),
])))
writeFileSync(new URL('check.json', import.meta.url), JSON.stringify(file(200, 200, [
  layer('tick', [group([{ ty: 'sh', ks: still({ c: false, v: [[-38, 2], [-10, 30], [40, -28]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]] }) }, stroke('ffffff', 14), trim(still(0), moving([0, 100], [60, 0], [120, 100])) ])], { p: still([100, 100]) }),
  layer('disc', [group([ellipse(160, 160), fill('2a9d5c')])], { p: still([100, 100]), s: moving([0, 100, 100], [60, 92, 92], [120, 100, 100]) }),
])))
/** Turns all the time, once in `op` frames. */
const turning = (by) => ({ a: 1, k: [{ t: 0, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 180, s: [by] }] })
const ring = (r) => group([ellipse(2 * r, 2 * r), stroke('3d4f7c', 3)])
writeFileSync(new URL('orbit.json', import.meta.url), JSON.stringify(file(400, 400, [
  { ...layer('moon', [group([ellipse(22, 22), fill('dfe7fd')])], { p: still([0, -44]) }), ind: 1, parent: 2 },
  { ...layer('moon path', [], { p: still([0, -130]), r: turning(1080) }), ind: 2, parent: 4 },
  { ...layer('planet', [group([ellipse(56, 56), gradient('80ffdb', '4895ef', 28)])], { p: still([0, -130]) }), ind: 3, parent: 4 },
  { ...layer('planet path', [], { p: still([200, 200]), r: turning(360) }), ind: 4 },
  { ...layer('comet', [group([rect(46, 12, 6), fill('ff70a6')], { p: still([0, -178]) })], { p: still([200, 200]), r: turning(-720) }), ind: 5 },
  { ...layer('sun', [group([ellipse(110, 110), gradient('ffd60a', 'ff8500', 55)])], { p: still([200, 200]), s: moving([0, 100, 100], [45, 112, 112], [90, 100, 100], [135, 112, 112], [180, 100, 100]) }), ind: 6 },
  { ...layer('space', [group([rect(400, 400, 40), fill('1b2340')]), ring(130), ring(178)].reverse(), { p: still([200, 200]) }), ind: 7 },
])))
const card = (i, hex) =>
  layer('card', [group([rect(150, 14, 7), fill('ffffff')], { p: still([-10, -34]) }), group([rect(180, 10, 5), fill('ffffff')], { p: still([5, 0]), o: still(60) }), group([rect(120, 10, 5), fill('ffffff')], { p: still([-25, 26]), o: still(60) }), group([rect(250, 130, 18), fill(hex)])], {
    p: moving([10 * i, 200, 460], [40 + 10 * i, 200, 110 + 45 * i], [130 + 10 * i, 200, 110 + 45 * i], [155 + 10 * i, 200, -90]),
    r: moving([10 * i, 25], [40 + 10 * i, 6 - 6 * i]), s: moving([10 * i, 50, 50], [40 + 10 * i, 100, 100]), o: moving([10 * i, 0], [25 + 10 * i, 100]),
  })
writeFileSync(new URL('cards.json', import.meta.url), JSON.stringify(file(400, 360, [card(2, '7b2cbf'), card(1, 'ef476f'), card(0, '118ab2'), layer('table', [group([rect(400, 360), fill('f1f3f8')])], { p: still([200, 180]) })])))
