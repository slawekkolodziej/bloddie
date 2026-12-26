/**
 * Lighthouse against a server that compresses and caches, with its own settings for phones and desktops, and a budget:
 *
 *     pnpm build && pnpm lighthouse [RUNS] [PAGE...]      # DIST=/path/to/another/build
 *
 * Fails if the median of a page is under 100 in one category, or over the budget. Needs an idle machine for its times.
 */
import { chromium } from '@playwright/test'
import { launch } from 'chrome-launcher'
import lighthouse, { desktopConfig } from 'lighthouse'
import { serve } from './serve.ts'

/** Milliseconds and KB. The name is there with the HTML; what Lighthouse makes of that on its slow phone varies by half a second. */
const BUDGET = { phone: { lcp: 2000, tbt: 0, cls: 0, kb: 140 }, desktop: { lcp: 600, tbt: 0, cls: 0, kb: 140 } }
const runs = Number(process.argv[2] ?? 5), pages = process.argv.length > 3 ? process.argv.slice(3) : ['', 'try.html']

interface Result { scores: number[]; names: string[]; lost: string[]; hints: string[]; fcp: number; lcp: number; tbt: number; cls: number; si: number; kb: number; main: number }

const median = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1]!
const server = await serve(process.env.DIST)
const chrome = await launch({ chromePath: chromium.executablePath(), chromeFlags: ['--headless=new', '--no-sandbox'] })
let failed = false
try {
  for (const page of pages) for (const device of ['phone', 'desktop'] as const) {
    const results: Result[] = []
    for (let i = 0; i < runs; i++) {
      const { lhr } = (await lighthouse(server.url + page, { port: chrome.port, logLevel: 'error', output: 'json' }, device === 'desktop' ? desktopConfig : undefined))!
      const number = (id: string) => lhr.audits[id]!.numericValue ?? 0
      results.push({
        scores: Object.values(lhr.categories).map((it) => Math.round((it.score ?? 0) * 100)),
        fcp: number('first-contentful-paint'), lcp: number('largest-contentful-paint'), tbt: number('total-blocking-time'), cls: number('cumulative-layout-shift'), si: number('speed-index'),
        kb: number('total-byte-weight') / 1024, main: number('mainthread-work-breakdown'),
        lost: Object.values(lhr.categories).flatMap((it) => it.auditRefs.filter(({ id, weight }) => weight && (lhr.audits[id]!.score ?? 1) < 1).map(({ id }) => id)),
        hints: Object.values(lhr.audits).filter((it) => it.score !== null && it.score < 1).map((it) => it.id),
        names: Object.keys(lhr.categories),
      })
    }
    const of = (key: 'fcp' | 'lcp' | 'tbt' | 'cls' | 'si' | 'kb' | 'main') => median(results.map((it) => it[key]))
    const { names } = results[0]!, scores = names.map((_, i) => median(results.map((it) => it.scores[i]!)))
    const budget = BUDGET[device]
    const over = (['lcp', 'tbt', 'cls', 'kb'] as const).filter((key) => of(key) > budget[key])
    console.log(`/${page} ${device}, median of ${runs}: ${names.map((name, i) => `${name} ${scores[i]} (${results.map((it) => it.scores[i]).join(' ')})`).join(', ')}`)
    console.log(`  fcp ${of('fcp').toFixed(0)} ms, lcp ${of('lcp').toFixed(0)}, speed index ${of('si').toFixed(0)}, tbt ${of('tbt').toFixed(0)}, cls ${of('cls').toFixed(4)}, main thread ${of('main').toFixed(0)} ms, ${of('kb').toFixed(0)} KB`)
    const hints = new Set(results.flatMap((it) => [...it.lost, ...it.hints]))
    if (hints.size) console.log(`  not perfect: ${[...hints].join(', ')}`)
    if (over.length) console.log(`  over budget: ${over.join(', ')}`)
    failed ||= over.length > 0 || scores.some((score) => score < 100)
  }
} finally {
  chrome.kill()
  server.close()
}
process.exit(failed ? 1 : 0)
