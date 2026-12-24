/**
 * What `<bloddie-tiny>` does in a page, in every browser that is there: node test/element.ts [draw|raster]
 * It counts the frames that the worker asks for, and looks at pixels.
 */
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const playwright = createRequire(here('../../visual/package.json'))('playwright') as typeof import('playwright')
const backend = process.argv[2] ?? 'draw'
const temp = mkdtempSync(join(tmpdir(), 'tiny-'))
/** A red square of a quarter of the picture that goes from left to right in a second, 100 x 100 at 50 frames a second. */
const film = {
  v: '5.5.0', fr: 50, ip: 0, op: 50, w: 100, h: 100, assets: [],
  layers: [{ ty: 4, ip: 0, op: 50, st: 0, ks: { p: { a: 1, k: [{ t: 0, s: [25, 50], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 50, s: [75, 50] }] } },
    shapes: [{ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [50, 50] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 } }, { ty: 'tr' }] }] }],
}
writeFileSync(join(temp, 'in.json'), JSON.stringify(film))
execFileSync(here('../dist/flatcli'), [join(temp, 'a.fl'), join(temp, 'in.json')])
const data = deflateRawSync(readFileSync(join(temp, 'a.fl')))
const count = `let asked = 0; const ask = self.requestAnimationFrame.bind(self); self.requestAnimationFrame = (f) => ask((t) => { asked++; f(t) })
new BroadcastChannel('ask').onmessage = () => new BroadcastChannel('answer').postMessage(asked)
let last; const get = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (...a) { return (last = get.apply(this, a)) }
new BroadcastChannel('row').onmessage = () => { const { width, height } = last.canvas; new BroadcastChannel('pixels').postMessage(last.getImageData(0, height / 2, width, 1)) };\n`
const server = createServer((request, response) => {
  const path = request.url!.slice(1)
  const send = (type: string, body: string | Buffer) => response.writeHead(200, { 'content-type': type }).end(body)
  if (path === 'a.fl') return send('application/octet-stream', data)
  // Imports come first anyway, and neither file has any.
  if (path === 'worker.js') return send('text/javascript', count + readFileSync(here(`../dist/worker${backend === 'raster' ? '.raster' : ''}.js`), 'utf8'))
  const file = here('../dist/' + path)
  if (path && existsSync(file)) return send(path.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', readFileSync(file))
  send('text/html', `<!doctype html><body style="margin:0"><script type="module" src="index.js"></script>
    <bloddie-tiny id="a" src="a.fl" style="width:200px;height:200px"></bloddie-tiny><div style="height:5000px"></div>`)
}).listen(0)
const url = `http://localhost:${(server.address() as { port: number }).port}/`

let failed = 0
for (const name of ['chromium', 'firefox', 'webkit'] as const) {
  const kind = playwright[name]
  if (!existsSync(kind.executablePath())) {
    console.log(`${name}: not installed`)
    continue
  }
  const browser = await kind.launch()
  const open = async (options = {}, prepare = '') => {
    const page = await (await browser.newContext({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 2, ...options })).newPage()
    if (prepare) await page.addInitScript(prepare)
    await page.addInitScript(() => {
      ;(window as any).ready = new Promise<void>((done) => addEventListener('ready', () => done(), { capture: true, once: true }))
    })
    page.on('pageerror', (e) => console.log(`  ${e}`))
    await page.goto(url)
    await page.evaluate(() => (window as any).ready)
    return page
  }
  type Page = Awaited<ReturnType<typeof open>>
  const asked = (page: Page) => page.evaluate(() => new Promise<number>((done) => {
    new BroadcastChannel('answer').onmessage = (e) => done(e.data)
    new BroadcastChannel('ask').postMessage(0)
  }))
  const during = async (page: Page, ms: number) => {
    const before = await asked(page)
    await page.waitForTimeout(ms)
    return (await asked(page)) - before
  }
  /** Where the square starts and ends, in parts of the width of the element, and whether its edge is sharp. */
  const square = async (page: Page, size = 200) => {
    // Screenshots of WebKit on Linux have nothing of what workers draw, not even a plain rectangle, so its worker is asked.
    const shot = name === 'webkit' ? '' : (await page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } })).toString('base64')
    return page.evaluate(async (shot) => {
      let row: ImageData
      if (shot) {
        const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + shot)).blob())
        const c = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height }).getContext('2d')!
        c.drawImage(picture, 0, 0)
        row = c.getImageData(0, picture.height / 2, picture.width, 1)
      } else
        row = await new Promise((done) => {
          new BroadcastChannel('pixels').onmessage = (e) => done(e.data)
          new BroadcastChannel('row').postMessage(0)
        })
      const { width, data } = row
      const at = [...Array(width).keys()]
      const red = at.filter((x) => data[x * 4]! > 200 && data[x * 4 + 1]! < 100 && data[x * 4 + 3]! > 200)
      return { from: red[0]! / width, to: (red.at(-1)! + 1) / width, soft: at.filter((x) => (shot ? data[x * 4 + 1]! >= 100 && data[x * 4 + 1]! < 250 : data[x * 4 + 3]! > 5 && data[x * 4 + 3]! < 200)).length }
    }, shot)
  }
  const test = async (title: string, run: () => Promise<void>) => {
    try {
      await run()
      console.log(`${name}: ok   ${title}`)
    } catch (e) {
      failed++
      console.log(`${name}: FAIL ${title}: ${(e as Error).message.split('\n').slice(0, 6).join(' ')}`)
    }
  }
  const near = (a: number, b: number, off = 0.02) => assert(Math.abs(a - b) <= off, `${a} is not ${b}`)
  const call = (page: Page, code: string) => page.evaluate(`document.querySelector('#a').${code}`)

  await test('plays and loops', async () => {
    const page = await open()
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` })
    assert((await during(page, 1500)) > 20)
    const a = await square(page)
    await page.waitForTimeout(300)
    const b = await square(page)
    assert(a.from !== b.from)
    near(a.to - a.from, 0.5)
  })
  await test('asks for no frames when paused, and seeks', async () => {
    const page = await open()
    await call(page, 'pause()')
    await call(page, 'seek(0.5)')
    await page.waitForTimeout(200)
    near((await square(page)).from, 0.25)
    assert.equal(await during(page, 500), 0)
    await call(page, 'play()')
    assert((await during(page, 500)) > 5)
  })
  await test('is sharp at the size it gets', async () => {
    const page = await open()
    await call(page, 'pause()')
    await call(page, 'seek(0.5)')
    await call(page, `style = 'width:360px;height:360px'`)
    await page.waitForTimeout(300)
    const s = await square(page, 360)
    near(s.from, 0.25)
    near(s.to, 0.75)
    assert(s.soft <= 2, `${s.soft} soft pixels`)
  })
  await test('stops while it cannot be seen, and goes on from there', async () => {
    const page = await open()
    await page.evaluate(() => scrollTo(0, 3000))
    await page.waitForTimeout(300)
    assert.equal(await during(page, 500), 0)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(200)
    assert((await during(page, 500)) > 5)
  })
  await test('stands still for who wants less motion', async () => {
    const page = await open({ reducedMotion: 'reduce' })
    await page.waitForTimeout(300)
    assert.equal(await during(page, 500), 0)
    near((await square(page)).from, 0.25)
  })
  await test('ends at the end without a loop', async () => {
    const page = await open({}, `addEventListener('DOMContentLoaded', () => {}, true); new MutationObserver((l, o) => { const e = document.querySelector('#a'); if (e) { e.setAttribute('loop', 'false'); o.disconnect() } }).observe(document, { childList: true, subtree: true })`)
    await page.waitForTimeout(1500)
    assert.equal(await during(page, 500), 0)
    near((await square(page)).from, 0.5)
  })
  await test('can be removed and put back', async () => {
    const page = await open()
    await page.evaluate(() => { (window as any).e = document.querySelector('#a'); (window as any).e.remove() })
    await page.waitForTimeout(200)
    assert.equal(await during(page, 300), 0)
    await page.evaluate(() => document.body.prepend((window as any).e))
    await page.waitForTimeout(500)
    const s = await square(page)
    near(s.to - s.from, 0.5)
    assert((await during(page, 500)) > 5)
  })
  await browser.close()
}
server.close()
process.exit(failed ? 1 : 0)
