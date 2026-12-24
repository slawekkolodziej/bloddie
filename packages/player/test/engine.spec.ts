/** The shipped worker with the real engine. Everything else is tested with the fake one. */
import { expect, test } from './helpers.ts'

const file = (name: string) => `/corpus/android/lottiefiles/${name}.json`

test('draws, plays, seeks and resizes', async ({ stand, page }) => {
  await stand.open({ real: true })
  await stand.add({ src: file('emoji_wink') }, { size: 200 })
  const info = await stand.waitFor('ready')
  expect(info.lastFrame).toBeGreaterThan(info.firstFrame)
  await page.evaluate((frame) => window.players[0]!.seek(frame), (info.firstFrame + info.lastFrame) / 2)
  // The yellow of the face.
  await expect.poll(async () => (await stand.pixel())[0]).toBeGreaterThan(200)
  expect((await stand.pixel())[3]).toBe(255)
  await page.evaluate(() => {
    window.players[0]!.setSpeed(4)
    window.players[0]!.play()
  })
  await stand.waitFor('complete')
})

test('loops, bounces and reverses', async ({ stand, page }) => {
  await stand.open({ real: true })
  await stand.add({ src: file('clock'), autoplay: true, loop: true, bounce: true, speed: 20, direction: -1 })
  await stand.waitFor('ready')
  const loops = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const seen: number[] = []
        window.players[0]!.on('loop', (count) => seen.push(count) === 3 && resolve(seen))
      }),
  )
  expect(loops[2]).toBeGreaterThan(loops[0]!)
})

test('opens a .lottie archive', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: '/corpus/android/Tests/Heart.lottie', autoplay: true, loop: true })
  expect((await stand.waitFor('ready')).width).toBeGreaterThan(0)
})

test('works under a strict Content-Security-Policy, engine included', async ({ stand, page }) => {
  const violations: string[] = []
  page.on('console', (message) => /Content.Security.Policy/i.test(message.text()) && violations.push(message.text()))
  await page.goto('/page?strict')
  await page.evaluate(async () => {
    const url = '/dist/index.js'
    window.bloddie = await import(url)
    window.players = []
    window.events = []
    window.bloddie.configure({ workerUrl: '/dist/worker.js?strict' })
  })
  await stand.add({ src: file('clock') })
  await stand.waitFor('ready')
  expect(violations).toEqual([])
})

test('takes an engine served with the wrong content type', async ({ stand, page }) => {
  await stand.open({ real: true })
  await page.evaluate(() => window.bloddie.configure({ wasmUrl: '/dist/engine.wasm?type=text/plain' }))
  await stand.add({ src: file('clock') })
  await stand.waitFor('ready')
})

test('garbage gives errors, not a broken engine', async ({ stand }) => {
  await stand.open({ real: true })
  const garbage = ['{}', '{"layers":3}', '{"w":1e99,"h":-1,"fr":0,"layers":[]}', `{"layers":${'['.repeat(50_000)}`]
  for (const [i, src] of garbage.entries()) await stand.add({ src }, { top: i * 50, size: 50 })
  await stand.add({ src: file('clock'), autoplay: true, loop: true }, { top: 300 })
  await stand.waitFor('ready', garbage.length)
  await expect.poll(async () => (await stand.during(300)).renders).toBeGreaterThan(5)
  expect((await stand.events('error')).length).toBeGreaterThan(1)
})
