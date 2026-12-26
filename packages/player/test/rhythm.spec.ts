/** When frames are drawn, and how many: the rules by themselves, with a pretended display. */
import { learn, pace, type Paced } from '../src/worker/budget.ts'
import { Clock } from '../src/worker/clock.ts'
import { expect, file, test } from './helpers.ts'

const paced = (cost = 0): Paced => ({ cost, every: 1, phase: 0, patience: 1, rest: 0, scale: 1, steps: 0, level: 0, strain: 0, known: [0, 0] })

/** Plays one animation for `seconds`. `cost` answers what a frame at a refresh takes. */
function play(hz: number, seconds: number, cost: (refresh: number, animation: Paced) => number) {
  const refresh = 1000 / hz
  const animation = paced()
  const rhythms: number[] = []
  let frames = 0
  for (let i = 1; i <= seconds * hz; i++) {
    if (!(i & 31)) pace([animation], refresh)
    if (rhythms.at(-1) !== animation.every) rhythms.push(animation.every)
    if (i % animation.every) continue
    animation.cost = learn(animation.cost, cost(i, animation), refresh)
    frames++
  }
  return { fps: frames / seconds, rhythms, animation }
}

for (const hz of [60, 75, 120]) {
  const refresh = 1000 / hz
  test(`three quarters of a refresh may be work at ${hz} Hz`, () => {
    expect(play(hz, 20, () => refresh * 0.7).rhythms).toEqual([1])
    expect(play(hz, 20, () => refresh * 0.8).animation.every).toBe(2)
  })

  test(`a single dear frame a second does not slow it down at ${hz} Hz`, () => {
    // 5.8 and 22 ms at 60 Hz, as quickbooks on an iPhone.
    expect(play(hz, 60, (i) => refresh * (i % hz ? 0.35 : 1.32)).rhythms).toEqual([1])
  })

  test(`goes back to every refresh at ${hz} Hz, though frames are dearer when there are fewer`, () => {
    // Slowed down by two dear seconds. Then 7.4 ms at 60 Hz, or 12 when it is only every other one.
    const { animation, rhythms } = play(hz, 20, (i, { every }) => refresh * (i < hz * 2 ? 1 : every > 1 ? 0.72 : 0.44))
    // It may have tried once too early.
    expect(rhythms.length).toBeLessThanOrEqual(5)
    expect(animation.every).toBe(1)
  })
}

test('5.3 ms frames with dear stretches stay at 75 Hz', () => {
  expect(play(75, 60, (i) => (i % 90 < 6 ? 9 : 5)).rhythms).toEqual([1])
})

test('what is too dear for every refresh tries again ever less often', () => {
  const { rhythms, fps } = play(60, 120, () => 14)
  expect(rhythms.length).toBeLessThan(20)
  expect(fps).toBeLessThan(33)
})

test('what becomes dearer just when it tries to draw more often slows down further', () => {
  // Too dear for every refresh, then cheap until it tries, and from then on too dear for every other.
  let tried = false
  const { animation } = play(60, 20, (i, { every }) => {
    tried ||= i > 300 && every === 1
    return tried ? 40 : i < 300 ? 20 : 5
  })
  expect(tried).toBe(true)
  expect(animation.every).toBe(3)
})

test('the dear one is slowed down before the cheap ones', () => {
  const all = [paced(2), paced(14), paced(3)]
  pace(all, 1000 / 60)
  expect(all.map((a) => a.every)).toEqual([1, 2, 1])
})

interface Display {
  /** Milliseconds between two refreshes at a time. */
  refresh: (now: number) => number
  /** What the clocks of the browser are rounded to. */
  coarse?: number
  /** How much later than the refresh the page is called. */
  late?: (beat: number) => number
  /** Whether workers are called by the display. */
  driven?: boolean
  /** A page that does nothing else is called at once when it asks for the first time. */
  idle?: boolean
}

