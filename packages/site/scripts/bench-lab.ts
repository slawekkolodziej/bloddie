/**
 * The benchmark from the outside, where no player can say anything about itself:
 *
 *     pnpm build && node scripts/bench-lab.ts [lottie|rive]
 *
 * A browser on the GPU opens the same pages as the benchmark on the site. What counts is what comes over a line of a fixed speed, what
 * is on the screen, and how long all threads of all processes of the browser use the processor and the graphics chip. So a worker is not free here.
 * Chromium slows down no workers, so the processor is as fast as it is. Linux only, and it needs an idle machine.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { connect, createServer, type AddressInfo } from 'node:net'
import { cpus, loadavg } from 'node:os'
import type { Contest, Film, Format, Shown } from '../src/scripts/contestants.ts'
import { players } from '../src/scripts/players.ts'
import { openBrowser } from '../../visual/bench/browser.ts'
import { serve } from './serve.ts'

type Page = Awaited<ReturnType<Awaited<ReturnType<typeof openBrowser>>['browser']['newPage']>>
/** Lines as Lighthouse and WebPageTest have them. All connections share one, and are open already. */
const LINES = { 'slow 4g': { kbit: 1600, rtt: 150 }, '4g': { kbit: 9000, rtt: 170 } }
const MANY = 9, ROUNDS = 3, SECONDS = 4
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const median = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1]!
const rotate = <T>(all: T[], by: number) => [...all.slice(by % all.length), ...all.slice(0, by % all.length)]

