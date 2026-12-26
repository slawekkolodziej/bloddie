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

/** What a page does: work in each of its frames, tasks one after another, and for which refreshes the system calls it at all. */
interface Page {
  frame?: () => number
  task?: () => number
  between?: number
  /** How much later than usual the browser calls it, with time left over. */
  late?: () => number
  hold?: number
}

/** When the main thread is called for frames, and when it has time for something that comes at `time`. */
function mainThread(beats: number[], page: (time: number) => Page) {
  const busy: [from: number, to: number][] = []
  const called: number[] = []
  let time = 0
  let next = 0
  for (let i = 0; ; ) {
    const { frame, task, between = 0, late, hold = 1 } = page(time)
    i = Math.ceil(i / hold) * hold
    const beat = beats[i]
    if (beat === undefined) break
    const from = Math.max(time, next)
    if (task && from < beat) {
      busy.push([from, (time = from + task())])
      next = time + between
      continue
    }
    const at = Math.max(beat, time) + 0.1 + (late?.() ?? 0)
    called.push(at)
    busy.push([at, (time = at + (frame?.() ?? 0.1))])
    i = beats.findIndex((beat) => beat > at)
    if (i < 0) break
  }
  const done = (time: number) => busy.find(([from]) => from === time)![1]
  return { called, done, free: (time: number) => busy.reduce((time, [from, to]) => (time >= from && time < to ? to : time), time) }
}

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
  /** What the page does at a time, instead of `late` and `idle`. */
  page?: (time: number) => Page
  /** Whether timeouts of the page go before its other tasks, as in WebKit. */
  hasty?: boolean
  /** What makes the page late is its own work. */
  busy?: boolean
}

