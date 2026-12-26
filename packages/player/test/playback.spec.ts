import { expect, file, test } from './helpers.ts'

test('plays once and reports the end', async ({ stand }) => {
  await stand.open()
  await stand.add({ src: file({ op: 20 }), autoplay: true })
  await stand.waitFor('complete')
  await expect.poll(() => stand.frame()).toBe(19)
  expect(await stand.events('complete')).toHaveLength(1)
})

test('sleeps completely when nothing plays', async ({ stand }) => {
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true })
  await stand.add({ src: file() }, { top: 100 })
  await stand.waitFor('ready', 1)
  await expect.poll(async () => (await stand.during(200)).wakeups).toBeGreaterThan(5)
  await stand.page.evaluate(() => window.players[0]!.pause())
  await stand.page.waitForTimeout(100)
  expect(await stand.during(1000)).toEqual({ wakeups: 0, renders: 0 })
})

test('stops when scrolled away and goes on from the same frame', async ({ stand, page }) => {
  await stand.open()
  await page.evaluate(() => (document.body.style.height = '9000px'))
  await stand.add({ src: file({ op: 250 }), autoplay: true })
  await expect.poll(() => stand.frame()).toBeGreaterThan(10)
  await stand.scroll(4000)
  await page.waitForTimeout(150)
  const frame = await stand.frame()
  expect(await stand.during(1200)).toEqual({ wakeups: 0, renders: 0 })
  await stand.scroll(0)
  await expect.poll(() => stand.frame()).toBeGreaterThan(frame)
  // 1.2 s away would have been 72 frames.
  expect(await stand.frame()).toBeLessThan(frame + 50)
})

test('offscreen "continue" is at the right frame on return without having drawn', async ({ stand, page }) => {
  await stand.open()
  await page.evaluate(() => (document.body.style.height = '9000px'))
  await stand.add({ src: file({ op: 250 }), autoplay: true, offscreen: 'continue' })
  await expect.poll(() => stand.frame()).toBeGreaterThan(5)
  await stand.scroll(4000)
  await page.waitForTimeout(150)
  const frame = await stand.frame()
  expect(await stand.during(1500)).toEqual({ wakeups: 0, renders: 0 })
  await stand.scroll(0)
  await expect.poll(() => stand.frame()).toBeGreaterThan(frame + 85)
})

test('offscreen "render" keeps drawing', async ({ stand, page }) => {
  await stand.open()
  await page.evaluate(() => (document.body.style.height = '9000px'))
  await stand.add({ src: file(), autoplay: true, loop: true, offscreen: 'render' })
  await stand.waitFor('ready')
  await stand.scroll(4000)
  await page.waitForTimeout(150)
  expect((await stand.during(500)).renders).toBeGreaterThan(5)
})

test('stops in a hidden tab, whatever offscreen says', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ op: 250 }), autoplay: true, offscreen: 'render' })
  await expect.poll(() => stand.frame()).toBeGreaterThan(5)
  await stand.hide(true)
  await page.waitForTimeout(100)
  const frame = await stand.frame()
  expect(await stand.during(1000)).toEqual({ wakeups: 0, renders: 0 })
  await stand.hide(false)
  await expect.poll(() => stand.frame()).toBeGreaterThan(frame)
  expect(await stand.frame()).toBeLessThan(frame + 45)
})

test('hiddenTab "continue" counts the time, even many loops of it', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ op: 30 }), autoplay: true, loop: 100, hiddenTab: 'continue' })
  await stand.waitFor('ready')
  await page.evaluate(() => window.players[0]!.on('loop', (count) => window.events.push([0, 'loop', count])))
  await stand.waitFor('loop')
  await stand.hide(true)
  await page.waitForTimeout(100)
  const before = (await stand.events('loop')).at(-1)![2] as number
  await page.waitForTimeout(2100)
  await stand.hide(false)
  await expect.poll(async () => (await stand.events('loop')).at(-1)![2]).toBeGreaterThanOrEqual(before + 4)
})

test('seek, segments, markers and speed', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ op: 200, markers: [{ cm: 'middle', tm: 90, dr: 20 }] }) })
  expect((await stand.waitFor('ready')).markers).toEqual([{ name: 'middle', start: 90, duration: 20 }])
  await page.evaluate(() => window.players[0]!.seek(77))
  await expect.poll(() => stand.frame()).toBe(77)
  await page.evaluate(() => window.players[0]!.setSegment('middle'))
  await expect.poll(() => stand.frame()).toBe(90)
  await page.evaluate(() => window.players[0]!.play())
  await stand.waitFor('complete')
  await expect.poll(() => stand.frame()).toBe(109)
  await page.evaluate(() => {
    window.players[0]!.setSegment(null)
    window.players[0]!.setSpeed(0)
    window.players[0]!.seek(10)
    window.players[0]!.play()
  })
  await page.waitForTimeout(200)
  expect(await stand.frame()).toBe(10)
})

test('what stands still says on which frame it was put', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ op: 200 }) })
  await stand.waitFor('ready')
  await page.evaluate(() => window.players[0]!.on('frame', (frame) => window.events.push([0, 'frame', frame])))
  const said = async () => (await stand.events('frame')).map(([, , frame]) => frame)
  await page.evaluate(() => window.players[0]!.seek(77))
  await expect.poll(said).toEqual([77])
  await page.evaluate(() => window.players[0]!.setSegment([120, 121]))
  await expect.poll(said).toEqual([77, 120])
  // It is there already.
  await page.evaluate(() => (window.players[0]!.pause(), window.players[0]!.seek(120)))
  await page.waitForTimeout(200)
  expect(await said()).toEqual([77, 120])
  await page.evaluate(() => (window.players[0]!.setSegment(null), window.players[0]!.stop()))
  await expect.poll(async () => (await said()).at(-1)).toBe(0)
})

test('frame events cost messages only while somebody listens', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true })
  await stand.waitFor('ready')
  const count = await page.evaluate(async () => {
    let frames = 0
    const off = window.players[0]!.on('frame', () => frames++)
    await new Promise((resolve) => setTimeout(resolve, 400))
    off()
    await new Promise((resolve) => setTimeout(resolve, 100))
    const heard = frames
    await new Promise((resolve) => setTimeout(resolve, 300))
    return { heard, after: frames - heard }
  })
  expect(count.heard).toBeGreaterThan(5)
  expect(count.after).toBe(0)
})

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('shows a still that is not blank, and play() still plays', async ({ stand, page }) => {
    await stand.open()
    // Its middle is empty, so the still is taken from three quarters in.
    await stand.add({ src: file({ op: 100, fake: { blankBefore: 60 } }), autoplay: true, loop: true })
    await expect.poll(() => stand.frame()).toBe(75)
    expect((await stand.during(300)).renders).toBe(0)
    await page.evaluate(() => window.players[0]!.play())
    // From the start, not from the still.
    await expect.poll(async () => (await stand.pixel())[3]).toBe(0)
  })

  test('can be ignored', async ({ stand }) => {
    await stand.open()
    await stand.add({ src: file(), autoplay: true, loop: true, reducedMotion: 'ignore' })
    await stand.waitFor('ready')
    await expect.poll(async () => (await stand.during(300)).renders).toBeGreaterThan(5)
  })

  test('follows the setting when it changes', async ({ stand, page }) => {
    await stand.open()
    await stand.add({ src: file(), autoplay: true, loop: true })
    await expect.poll(() => stand.frame()).toBe(30)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(async () => (await stand.during(300)).renders).toBeGreaterThan(5)
  })
})
