/** What each player of the benchmark downloads for its first animation, with gzip and without the animation: the numbers in src/scripts/players.ts. */
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import type { Contest, Name, Shown } from '../src/scripts/contestants.ts'
import { serve } from './serve.ts'

const { url, close } = await serve(), browser = await chromium.launch(), shown: Shown = await (await fetch(`${url}bench/files.json`)).json()
for (const [format, names] of Object.entries({ lottie: ['built', 'bloddie', 'lottie-svg', 'lottie-light', 'thorvg', 'skottie', 'dotlottie', 'dotlottie-worker'], rive: ['built', 'rive-canvas', 'rive-webgl2'] } satisfies Record<string, Name[]>)) for (const name of names) {
  const films = shown[format as keyof Shown], sizes: number[] = []
  for (const film of films) {
    const context = await browser.newContext({ bypassCSP: true }), page = await context.newPage(), files = new Map<string, number>()
    context.on('response', (it) => { if (/\/(npm|bloddie)\//.test(it.url())) it.ok() && files.set(it.url(), gzipSync(readFileSync(new URL(`../dist${new URL(it.url()).pathname}`, import.meta.url)), { level: 9 }).length) })
    await page.goto(`${url}bench/frame`)
    await page.evaluate(([name, film]) => (window as unknown as { contest: Contest }).contest.start(name, [film], 1), [name, film] as const)
    await page.waitForTimeout(300)
    sizes.push([...files.values()].reduce((sum, it) => sum + it, 0))
    if (film === films[0]) console.log([...files.keys()].map((it) => it.split('/').pop()).join(' '))
    await context.close()
  }
  console.log(format, name, 'largest', Math.max(...sizes), 'each', sizes.join(' '))
}
await browser.close()
close()