/** Runs a clock on a pretended display. Answers how far between two refreshes each frame was done. */
function run(seconds: number, display: Display, pause?: [from: number, to: number]) {
  const { refresh, coarse = 0.02, late = () => random() * 0.3, driven, idle, page, hasty, busy } = display
  let seed = 7
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const beats = [5.3]
  while (beats.at(-1)! < seconds * 1000 + 1000) beats.push(beats.at(-1)! + refresh(beats.at(-1)!))
  const after = (time: number) => beats.findIndex((beat) => beat > time)
  const see = (time: number) => Math.floor(time / coarse) * coarse
  const real = [globalThis.performance, globalThis.requestAnimationFrame, globalThis.setTimeout] as const
  const thread = page && mainThread(beats, page)
  let now = 0
  let calls = 0
  let asked = 0
  let timers = 0
  let fastest = Infinity
  const events: [time: number, run: () => void][] = []
  const frames: { time: number; phase: number }[] = []
  const shown = new Set<number>()
  let previous = 0
  const clock = new Clock((count) => {
    calls += count
    asked++
    if (thread) {
      const times: number[] = []
      let from = thread.free(now + 0.3)
      let most = (from - now) * 2
      while (times.length < count) {
        const time = thread.called.find((time) => time > from)
        if (!time) return
        times.push(time)
        from = hasty ? Math.max(thread.done(time), time + 0.5) : thread.free(time + 0.5)
        most = Math.max(most, from - time)
      }
      return void events.push([from + 0.2, () => {
        clock.heard(times.map(see), most)
        fastest = Math.min(fastest, clock.refresh)
      }])
    }
    const i = after(now)
    const times = beats.slice(i, i + count).map((beat) => beat + late(beat))
    const most = busy ? Math.max(...times.map((time, k) => time - beats[i + k]!)) : 1
    if (idle) times.unshift(now + 0.1), times.pop()
    events.push([times.at(-1)! + 0.2, () => clock.heard(times.map(see), most)])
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
  return { between, calls, asked, timers, fastest, refresh: clock.refresh }
}

/** Every refresh got a frame, and that was done at a safe distance from both ends. */
const safe = (part: { missed: number; least: number; most: number }) => {
  expect(part.missed).toBe(0)
  expect(part.least).toBeGreaterThan(0.08)
  expect(part.most).toBeLessThan(0.8)
}

for (const hz of [59.94, 60.01, 75, 120]) {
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
  const { between, timers } = run(30, { refresh: (now) => 1000 / (now > 10_000 && now < 20_000 ? 60 : 120) })
  safe(between(3, 10))
  safe(between(13, 20))
  safe(between(23, 30))
  // No more than there are refreshes, plus the first moments.
  expect(timers).toBeLessThan(20 * 120 + 10 * 60 + 60)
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
    const [short, long] = [5, 65].map((seconds) => run(seconds, { refresh: () => 1000 / 60, late: (seed = 5, late), busy: true }).calls) as [number, number]
    // It could be 60 a second, and was 30.
    expect((long - short) / 60).toBeLessThan(16)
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

let seed = 11
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
test.beforeEach(() => void (seed = 11))
/** Work that makes a page miss refreshes: in its frames, or in tasks. */
const clogs: [name: string, page: (refresh: number) => Page][] = [
  ['frames that take longer than a refresh', (refresh) => ({ frame: () => refresh * (1.1 + random() * 0.4) })],
  ['frames that take longer than two', (refresh) => ({ frame: () => refresh * (2.1 + random() * 0.4) })],
  ['frames that take 10 to 30 ms', () => ({ frame: () => 10 + random() * 20 })],
  ['tasks of 27 ms', () => ({ task: () => 26.7 })],
  ['tasks of 5 to 30 ms', () => ({ task: () => 5 + random() * 25 })],
  ['tasks of 50 ms with breaks', () => ({ task: () => 40 + random() * 20, between: 20 })],
  ['tasks of 100 to 300 ms', () => ({ task: () => 100 + random() * 200 })],
]

for (const hasty of [false, true]) for (const hz of [60, 75, 120]) {
  const refresh = 1000 / hz
  const where = `at ${hz} Hz${hasty ? ', where timeouts go before tasks' : ''}`
  // A page that never had time does not show that the display is faster than that.
  const at60 = 1 - 60 / hz
  test(`a page with too much to do does not slow down the worker ${where}`, () => {
    for (const [name, page] of clogs) {
      const { between } = run(12, { hasty, refresh: () => refresh, page: () => page(refresh) })
      expect(between(2, 12).missed / (10 * hz), name).toBeLessThan(at60 + 0.05)
      // It began later, so the display is known.
      const later = run(14, { hasty, refresh: () => refresh, page: (time) => (time > 4000 ? page(refresh) : {}) })
      expect(later.between(4, 14).missed / (10 * hz), `${name}, later`).toBeLessThan(hz === 120 ? 0.25 : 0.05)
    }
  })

  test(`hits every refresh soon after the page has time again ${where}`, () => {
    let slow = 0
    for (const [name, page] of clogs) {
      for (const until of [0.5, 1, 2, 4, 8]) {
        for (const coarse of [0.02, 1]) {
          const { between } = run(until + 5, { hasty, refresh: () => refresh, coarse, page: (time) => (time < until * 1000 ? page(refresh) : {}) })
          if (between(until + 0.6, until + 1.6).missed > hz * 0.05) slow++
          expect(between(until + 3, until + 5).missed, `${name} for ${until} s`).toBeLessThan(hz * 0.1)
        }
      }
    }
    // Of 70.
    expect(slow).toBeLessThan(8)
  })
}

/** What clocks heard in WebKit from a page with tasks of 30 ms one after another: when, `late`, the first call and the gaps. */
const recorded: Record<string, number[][]> = {
  'clogged at once': [
    [761, 32, 165, 16, 16, 16, 16, 16, 16, 17, 16, 19, 18, 49, 60, 60, 61, 62, 61, 2, 35, 7, 33],
    [947, 32, 873, 32, 7, 35],
  ],
  'clogged for some seconds': [
    [524, 2, 179, 16, 15, 17, 16, 16, 16, 16, 16, 17, 27, 15, 10, 30, 7, 14, 21, 18, 23, 17, 18],
    [988, 90, 865, 60, 62, 1],
    [1380, 24, 1314, 31, 2, 34],
    [4839, 30, 4697, 64, 39, 37],
    [5256, 6, 5173, 39, 37, 3],
    [5742, 34, 5629, 36, 36, 37],
    [6161, 2, 6053, 36, 33, 35],
    [6862, 30, 6314, 35, 5, 33, 4, 34, 36, 37, 35, 4, 34, 34, 36, 36, 36, 36, 4, 1, 31, 11, 66],
    [7234, 6, 7154, 37, 38, 5],
  ],
  'just a little slower than any display': [
    [547, 10, 179, 16, 17, 15, 17, 16, 16, 16, 17, 19, 16, 31, 26, 21, 16, 19, 13, 16, 16, 20, 24],
    [1108, 110, 893, 65, 60, 60],
  ],
  'uneven with time in between': [
    [786, 3, 398, 17, 25, 6, 17, 16, 17, 16, 16, 16, 23, 10, 16, 30, 19, 24, 8, 17, 42, 8, 28],
    [1145, 1, 1057, 20, 27, 41],
    [1524, 1, 1467, 15, 16, 19],
    [2164, 12, 1653, 16, 23, 20, 30, 21, 31, 21, 5, 18, 28, 27, 29, 28, 23, 77, 17, 16, 28, 41, 10],
    [2448, 31, 2298, 18, 40, 61],
  ],
}

for (const [name, looks] of Object.entries(recorded)) {
  test(`does not take a page for a faster display that was ${name}`, () => {
    const real = globalThis.performance
    let now = 0
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } })
    try {
      const clock = new Clock(() => {})
      for (const [at, late, ...gaps] of looks as [number, number, ...number[]][]) {
        now = at
        let time = 0
        clock.heard(gaps.map((gap) => (time += gap)), late)
        expect(1000 / clock.refresh, `at ${at} ms`).toBeLessThan(63)
      }
    } finally {
      Object.defineProperty(globalThis, 'performance', { configurable: true, value: real })
    }
  })
}

