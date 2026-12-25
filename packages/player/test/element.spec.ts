import type { Page } from '@playwright/test'
import { expect, file, test } from './helpers.ts'

/** Puts HTML with `<bloddie-player>` in the page, `SRC` standing for a file. */
async function show(page: Page, html: string, src: object = file({ w: 200, h: 100 })) {
  await page.goto('/page')
  await page.evaluate(
    async ([html, json]) => {
      const [index, element] = ['/dist/index.js', '/dist/element.js']
      window.bloddie = await import(index!)
      window.bloddie.configure({ workerUrl: '/fake/worker.js' })
      await import(element!)
      const url = URL.createObjectURL(new Blob([json!]))
      document.body.innerHTML = html!.replaceAll('SRC', url)
    },
    [html, JSON.stringify(src)],
  )
}

const box = (page: Page) =>
  page.evaluate(() => {
    const { width, height } = document.querySelector('bloddie-player')!.getBoundingClientRect()
    return [width, height]
  })

test('reserves its size from the attributes before anything is loaded', async ({ page }) => {
  await show(page, '<div style="width:300px"><bloddie-player width="3" height="1"></bloddie-player></div>')
  expect(await box(page)).toEqual([300, 100])
})

test('takes the ratio of the file, and CSS wins over both', async ({ page }) => {
  await show(page, '<div style="width:300px"><bloddie-player src="SRC"></bloddie-player></div>')
  await expect.poll(() => box(page)).toEqual([300, 150])
  await page.evaluate(() => {
    document.querySelector('bloddie-player')!.style.height = '40px'
    document.body.append('.') // for WebKit, see canvas.spec.ts
  })
  expect(await box(page)).toEqual([300, 40])
  await expect.poll(() => page.evaluate(() => document.querySelector('bloddie-player')!.player!.canvas.height)).toBe(40)
})

test('attributes are options, also later', async ({ page }) => {
  await show(page, '<bloddie-player src="SRC" segment="20,25" style="width:100px"></bloddie-player>', file({ markers: [{ cm: 'end', tm: 50, dr: 10 }] }))
  const frame = () =>
    page.evaluate(async () => (await window.pixels(document.querySelector('bloddie-player')!.player!.canvas)).data[0])
  await expect.poll(frame).toBe(20)
  await page.evaluate(() => document.querySelector('bloddie-player')!.setAttribute('segment', 'end'))
  await expect.poll(frame).toBe(50)
  await page.evaluate(() => document.querySelector('bloddie-player')!.removeAttribute('segment'))
  const done = page.evaluate(() => new Promise((resolve) => document.querySelector('bloddie-player')!.addEventListener('complete', () => resolve(true))))
  await page.evaluate(() => document.querySelector('bloddie-player')!.play())
  expect(await done).toBe(true)
  await expect.poll(frame).toBe(59)
})

test('survives being moved, stops when removed, starts again when put back', async ({ page }) => {
  await show(page, '<bloddie-player src="SRC" autoplay loop style="width:100px"></bloddie-player><p></p>')
  const playing = () => page.evaluate(async () => (await window.bloddie.stats())?.playing)
  await expect.poll(playing).toBe(1)
  const same = await page.evaluate(async () => {
    const element = document.querySelector('bloddie-player')!
    const { player } = element
    document.querySelector('p')!.append(element)
    await Promise.resolve()
    return player === element.player
  })
  expect(same).toBe(true)
  await page.evaluate(() => {
    ;(window as any).kept = document.querySelector('bloddie-player')
    ;(window as any).kept.remove()
  })
  await expect.poll(playing).toBe(0)
  await page.evaluate(() => document.body.append((window as any).kept))
  await expect.poll(playing).toBe(1)
})

test('shows another file when src changes, given as an object too', async ({ page }) => {
  await show(page, '<bloddie-player src="SRC" style="width:100px"></bloddie-player>')
  const width = () => page.evaluate(() => document.querySelector('bloddie-player')!.player?.info?.width)
  await expect.poll(width).toBe(200)
  await page.evaluate((src) => (document.querySelector('bloddie-player')!.src = src), file({ w: 321 }))
  await expect.poll(width).toBe(321)
})

test('causes no layout shift', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium reports layout shifts')
  await show(page, '<bloddie-player src="SRC" width="2" height="1" autoplay loop></bloddie-player><p>below</p>')
  const shift = await page.evaluate(async () => {
    let total = 0
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => (total += (entry as any).value))).observe({ type: 'layout-shift', buffered: true })
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return total
  })
  expect(shift).toBe(0)
})

test('remembers what is final for who listens later, until it gets another file', async ({ page }) => {
  await show(page, '<bloddie-player src="SRC" autoplay loop="2" speed="8" style="width:100px"></bloddie-player>')
  const past = () => page.evaluate(() => [...document.querySelector('bloddie-player')!.past].map(([type, detail]) => [type, detail instanceof Error ? 'an error' : typeof detail]))
  // Frames and loops are heard, but not kept.
  await page.evaluate(() => ['frame', 'loop'].forEach((type) => document.querySelector('bloddie-player')!.addEventListener(type, () => {})))
  await expect.poll(past).toEqual([['ready', 'object'], ['complete', 'undefined']])
  const left = await page.evaluate(() => {
    const it = document.querySelector('bloddie-player')!
    it.src = '/none.json'
    return it.past.size
  })
  expect(left).toBe(0)
  await expect.poll(past).toEqual([['error', 'an error']])
})
