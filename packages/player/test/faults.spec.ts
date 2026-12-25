/** Images that cannot be decoded at first, as on phones that are short of memory, and many that want it at once. */
import { expect, test, type Stand } from './helpers.ts'

/** Opens the real engine with a worker in which decoding goes wrong; server.ts tells how. */
async function openWith(stand: Stand, faults: string) {
  await stand.open({ real: true })
  await stand.page.evaluate((faults) => window.bloddie.configure({ workerUrl: `/dist/worker.js?faults=${faults}` }), faults)
}

/** `count` images of one color each, the first from second 1 on and every second another. Before that it is empty. */
const slides = (stand: Stand, count: number, side: number, red = 200) =>
  stand.page.evaluate(([count, side, red]) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side!
    const context = canvas.getContext('2d')!
    const images = Array.from({ length: count! }, (_, i) => {
      context.fillStyle = `rgb(${red},${30 + i * 40},90)`
      context.fillRect(0, 0, side!, side!)
      return { id: `${i}`, w: side, h: side, u: '', p: canvas.toDataURL(), e: 1 }
    })
    const layers = images.map((_, i) => ({ ty: 2, refId: `${i}`, ks: {}, ip: 60 + i * 60, op: 120 + i * 60, st: 0 }))
    return { v: '5.7.0', w: side!, h: side!, ip: 0, op: 60 + count! * 60, fr: 60, assets: images, layers }
  }, [count, side, red])

const seek = (stand: Stand, frame: number) => stand.page.evaluate((frame) => window.players[0]!.seek(frame), frame)

for (const fault of ['fail', 'hang']) {
  test(`a paused animation gets the image it seeks to when decoding ${fault}s once`, async ({ stand }) => {
    await openWith(stand, fault)
    await stand.add({ src: await slides(stand, 1, 100) })
    expect((await stand.waitFor('ready')).warnings).toEqual([])
    await seek(stand, 90)
    await expect.poll(() => stand.pixel(), { timeout: 8000 }).toEqual([200, 30, 90, 255])
  })
}

test('after two failures it goes on without the image, which still comes later', async ({ stand, page }) => {
  const warnings: string[] = []
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()))
  await openWith(stand, 'fail&times=2')
  await stand.add({ src: await slides(stand, 1, 100), autoplay: true })
  await stand.waitFor('complete')
  await seek(stand, 90)
  await expect.poll(() => stand.pixel(), { timeout: 8000 }).toEqual([200, 30, 90, 255])
  expect(warnings).toEqual(['bloddie: Image 0 was skipped: Injected'])
})

test('an image without a sharper version keeps the one it has', async ({ stand, page }) => {
  await openWith(stand, 'ok')
  await stand.add({ src: await slides(stand, 1, 400) })
  await seek(stand, 90)
  await expect.poll(() => stand.pixel()).toEqual([200, 30, 90, 255])
  const seen = await page.evaluate(async () => {
    new BroadcastChannel('faults').postMessage('fail')
    const { canvas } = window.players[0]!
    canvas.style.width = canvas.style.height = '400px'
    const seen = []
    for (const until = performance.now() + 2000; performance.now() < until; ) {
      const { width, data } = await window.pixels(canvas)
      seen.push([width, data[3]])
      await new Promise((done) => setTimeout(done, 50))
    }
    return seen
  })
  expect(seen.at(-1)).toEqual([400, 255])
  expect(seen.filter(([, alpha]) => alpha !== 255)).toEqual([])
})

/**
 * Eight animations are sought, played, resized, scrolled away and hidden at random, then paused on some image each. With
 * large canvases they show more than there is memory for.
 */
for (const [what, side, faults] of [['with faults', 100, 'ok,fail,hang,slow'], ['short of memory', 700, 'ok,slow']] as const) {
  for (const seed of [1, 2]) {
    test(`whatever happens on the way, all end up with the right image, ${what} (${seed})`, async ({ stand, page }) => {
      test.setTimeout(60_000)
      await openWith(stand, `${faults}&seed=${seed}`)
      for (let i = 0; i < 8; i++) {
        const src = await slides(stand, 5, side === 100 ? 500 : 1500, 20 + i * 28)
        await stand.add({ src, loop: true, autoplay: i % 2 === 0, maxPixels: 1e7 }, { size: side, top: i * 20, css: `left:${i * side * 0.2}px` })
      }
      const want = await page.evaluate(async ([seed, side]) => {
        let state = seed! * 7919
        const random = (below: number) => ((state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff) >>> 8) % below
        const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
        const hide = (hidden: boolean) => {
          Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
          document.dispatchEvent(new Event('visibilitychange'))
        }
        document.body.style.height = '6000px'
        for (const until = performance.now() + 4000; performance.now() < until; await sleep(random(80))) {
          const player = window.players[random(8)]!
          const what = random(12)
          if (what < 5) player.seek(random(360))
          else if (what < 7) player.canvas.style.width = player.canvas.style.height = `${side! / 2 + random(side! * 1.5)}px`
          else if (what === 7) player.play()
          else if (what === 8) player.pause()
          else if (what === 9) {
            hide(true)
            await sleep(random(60))
            hide(false)
          } else if (what === 10) {
            scrollTo(0, 5000)
            await sleep(random(200))
            scrollTo(0, 0)
          }
        }
        return window.players.map((player, i) => {
          const image = random(5)
          player.pause()
          player.seek(90 + image * 60)
          return [20 + i * 28, 30 + image * 40, 90, 255]
        })
      }, [seed, side])
      const all = async () => {
        const pixels = []
        for (let i = 0; i < 8; i++) pixels.push(await stand.pixel(i))
        return pixels
      }
      await expect.poll(all, { timeout: 25_000 }).toEqual(want)
      expect(await stand.events('error')).toEqual([])
    })
  }
}