test('expects 60 refreshes a second from a page that never had time, however slow the worker was before', () => {
  const real = globalThis.performance
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => 900 } })
  try {
    const clock = new Clock(() => {})
    for (let i = 0; i < 200; i++) clock.passed(22)
    clock.heard(Array.from({ length: 21 }, (_, i) => 100 + i * 36), 30)
    expect(1000 / clock.refresh).toBeGreaterThan(59)
    expect(1000 / clock.refresh).toBeLessThan(63)
  } finally {
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: real })
  }
})

test('never goes faster than the display, whatever keeps the page', () => {
  const within = (from: number, to: number) => from + random() * (to - from)
  for (let i = 0; i < 300; i++) {
    for (const hz of [60, 75, 120]) {
      const least = within(1, 60)
      const most = least + within(0, 60)
      const between = random() < 0.5 ? 0 : within(0, 30)
      const kind = random()
      const [from, to] = [random() < 0.4 ? 0 : within(300, 5000), 9000]
      const busy: Page = {
        ...(kind < 0.7 && { task: () => within(least, most), between }),
        ...(kind > 0.4 && { frame: () => within(least / 2, most / 2) }),
      }
      const { fastest } = run(11, { hasty: i % 2 > 0, coarse: i % 3 ? 1 : 0.02, refresh: () => 1000 / hz, page: (time) => (time > from && time < to ? busy : {}) })
      expect(1000 / fastest / hz, `${hz} Hz, tasks and frames of ${least} to ${most} ms, ${between} between, ${kind}`).toBeLessThan(1.05)
    }
  }
})

test('draws 60 frames a second in Low Power Mode, which only calls the page less often', () => {
  // 30 calls a second as in the source of WebKit, and 24 as on an iPhone, whose display can have 120 refreshes.
  for (const [hz, hold] of [[60, 2], [120, 5]] as const) {
    const pages: Record<string, () => Page> = {
      free: () => ({ hold }),
      'called a little late at times': () => ({ hold, late: () => (random() < 0.3 ? 2 + random() * 6 : 0) }),
      'with work of its own': () => ({ hold, frame: () => 9 }),
      'clogged now and then': () => ({ hold, task: () => 80 + random() * 40, between: 900 }),
    }
    for (const [name, page] of Object.entries(pages)) {
      const [short, long] = [5, 45].map((seconds) => run(seconds, { refresh: () => 1000 / hz, page })) as [ReturnType<typeof run>, ReturnType<typeof run>]
      const rate = (long.timers - short.timers) / 40
      expect(rate, `${name}, ${hz / hold} calls`).toBeGreaterThan(59)
      expect(rate, `${name}, ${hz / hold} calls`).toBeLessThan(61)
      // With 24 calls, late ones look wrong more often. Those of the iPhone were not late.
      expect((long.calls - short.calls) / 40, `${name}, ${hz / hold} calls`).toBeLessThan(hold > 2 ? 7 : 4)
    }
  }
})

