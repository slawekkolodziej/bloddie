/** Compiled files that something has damaged on the way. Whoever draws them may refuse, but not be busy for good. */
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { convertHere } from '../src/compiler.ts'

const k = (value: unknown) => ({ a: 0, k: value })
const ease = { i: { x: 0.6, y: 1 }, o: { x: 0.3, y: 0 } }
const moving = (...all: unknown[]) => ({ a: 1, k: all.map((s, i) => ({ t: i * 20, s, ...ease })) })
const square = (r: number) => ({ i: [[0, r], [0, 0], [0, 0]], o: [[0, 0], [r, 0], [0, 0]], v: [[-r, -r], [r, -r], [r, r]], c: true })
const file = {
  v: '5.7.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, assets: [],
  layers: [{
    ty: 4, ip: 0, op: 50, st: 0, ks: { o: moving([100], [40]), r: moving([0], [90]), p: moving([20, 20, 0], [80, 80, 0]), a: k([0, 0]), s: k([100, 100]) },
    shapes: [
      { ty: 'sh', ks: moving([square(10)], [square(30)], [square(5)]) },
      { ty: 'gf', o: k(100), t: 1, s: k([0, 0]), e: k([30, 0]), g: { p: 2, k: k([0, 1, 0, 0, 1, 0, 0, 1]) } },
      { ty: 'st', c: k([0, 0, 1]), o: k(50), w: k(4), lc: 2, lj: 2, d: [{ n: 'd', v: k(5) }, { n: 'g', v: k(3) }] },
    ],
  }],
}

test('a compiled file with any byte changed is drawn or refused at once', async ({ browserName }, info) => {
  test.skip(browserName !== 'chromium', 'needs no browser')
  const { film } = await convertHere(Buffer.from(JSON.stringify(file)), { film: true })
  const path = info.outputPath('film')
  writeFileSync(path, film!.data)
  // Nothing in this process could stop it, so another one has to do it.
  const script = `
    const { read } = await import(${JSON.stringify(new URL('../../tiny/src/draw.ts', import.meta.url).href)})
    const context = (canvas) => new Proxy({ canvas }, { get: (own, name) => own[name] ?? (() => ({ addColorStop() {} })), set: () => true })
    globalThis.OffscreenCanvas = class { getContext() { return context(this) } }
    globalThis.Path2D = class { moveTo() {} lineTo() {} bezierCurveTo() {} closePath() {} }
    const whole = new Uint8Array(require('fs').readFileSync(${JSON.stringify(path)}))
    const draw = (data) => { const it = read(data); for (const frame of [0, 15, 45]) it.draw(context({ width: 100, height: 100 }), frame, [1, 0, 0, 1, 0, 0]) }
    draw(whole)
    let refused = 0
    for (let i = 0; i < whole.length; i++) for (const byte of [0, 3, 127, 128, 255]) {
      const data = whole.slice().fill(byte, i, i + 1 + byte % 4)
      try { draw(data) } catch { refused++ }
    }
    console.log(String(refused))`
  const refused = execFileSync(process.execPath, ['--max-old-space-size=512', '--input-type=module', '-e', `import { createRequire } from 'node:module'; const require = createRequire('/');${script}`], { timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] })
  expect(Number(refused)).toBeGreaterThan(100)
})
