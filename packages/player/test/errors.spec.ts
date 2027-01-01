import { expect, file, test } from './helpers.ts'

const engines = (page: import('@playwright/test').Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new BroadcastChannel('fake-answer').onmessage = ({ data }) => resolve(data)
        new BroadcastChannel('fake').postMessage('ping')
      }),
  )

test('a file that is missing or not a Lottie gives an error, and the others play', async ({ stand }) => {
  await stand.open()
  await stand.add({ src: '/corpus/nothing.json' })
  await stand.add({ src: '{ "nope' }, { top: 100 })
  await stand.add({ src: file(), autoplay: true, loop: true }, { top: 200 })
  expect(await stand.waitFor('error', 0)).toContain('404')
  expect(await stand.waitFor('error', 1)).toContain('not a Lottie file')
  await stand.waitFor('ready', 2)
  await expect.poll(async () => (await stand.during(200)).renders).toBeGreaterThan(3)
})

test('a trap stops one animation and nothing else', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ fake: { trap: 'render', at: 10 } }), autoplay: true })
  await stand.add({ src: file(), autoplay: true, loop: true }, { top: 100 })
  await stand.waitFor('error', 0)
  await expect.poll(async () => (await stand.during(200)).renders).toBeGreaterThan(3)
  expect(await stand.events('error')).toHaveLength(1)
  expect(await engines(page)).toBe(1)
})

test('a trap that breaks the engine gets a new one, and healthy animations go on where they were', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ op: 200 }), autoplay: true })
  await expect.poll(() => stand.frame(0)).toBeGreaterThan(40)
  await stand.add({ src: file({ op: 77, ip: 70 }) }, { top: 100 })
  await stand.waitFor('ready', 1)
  await stand.add({ src: file({ fake: { trap: 'tick', fatal: true } }), autoplay: true }, { top: 200 })
  await stand.waitFor('error', 2)
  await expect.poll(() => engines(page)).toBe(2)
  await page.waitForTimeout(200)
  expect(await stand.frame(0)).toBeGreaterThan(40)
  expect(await stand.frame(1)).toBe(70)
  await stand.waitFor('complete', 0)
  expect(await stand.events('error')).toHaveLength(1)
  expect(await stand.events('ready')).toHaveLength(2 + 1)
})

test('a bad option is reported without stopping the animation', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true, segment: 'nowhere' })
  expect(await stand.waitFor('error')).toContain('no marker named "nowhere"')
  await page.evaluate(() => window.players[0]!.setSlot('color', { k: [1, 0, 0] }))
  await expect.poll(async () => (await stand.events('error')).length).toBe(2)
  expect((await stand.events('error'))[1]).toContain('Unknown or unused slot "color"')
  await expect.poll(async () => (await stand.during(200)).renders).toBeGreaterThan(3)
})

test('a worker that cannot load is an error with a way out', async ({ stand, page }) => {
  await stand.open()
  await page.evaluate(() => window.bloddie.configure({ workerUrl: '/nowhere.js' }))
  await stand.add({ src: file() })
  expect(await stand.waitFor('error')).toContain('configure()')
  await stand.add({ src: file() }, { top: 100 })
  expect(await stand.waitFor('error', 1)).toContain('configure()')
})

test('a canvas somebody else uses is an error', async ({ stand, page }) => {
  await stand.open()
  const message = await page.evaluate(async (src) => {
    const canvas = document.body.appendChild(document.createElement('canvas'))
    canvas.getContext('2d')
    const player = new window.bloddie.Player(canvas, { src })
    return new Promise((resolve) => player.on('error', (error) => resolve(error.message)))
  }, file())
  expect(message).toContain('already has a context')
})

test('too much work slows down the expensive animations, not the cheap ones', async ({ stand, page }) => {
  await stand.open()
  for (let i = 0; i < 3; i++) await stand.add({ src: file({ fake: { slow: 9 } }), autoplay: true, loop: true, adaptiveResolution: false }, { top: i * 100 })
  await stand.add({ src: file(), autoplay: true, loop: true }, { top: 300 })
  await stand.waitFor('ready', 3)
  await page.waitForTimeout(2500)
  const seen = await page.evaluate(async () => {
    const counts = [0, 0, 0, 0]
    window.players.forEach((player, index) => player.on('frame', () => counts[index]!++))
    await new Promise((resolve) => setTimeout(resolve, 1500))
    return counts
  })
  const cheap = seen[3]!
  for (const slow of seen.slice(0, 3)) {
    expect(slow).toBeLessThan(cheap * 0.7)
    expect(slow).toBeGreaterThan(cheap * 0.2)
  }
  // 27 ms of work per refresh would have left little of this.
  expect(cheap).toBeGreaterThan(65)
})

test('a frame that takes longer than a refresh is shown at an even half of the rate', async ({ stand, page }) => {
  await stand.open()
  const refresh = await page.evaluate(async () => {
    const times: number[] = []
    for (let i = 0; i < 30; i++) times.push(await new Promise(requestAnimationFrame))
    return (times.at(-1)! - times[0]!) / 29
  })
  // More than one refresh, and well within two.
  const fr = 1000 / refresh
  await stand.add({ src: file({ fr, op: 100_000, fake: { slow: refresh * 1.2 } }), autoplay: true, loop: true, adaptiveResolution: false })
  await stand.waitFor('ready')
  await page.waitForTimeout(2000)
  // The file has a frame for each refresh. So their numbers tell how many refreshes lie between two that were shown, by
  // the clock of the worker and however late the page hears of it.
  const frames = await page.evaluate(async () => {
    const frames: number[] = []
    window.players[0]!.on('frame', (frame) => frames.push(frame))
    await new Promise((resolve) => setTimeout(resolve, 4000))
    return frames
  })
  const steps = frames.slice(1).map((frame, i) => frame - frames[i]!)
  // Now and then it tries every refresh for half a second, which is too much. In between, all steps are the same.
  let even = 0
  let longest = 0
  for (const step of steps) longest = Math.max(longest, (even = Math.abs(step - 2) < 0.3 ? even + 1 : 0))
  const usual = [...steps].sort((a, b) => a - b)[steps.length >> 1]!
  console.log(`one frame every ${usual.toFixed(2)} refreshes of ${refresh.toFixed(1)} ms, ${longest} times in a row`)
  expect(Math.abs(usual - 2)).toBeLessThan(0.3)
  // Without ever longer waits between the tries it would be less than 20.
  expect(longest).toBeGreaterThan(25)
})
