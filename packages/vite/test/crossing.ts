const still = (k: unknown) => ({ a: 0, k })
const moving = (from: number[], to: number[]) => ({ a: 1, k: [{ t: 0, s: from, i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } }, { t: 60, s: to }] })
/** A box of 40 that crosses a picture of 200 by 100 and turns once. */
export const crossing = {
  v: '5.7.0', fr: 30, ip: 0, op: 60, w: 200, h: 100, assets: [],
  layers: [{
    ty: 4, ind: 1, ip: 0, op: 60, st: 0,
    ks: { o: still(100), r: moving([0], [360]), p: moving([20, 50, 0], [180, 50, 0]), a: still([0, 0, 0]), s: still([100, 100, 100]) },
    shapes: [{ ty: 'gr', it: [{ ty: 'rc', p: still([0, 0]), s: still([40, 40]), r: still(0) }, { ty: 'fl', c: still([1, 0, 0, 1]), o: still(100) }, { ty: 'tr', o: still(100), r: still(0), p: still([0, 0]), a: still([0, 0]), s: still([100, 100]) }] }],
  }],
}