/** Runs a clock on a pretended display. Answers how far between two refreshes each frame was done. */
function run(seconds: number, display: Display, pause?: [from: number, to: number]) {
  const { refresh, coarse = 0.02, late = () => random() * 0.3, driven, idle } = display
  let seed = 7
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const beats = [5.3]
  while (beats.at(-1)! < seconds * 1000 + 1000) beats.push(beats.at(-1)! + refresh(beats.at(-1)!))
  const after = (time: number) => beats.findIndex((beat) => beat > time)
  const see = (time: number) => Math.floor(time / coarse) * coarse
  const real = [globalThis.performance, globalThis.requestAnimationFrame, globalThis.setTimeout] as const
  let now = 0
  let calls = 0
  let asked = 0
  let timers = 0
  const events: [time: number, run: () => void][] = []
  const frames: { time: number; phase: number }[] = []
  const shown = new Set<number>()
  let previous = 0
  const clock = new Clock((count) => {
    calls += count
    asked++
    const i = after(now)
    const times = beats.slice(i, i + count).map((beat) => beat + late(beat))
    if (idle) times.unshift(now + 0.1), times.pop()
    events.push([times.at(-1)! + 0.2, () => clock.heard(times.map(see))])
  })
  const work = (time: number) => {
    previous = time
    now += 3 + random()
    const i = after(now)
    shown.add(i)
    frames.push({ time: now, phase: (now - beats[i - 1]!) / (beats[i]! - beats[i - 1]!) })
    if (pause && now > pause[0] * 1000 && now < pause[1] * 1000) events.push([pause[1] * 1000, next])
    else next()
  }
  const next = () => clock.request(work, previous, 3.5)
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => see(now) } })
  globalThis.requestAnimationFrame = ((callback: (time: number) => void) => {
    const beat = beats[after(now)]!
    events.push(driven ? [beat + 0.15 + random() * 0.3, () => callback(see(beat))] : [now + 11.5 + random(), () => callback(see(now))])
  }) as any
  globalThis.setTimeout = ((callback: () => void, wait: number) => {
    timers++
    events.push([now + Math.max(0, Math.floor(wait)) + random() * 2.2, callback])
  }) as any
  try {
    next()
    while (now < seconds * 1000) {
      events.sort((a, b) => a[0] - b[0])
      const [time, what] = events.shift()!
      now = Math.max(now, time)
      what()
    }
  } finally {
    ;[globalThis.requestAnimationFrame, globalThis.setTimeout] = [real[1], real[2]]
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: real[0] })
  }
  const between = (from: number, to: number) => {
    const phases = frames.filter(({ time }) => time > from * 1000 && time < to * 1000).map(({ phase }) => phase)
    let missed = 0
    for (let i = after(from * 1000); i < after(to * 1000); i++) if (!shown.has(i)) missed++
    return { missed, least: Math.min(...phases), most: Math.max(...phases) }
  }
  return { between, calls, asked, timers, refresh: clock.refresh }
}

/** Every refresh got a frame, and that was done at a safe distance from both ends. */
const safe = (part: { missed: number; least: number; most: number }) => {
  expect(part.missed).toBe(0)
  expect(part.least).toBeGreaterThan(0.08)
  expect(part.most).toBeLessThan(0.8)
}

for (const hz of [30, 59.94, 60.01, 75, 120]) {
  for (const coarse of [0.02, 1]) {
    test(`a plain timer is replaced by one that hits every refresh at ${hz} Hz, with clocks of ${coarse} ms`, () => {
      const { between, calls } = run(30, { refresh: () => 1000 / hz, coarse })
      safe(between(3, 30))
      // Some 20 to begin with, then 4 every other second. At 120 Hz rounded times may need a second and a third look.
      expect(calls).toBeLessThan(hz > 100 && coarse === 1 ? 140 : 90)
    })
  }
}