/**
 * What the clock heard on an iPhone in Low Power Mode, with Safari 27.2: when, `busy`, the first call and the gaps. The page
 * was free, clogged with tasks of 30 ms from 18.1 to 23.1 seconds, and free again. Most looks at the free page are left out.
 */
const iphone = [
  [1406, 0.8, 568.6, 41.7, 41.8, 41.5, 41.7, 41.6, 41.8, 41.5, 41.8, 41.6, 41.7, 41.7, 41.9, 41.5, 41.8, 41.6, 41.5, 41.8, 41.9, 41.5, 41.6],
  [1653, 0.7, 1527.2, 41.6, 41.7, 41.7],
  [3070, 1.3, 2919.4, 41.2, 57.4, 50.9],
  [3529, 0.8, 3402.5, 41.7, 41.7, 41.6],
  [8062, 0.5, 7936.5, 41.8, 41.7, 41.6],
  [13092, 0.8, 12966.7, 41.6, 41.7, 41.6],
  [17676, 0.6, 17550.7, 41.6, 41.8, 41.6],
  [18218, 30.4, 18009.1, 41.8, 76.5, 60.5],
  [18661, 42.2, 18552.7, 35.8, 36.1, 36.1],
  [19129, 43.1, 18988.3, 68.5, 36, 35.9],
  [19597, 22.2, 19452.7, 35.9, 71.6, 36.5],
  [20101, 31, 19956.6, 36, 37.6, 70.5],
  [20533, 42.2, 20424.6, 35.9, 36.1, 35.9],
  [21000, 44.7, 20892.6, 36, 35.9, 35.7],
  [21469, 20.4, 21324.8, 38.9, 68.4, 36.5],
  [21906, 29.6, 21792.2, 35.7, 36.7, 40.8],
  [22369, 27.5, 22260.1, 36.5, 36, 36],
  [22836, 37.8, 22697.2, 67.4, 36, 35.6],
  [23282, 0.3, 23155.6, 41.7, 41.7, 41.9],
  [24198, 0.6, 24072.5, 41.9, 41.6, 41.7],
  [28325, 0.6, 28198.4, 41.5, 41.7, 41.8],
  [32450, 0.4, 32324, 41.7, 41.5, 41.9],
]

test('draws 60 frames in each second of a recording from an iPhone in Low Power Mode, whether the page is busy or not', () => {
  const real = globalThis.performance
  let now = 0
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } })
  try {
    const clock = new Clock(() => {})
    const seconds: number[] = []
    let previous = 0
    iphone.forEach(([at, busy, ...gaps], i) => {
      now = at!
      let time = 0
      clock.heard(gaps.map((gap) => (time += gap)), busy!)
      for (const until = iphone[i + 1]?.[0] ?? at! + 1000; now < until; ) {
        const [refresh, wait] = clock.next(now, previous, 3)
        previous = refresh
        now += Math.max(wait, 0) + 1
        const second = Math.floor(now / 1000)
        seconds[second] = (seconds[second] ?? 0) + 1
        now += 3
      }
    })
    // The first and the last one are not whole.
    const whole = Object.values(seconds).slice(1, -1)
    expect(whole.length).toBeGreaterThan(28)
    expect(Math.min(...whole)).toBeGreaterThan(58)
    expect(Math.max(...whole)).toBeLessThan(62)
  } finally {
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: real })
  }
})

test('misses little when Low Power Mode ends while the page is clogged', () => {
  for (const [name, page] of clogs) {
    const { between } = run(30, { hasty: true, refresh: () => 1000 / 60, page: (time) => (time < 10_000 ? { hold: 2 } : page(1000 / 60)) })
    expect(between(15, 30).missed / (15 * 60), name).toBeLessThan(0.05)
  }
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