const site = await serve(process.env.DIST), inner = Number(new URL(site.url).port)
let line: { kbit: number; rtt: number } | undefined, received = 0
const queue: { data: Buffer; to: (data: Buffer) => void }[] = []
let pumping = false
/** A packet of each connection in turn, as fast as the line is. */
async function pump() {
  if (pumping) return
  pumping = true
  let then = performance.now(), credit = 0
  while (queue.length) {
    credit += ((performance.now() - then) * line!.kbit) / 8
    then = performance.now()
    while (credit > 0 && queue.length) {
      const next = queue.shift()!, packet = next.data.subarray(0, 1400), { rtt } = line!
      credit -= packet.length
      setTimeout(() => next.to(packet), rtt / 2)
      if (next.data.length > packet.length) queue.push({ data: next.data.subarray(packet.length), to: next.to })
    }
    await wait(1)
  }
  pumping = false
}
const proxy = createServer((client) => {
  const server = connect(inner, '127.0.0.1')
  // What one connection sends has to stay in order, so it has one place in the queue.
  let backlog: Buffer[] = [], sending = false, over = false
  const next = () => {
    if (sending) return
    if (!backlog.length) return void (over && client.end())
    sending = true
    const data = Buffer.concat(backlog)
    let left = data.length
    backlog = []
    queue.push({ data, to: (packet) => { client.destroyed || client.write(packet); if (!(left -= packet.length)) { sending = false; next() } } })
    void pump()
  }
  client.on('data', (data) => (line ? setTimeout(() => server.write(data), line.rtt / 2) : server.write(data)))
  server.on('data', (data) => {
    received += data.length
    if (!line) return void client.write(data)
    backlog.push(data)
    next()
  })
  client.on('error', () => server.destroy()).on('close', () => server.destroy())
  // Its last words may still be on the line.
  server.on('error', () => client.destroy()).on('close', () => { over = true; next() })
})
await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done))
const url = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/`

const lab = await openBrowser('headless')
if (!lab.gpu.accelerated) throw new Error('The browser draws without the graphics chip here, which no visitor has.')
const system = await lab.browser.newBrowserCDPSession()
/** Memory of all processes of the browser, in MB. What they share counts once. */
async function memory() {
  const { processInfo } = await system.send('SystemInfo.getProcessInfo')
  return processInfo.reduce((sum, { id }) => sum + Number(/^Pss:\s+(\d+)/m.exec(existsSync(`/proc/${id}/smaps_rollup`) ? readFileSync(`/proc/${id}/smaps_rollup`, 'utf8') : '')?.[1] ?? 0), 0) / 1024
}
async function open<T>(work: (page: Page) => Promise<T>): Promise<T> {
  const context = await lab.browser.newContext({ viewport: { width: 480, height: 480 }, deviceScaleFactor: 2 }), page = await context.newPage()
  try {
    // The part of the page that is ours is in the cache then, and the screen has its color.
    await page.goto(`${url}bench/frame`)
    await wait(300)
    return await work(page)
  } finally {
    await context.close()
  }
}

/** One animation on a new page. In ms from when it was asked for, as the screen has it, and KB with all headers. */
const visit = (name: string, film: Film, on: typeof line) => open(async (page) => {
  const session = await page.context().newCDPSession(page), seen: { at: number; look: string }[] = []
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    seen.push({ at: metadata.timestamp! * 1000, look: createHash('sha1').update(data).digest('hex') })
    void session.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await wait(400)
  const blank = new Set(seen.map((it) => it.look)), before = received
  line = on
  await page.goto(`${url}bench/fresh/${Date.now().toString(36)}/first/${name}-${film.name}`, { waitUntil: 'commit' })
  const from = await page.evaluate(() => performance.timeOrigin)
  await page.waitForFunction(() => 'contest' in window, undefined, { timeout: 60_000 })
  const said = await page.evaluate(() => (window as unknown as { contest: Contest }).contest.first!)
  // Some begin with a moment in which nothing moves.
  let first: (typeof seen)[number] | undefined, second: typeof first
  for (let i = 0; !second && i < 100; i++) {
    await wait(100)
    first = seen.find((it) => it.at > from && !blank.has(it.look))
    second = first && seen.find((it) => it.at > first!.at && it.look !== first!.look)
  }
  line = undefined
  if (!first || !second) throw new Error(`${name} shows nothing that moves with ${film.name}`)
  return { seen: first.at - from, moves: second.at - from, kb: (received - before) / 1024, said: said.seen }
})

/** Many that play, or none. Milliseconds of each second, and MB. */
const play = (name: string | undefined, films: Film[]) => open(async (page) => {
  type Window_ = { contest: Contest }
  if (name) await page.evaluate(([name, films, many]) => (window as unknown as Window_).contest.start(name as never, films, many), [name, films, MANY] as const)
  await wait(3000)
  const mb = await memory(), before = await lab.busy()
  const { frames } = await page.evaluate((ms) => (window as unknown as Window_).contest.measure(ms), SECONDS * 1000)
  const after = await lab.busy()
  return { cpu: ((after.cpu - before.cpu) / SECONDS) * 1000, gpu: ((after.gpu - before.gpu) / SECONDS) * 1000, mb, fps: frames }
})

const shown: Shown = await (await fetch(`${site.url}bench/files.json`)).json(), only = process.argv[2] as Format | undefined, pick = process.env.PLAYERS?.split(','), load = loadavg()[0]!
const results: Record<string, unknown> = {}
for (const format of (only ? [only] : ['lottie-css', 'lottie', 'lottie-full', 'rive']) as Format[]) {
  const names = players[format].map((it) => it.name as string).filter((n) => !pick || pick.includes(n)), films = shown[format]
  const visits: Record<string, Awaited<ReturnType<typeof visit>>[]> = {}, plays: Record<string, Awaited<ReturnType<typeof play>>[]> = {}
  // The server compresses each file once, which nobody should wait for.
  for (const name of names) for (const film of films) await visit(name, film, undefined)
  for (const [i, film] of films.entries()) for (const [which, on] of Object.entries(LINES)) for (const name of rotate(names, i * 2)) (visits[`${name} ${which}`] ??= []).push(await visit(name, film, on))
  for (let round = 0; round < ROUNDS; round++) for (const name of rotate(['', ...names], round * 3)) (plays[name] ??= []).push(await play(name || undefined, films))
  const of = <T extends object>(all: T[], key: keyof T) => median(all.map((it) => it[key] as number)), idle = plays['']!
  results[format] = names.map((name) => {
    const lines = Object.fromEntries(Object.keys(LINES).map((it) => { const all = visits[`${name} ${it}`]!; return [it, { seen: Math.round(of(all, 'seen')), moves: Math.round(of(all, 'moves')), said: Math.round(of(all, 'said')) }] }))
    const less = (key: 'cpu' | 'gpu' | 'mb') => Math.max(0, Math.round((of(plays[name]!, key) - of(idle, key)) * 10) / 10)
    const fps = plays[name]!.some((it) => it.fps === null) ? null : Math.round(of(plays[name]!, 'fps'))
    return { name, kb: Math.round(of(visits[`${name} 4g`]!, 'kb')), lines, cpu: less('cpu'), gpu: less('gpu'), mb: Math.round(less('mb')), fps, cpus: plays[name]!.map((it) => Math.round(it.cpu - of(idle, 'cpu'))) }
  })
  console.table(Object.fromEntries((results[format] as { name: string; kb: number; lines: Record<string, { seen: number; moves: number; said: number }>; cpu: number; gpu: number; mb: number; fps: number | null; cpus: number[] }[]).map((it) => [it.name, { KB: it.kb, ...Object.fromEntries(Object.entries(it.lines).map(([on, { seen, moves, said }]) => [`${on}: seen / moves (said)`, `${seen} / ${moves} (${said})`])), 'cpu ms/s': it.cpu, 'gpu ms/s': it.gpu, MB: it.mb, fps: it.fps, 'cpu, each': it.cpus.join(' ') }])))
}
writeFileSync(process.env.TO ?? '/dev/null', JSON.stringify({ date: new Date().toISOString().slice(0, 10), machine: cpus()[0]!.model, gpu: lab.gpu.renderer, browser: lab.browser.version(), load, lines: LINES, results }, null, 2))
await lab.browser.close()
proxy.close()
site.close()
process.exit()