test('leaves browsers alone whose display calls the worker', () => {
  for (const coarse of [0.005, 0.1]) expect(run(30, { refresh: () => 1000 / 60, coarse, driven: true }).calls).toBe(0)
})

test('finds out that the display calls the worker where clocks have whole milliseconds', () => {
  // A call that begins within the same millisecond as its frame looks like one by a timer.
  for (const hz of [59.99, 75, 120]) {
    const { between, calls, asked, timers } = run(60, { refresh: () => 1000 / hz, coarse: 1, driven: true })
    expect(timers).toBe(0)
    expect(asked).toBeLessThanOrEqual(4)
    expect(calls).toBeLessThan(90)
    expect(between(0, 60).missed).toBeLessThan(3)
  }
})

test('follows a display that becomes slower and faster', () => {
  for (const [slow, fast] of [[30, 60], [60, 120]] as const) {
    const { between } = run(30, { refresh: (now) => 1000 / (now > 10_000 && now < 20_000 ? slow : fast) })
    safe(between(3, 10))
    safe(between(13, 20))
    safe(between(23, 30))
  }
})

test('a page that is often called late misleads it little', () => {
  let seed = 3
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const { between } = run(60, { refresh: () => 1000 / 60, late: () => (random() < 0.3 ? random() * 12 : random() * 0.5) })
  // The timer of WebKit misses 1 in 20.
  expect(between(3, 60).missed).toBeLessThan(57 * 60 * 0.02)
})

test('a page that is always called late is not asked all the time', () => {
  for (const most of [16, 40]) {
    let seed = 5
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const late = () => random() * most
    const [short, long] = [5, 65].map((seconds) => run(seconds, { refresh: () => 1000 / 60, late: (seed = 5, late) }).calls) as [number, number]
    // It could be 60 a second, and was 30.
    expect((long - short) / 60).toBeLessThan(12)
  }
})

test('is not misled by a page that did nothing before, whose first call has nothing to do with the display', () => {
  for (const hz of [60, 120]) safe(run(30, { refresh: () => 1000 / hz, idle: true }).between(3, 30))
})

test('stays where it is when the page is called at another time for seconds', () => {
  // As Safari does while its layers are late for the refresh.
  for (const by of [4, 8, 12]) {
    const { between } = run(60, { refresh: () => 1000 / 59.99, late: (beat) => (beat % 10_000 > 6000 && beat % 10_000 < 9000 ? by : 0) })
    safe(between(3, 60))
  }
})

test('one that starts on such a page finds the display soon after', () => {
  const { between } = run(30, { refresh: () => 1000 / 60, late: (beat) => (beat < 2000 ? 8 : 0) })
  safe(between(4, 30))
})

test('finds the refreshes again after a pause', () => {
  const { between } = run(90, { refresh: () => 1000 / 60 }, [10, 80])
  expect(between(80.1, 82).missed).toBeLessThan(3)
  safe(between(82, 90))
})

test('asks the page only where workers have a plain timer, and only while something plays', async ({ stand, page, browserName }) => {
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame
    ;(window as any).asked = 0
    window.requestAnimationFrame = (callback) => ((window as any).asked++, real.call(window, callback))
  })
  const asked = () => page.evaluate(() => (window as any).asked as number)
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true })
  await stand.waitFor('ready')
  await page.waitForTimeout(3000)
  // Playwright and the player itself have a few.
  if (browserName !== 'webkit') expect(await asked()).toBeLessThan(10)
  else expect(await asked()).toBeGreaterThan(20)
  const before = await asked()
  await page.waitForTimeout(3000)
  // How often it is asked in WebKit depends on how busy the machine is, and has a test above.
  if (browserName !== 'webkit') expect((await asked()) - before).toBe(0)
  await page.evaluate(() => window.players[0]!.pause())
  // It may be in the middle of 20 calls.
  await page.waitForTimeout(500)
  const rest = await asked()
  await page.waitForTimeout(2500)
  expect(await asked()).toBe(rest)
})
