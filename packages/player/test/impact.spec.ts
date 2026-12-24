/** What a page with 30 real animations pays on its main thread. Prints the numbers and guards them. */
import type { Page } from '@playwright/test'
import { expect, test } from './helpers.ts'

const names = `Plane a_mountain animated_graph atm_link bell birds bomb browser camera check_pop clock
  cloud_disconnection coding_ape coinfall cooking_app credit_card day_night_cycle delivery_van dog emoji_shock
  emoji_tongue emoji_wink empty_status gears jolly_walker location_pin medal rocket trophy washing_machine`.split(/\s+/)

test.describe.configure({ mode: 'serial' })

async function show(page: Page) {
  await page.goto('/page')
  await page.evaluate(async (names) => {
    const w = window as any
    w.tasks = []
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      new PerformanceObserver((list) => w.tasks.push(...list.getEntries().map((e) => e.duration))).observe({ type: 'longtask' })
    }
    const url = '/dist/index.js'
    window.bloddie = await import(url)
    window.players = names.map((name) => {
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'width:150px;height:110px'
      document.body.append(canvas)
      return new window.bloddie.Player(canvas, { src: `/corpus/android/lottiefiles/${name}.json`, autoplay: true, loop: true })
    })
  }, names)
  await expect.poll(() => page.evaluate(async () => (await window.bloddie.stats())?.playing), { timeout: 15_000 }).toBe(30)
}

test('30 playing animations do not block the main thread', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs the DevTools protocol')
  const session = await page.context().newCDPSession(page)
  await session.send('Performance.enable')
  const metrics = async () => {
    const { metrics } = await session.send('Performance.getMetrics')
    const get = (name: string) => metrics.find((m) => m.name === name)!.value * 1000
    return { script: get('ScriptDuration'), task: get('TaskDuration'), layout: get('LayoutDuration') }
  }
  await page.goto('/page')
  const before = await metrics()
  await show(page)
  const loaded = await metrics()
  await page.waitForTimeout(500)

  const from = { ...(await metrics()), stats: (await page.evaluate(() => window.bloddie.stats()))! }
  await page.waitForTimeout(5000)
  const to = { ...(await metrics()), stats: (await page.evaluate(() => window.bloddie.stats()))! }
  const tasks: number[] = await page.evaluate(() => (window as any).tasks)

  const wakeups = to.stats.wakeups - from.stats.wakeups
  const result = {
    'loading: script ms': loaded.script - before.script,
    'loading: layout ms': loaded.layout - before.layout,
    'playing: script ms per s': (to.script - from.script) / 5,
    'playing: main thread ms per s': (to.task - from.task) / 5,
    'long tasks': tasks.length,
    'worker ms per refresh': (to.stats.busy - from.stats.busy) / wakeups,
    'refreshes per s': wakeups / 5,
  }
  console.log(Object.entries(result).map(([name, value]) => `  ${name}: ${value.toFixed(2)}`).join('\n'))
  expect(tasks).toEqual([])
  expect(result['playing: script ms per s']).toBeLessThan(1)
})

test('the page stays responsive', async ({ page }) => {
  await show(page)
  // For browsers without long task entries: how late does a timer come?
  const worst = await page.evaluate(async () => {
    let worst = 0
    let last = performance.now()
    for (const end = last + 3000; last < end; ) {
      await new Promise((resolve) => setTimeout(resolve, 5))
      const now = performance.now()
      worst = Math.max(worst, now - last - 5)
      last = now
    }
    return worst
  })
  console.log(`  latest timer: ${worst.toFixed(1)} ms`)
  expect(worst).toBeLessThan(50)
})
