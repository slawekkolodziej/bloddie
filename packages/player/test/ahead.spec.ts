/**
 * Drawing ahead must not show. The worker's stage with the engine that ships runs on a pretended display and gets the
 * same orders twice, once drawing ahead and once not. After every refresh the canvases and the events have to agree.
 */
import { Cmd, Op } from '../src/protocol.ts'
import type { Core } from '../src/worker/engine.ts'
import { add, colored, files, parts, REFRESH, run, type PlayerOptions, type Seen, type Step } from './display.ts'
import { expect, file, test } from './helpers.ts'

/** The same with and without. Answers how it was with it. */
async function same(refreshes: number, steps: Map<number, Step[]>, how?: Parameters<typeof run>[3]) {
  const without = await run(false, refreshes, steps, how)
  const seen = await run(true, refreshes, steps, how)
  expect(without.prepared).toBe(0)
  for (let i = 0; i < refreshes; i++) {
    expect(seen.events[i], `events at refresh ${i + 1}`).toEqual(without.events[i])
    expect(seen.canvases[i], `canvases at refresh ${i + 1}`).toEqual(without.canvases[i])
  }
  return seen
}

/** Whatever a page does with its animations. */
function orders(seed: number, refreshes: number) {
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const below = (n: number) => Math.floor(random() * n)
  const steps = new Map<number, Step[]>()
  const at = (i: number, step: Step) => steps.set(i, [...(steps.get(i) ?? []), step])
  const options = (): PlayerOptions => {
    const all: PlayerOptions[] = [
      { speed: 0.25 + random() * 3 }, { direction: random() < 0.5 ? -1 : 1 }, { bounce: random() < 0.5 }, { loop: random() < 0.5 || 1 + below(3) },
      { frameRate: (['display', 'file', 20] as const)[below(3)]! }, { segment: random() < 0.3 ? null as any : [below(10), 12 + below(12)] }, { fit: random() < 0.5 ? 'cover' : 'contain' },
    ]
    return all[below(all.length)]!
  }
  let ids = 0
  const alive: number[] = []
  const start = (i: number) => {
    alive.push(++ids)
    at(i, add(ids, files[below(files.length)]!, { autoplay: true, loop: random() < 0.7, ...options() }, 40 + below(60)))
  }
  for (let n = 0; n < 3; n++) start(1 + below(4))
  let hidden = false
  let reduced = false
  const away = new Set<number>()
  for (let i = 6; i < refreshes; i++) {
    // Stretches with an order at every refresh, as with scrolling, and others with none.
    if (random() > (i % 100 < 25 ? 0.9 : 0.12)) continue
    const id = alive[below(alive.length)]!
    const command = (cmd: Cmd, a?: number) => at(i, (post) => post([Op.Command, id, cmd, a]))
    const what = below(23)
    if (what < 4) command(Cmd.Seek, random() * 40)
    else if (what < 6) command(Cmd.SeekPart, random())
    else if (what < 8) command(Cmd.Pause)
    else if (what < 12) command(Cmd.Play)
    else if (what < 13) command(Cmd.Stop)
    else if (what < 15) { const it = options(); at(i, (post) => post([Op.Set, id, it])) }
    else if (what < 16) { const w = 30 + below(70), h = 30 + below(70); at(i, (post) => post([Op.Size, id, w, h, 1])) }
    else if (what < 17) {
      const back = away.delete(id)
      if (!back) away.add(id)
      at(i, (post) => post([Op.Visible, id, back]))
    } else if (what < 18) {
      hidden = !hidden
      const now = [hidden, reduced] as const
      at(i, (post) => post([Op.Page, ...now]))
    } else if (what > 21) {
      reduced = !reduced
      const now = [hidden, reduced] as const
      at(i, (post) => post([Op.Page, ...now]))
    } else if (what > 19) {
      // Not everybody has it, which is an error at the same time.
      const color = JSON.stringify({ k: [random(), random(), random()] })
      at(i, (post) => post([Op.Slot, id, 'color', color]))
    } else if (what < 19 && alive.length > 1) {
      alive.splice(alive.indexOf(id), 1)
      at(i, (post) => post([Op.Remove, id], [Op.Forget, id]))
    } else if (alive.length < 5) start(i)
  }
  return steps
}

const SEEDS = Number(process.env.SEEDS ?? 12)

test('whatever a page does, every refresh shows and tells the same as without drawing ahead', async () => {
  test.setTimeout(SEEDS * 5000)
  let drawn = 0
  let different = 0
  for (let seed = 1; seed <= SEEDS; seed++) {
    await test.step(`seed ${seed}`, async () => {
      const { prepared, canvases } = await same(600, orders(seed * 7919, 600))
      drawn += prepared
      different += new Set(canvases.map(String)).size
    })
  }
  expect(drawn / SEEDS).toBeGreaterThan(150)
  expect(different / SEEDS).toBeGreaterThan(150)
})

/** How many frames were shown, and for how many of them it is another time since the last than it is in the file. */
function moments({ events }: Seen, id: number, from: number, fps: number) {
  const off = events.flatMap((of, i) => (i < from ? [] : of.filter((e) => e[0] === id && e[1] === 'frame').map((e) => (e[2] as number) - (i * REFRESH * fps) / 1000)))
  return { count: off.length, uneven: off.filter((it, i) => i && Math.abs(it - off[i - 1]!) > 0.05).length }
}

const long = (frames: number) => JSON.stringify({ ...JSON.parse(colored), op: frames })

test('those that take turns move evenly', async () => {
  for (const [cost, share] of [[6, 1], [8, 0.5], [10, 0.5], [12, 0.5], [14, 0.5]] as const) {
    const steps = new Map([[1, [add(1, long(5000), { autoplay: true }), add(2, long(5001), { autoplay: true })]]])
    const seen = await run(true, 900, steps, { cost: () => cost })
    for (const id of [1, 2]) {
      const { count, uneven } = moments(seen, id, 300, 50)
      expect(count / 600, `${cost} ms`).toBeGreaterThan(share * 0.7)
      // Every few seconds it tries to draw more often, which is too much here.
      expect(uneven, `${cost} ms`).toBeLessThan(count * 0.05)
    }
  }
})

test('nobody waits long for a turn, even if every frame takes longer than a refresh', async () => {
  for (const costs of [[20, 20], [20, 20, 20], [18, 18]]) {
    const steps = new Map([[1, costs.map((_, i) => add(i + 1, long(5000 + i), { autoplay: true }))]])
    const { events } = await run(true, 1800, steps, { cost: (id) => costs[id - 1]! })
    for (const id of costs.keys()) {
      const at = events.flatMap((of, i) => (of.some((e) => e[0] === id + 1 && e[1] === 'frame') ? [i] : []))
      expect(Math.max(...at.slice(1).map((it, i) => it - at[i]!)), `${costs}`).toBeLessThan(12)
    }
  }
})

test('a frame drawn ahead waits for its image, too', async () => {
  const core = async (): Promise<Core> => ({ exports: parts.fakeEngine(), extend: async () => {} })
  const late = JSON.stringify(file({ op: 200, assets: [{ id: 'a', p: 'data:image/png;base64,AAAA', w: 10, h: 10, from: 30 }] }))
  const steps = new Map([[1, [add(1, late, { autoplay: true })]]])
  const { events, last } = await same(120, steps, { create: core })
  // Red is the frame: the last before the image.
  expect(last[0]![0]! & 255).toBe(29)
  expect(events.flat().filter((e) => e[1] === 'error')).toEqual([])
})
