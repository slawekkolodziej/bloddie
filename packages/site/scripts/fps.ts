/**
 * What each player says about its frames, next to what the display got:
 *
 *     pnpm build && node scripts/fps.ts [NAMES] [MANY] [busy]     # NAMES is a pattern such as 'lottie-svg karting'
 *
 * `said` is what the player reports, or null for CSS. `page` is how often the display called the page. `swaps` is how often the display
 * showed something new, from a trace of the browser. An empty page has no swaps. With `busy` the page works for 60% of the time.
 * With many animations Bloddie lets them take turns, so each has fewer frames than the display has swaps.
 */
import { openBrowser } from '../../visual/bench/browser.ts'
import type { Contest, Film, Shown } from '../src/scripts/contestants.ts'
import { players } from '../src/scripts/players.ts'
import { serve } from './serve.ts'

const SECONDS = 3
const site = await serve(process.env.DIST), lab = await openBrowser('headless')
const shown: Shown = await (await fetch(`${site.url}bench/files.json`)).json()
const only = new RegExp(process.argv[2] ?? ''), many = Number(process.argv[3] ?? 1), busy = process.argv[4] === 'busy'
const rows: Record<string, unknown> = {}
for (const format of ['lottie-css', 'lottie', 'rive'] as const) for (const { name } of [{ name: 'empty' }, ...players[format]]) for (const film of shown[format]) {
  if (!only.test(`${name} ${film.name}`)) continue
  const context = await lab.browser.newContext({ viewport: { width: 480, height: 480 }, deviceScaleFactor: 2 }), page = await context.newPage()
  try {
    await page.goto(`${site.url}bench/frame`)
    if (name !== 'empty') await page.evaluate(([name, films, many]) => (window as unknown as { contest: Contest }).contest.start(name as never, films, many), [name, [film], many] as [string, Film[], number])
    await new Promise((done) => setTimeout(done, 1500))
    await lab.browser.startTracing(page, { categories: ['viz'] })
    const { frames, page: calls } = await page.evaluate(([ms, busy]) => {
      if (busy) setTimeout(() => { const until = performance.now() + ms * 0.6; while (performance.now() < until); }, ms * 0.2)
      return (window as unknown as { contest: Contest }).contest.measure(ms)
    }, [SECONDS * 1000, busy] as const)
    const { traceEvents } = JSON.parse((await lab.browser.stopTracing()).toString()) as { traceEvents: { name: string; ph: string }[] }
    rows[`${name} ${film.name}`] = { said: frames === null ? null : Math.round(frames), page: Math.round(calls), swaps: Math.round(traceEvents.filter((it) => it.name === 'Display::DrawAndSwap' && it.ph !== 'E').length / SECONDS) }
  } catch (error) {
    rows[`${name} ${film.name}`] = { error: String(error).slice(0, 80) }
  }
  await context.close()
}
console.table(rows)
await lab.browser.close()
site.close()
process.exit()
