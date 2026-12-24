/**
 * What an animation costs on a slow connection and a slow device, from a cold cache:
 *
 *     node test/load-cost.ts [name=path-in-corpus ...]
 *     PRELOAD=1 node test/load-cost.ts   # also compare starting the downloads in the head of the page
 *
 * Chromium cannot slow a worker down or give it a slow network, so both happen outside of it. The server
 * answers after one round trip and shares its bandwidth between all responses. Connections cost nothing
 * extra, as with HTTP/2 on the page's own origin. For the CPU the whole browser runs on a few cores next to
 * enough busy loops to leave it one part in CPU, which holds for compiling, too. Work of a few milliseconds
 * can escape that, so differences below 10 ms mean nothing.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import { cpus } from 'node:os'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chromium, type CDPSession } from '@playwright/test'

const RTT = Number(process.env.RTT ?? 150)
const KBIT = Number(process.env.KBIT ?? 1600)
const CPU = Number(process.env.CPU ?? 4)
const RUNS = Number(process.env.RUNS ?? 9)
const PRELOAD = process.env.PRELOAD === '1'
const CORES = 4
const HEAD = 300

const root = fileURLToPath(new URL('..', import.meta.url))
/** Another checkout's to compare with, or to borrow the corpus of. */
const dist = process.env.DIST ?? `${root}dist`
const corpus = process.env.CORPUS ?? `${root}../../corpus`
const types: Record<string, string> = { js: 'text/javascript', wasm: 'application/wasm', json: 'application/json' }

const files = Object.fromEntries(
  (process.argv.length > 2
    ? process.argv.slice(2)
    : [
        'basic=android/lottiefiles/clock.json',
        'booleans=android/lottiefiles/a_mountain.json',
        'text=android/Tests/CenteredText.json',
        'effects=android/lottiefiles/finish,done.json',
        'large=android/lottiefiles/motorcycle.json',
      ]
  ).map((arg) => arg.split(/=(.*)/) as [string, string]),
)

interface Sent {
  name: string
  bytes: number
  from: number
  to: number
}

/** One narrow line for everything that is being sent, a packet each in turn. */
const waiting: { left: number; done: () => void }[] = []
let timer: ReturnType<typeof setTimeout> | undefined
let credit = 0
let then = 0
function pump() {
  const now = performance.now()
  credit += ((now - then) * KBIT) / 8
  then = now
  while (credit > 0 && waiting.length) {
    const next = waiting.shift()!
    const packet = Math.min(1400, next.left)
    next.left -= packet
    credit -= packet
    if (next.left > 0) waiting.push(next)
    else next.done()
  }
  timer = waiting.length ? setTimeout(pump, 2) : undefined
}
const send = (bytes: number) =>
  new Promise<void>((done) => {
    waiting.push({ left: bytes + HEAD, done })
    if (timer) return
    credit = 0
    then = performance.now()
    timer = setTimeout(pump, 2)
  })

let log: Sent[] = []
const packed = new Map<string, Buffer>()
/** Pretends the page has work of its own: tasks of BUSY ms with a tenth of that between them. */
const BUSY = Number(process.env.BUSY ?? 0)
const page = `<!doctype html><meta charset=utf-8><canvas style="width:300px;height:300px"></canvas>
<script type=module>
if (${BUSY}) setInterval(() => { for (const end = performance.now() + ${BUSY}; performance.now() < end;); }, ${BUSY * 1.1})
import { Player } from './dist/index.js'
const t = window.times = { start: performance.timeOrigin + performance.now() }
const canvas = document.querySelector('canvas')
const src = new URLSearchParams(location.search).get('src')
if (src) {
const player = window.player = new Player(canvas, { src, autoplay: true, loop: true })
player.on('error', (error) => (t.error = error.message))
player.on('ready', () => {
  t.ready = performance.timeOrigin + performance.now()
  // The worker draws in its next frame, and what it drew is on the screen in the one after that.
  requestAnimationFrame(() => requestAnimationFrame(() => (t.shown = performance.timeOrigin + performance.now())))
})
}
</script>`

const server = createServer(async (request, response: ServerResponse) => {
  const from = Date.now()
  const { pathname, searchParams } = new URL(request.url!, 'http://x')
  if (pathname === '/') {
    const src = searchParams.get('src')?.split('/').map(encodeURIComponent).join('/')
    const hints = `<script>
bloddieEarly = { worker: fetch('/dist/worker.js').then((response) => response.arrayBuffer()) }
for (const url of ['/dist/engine.wasm', '${src}']) bloddieEarly[new URL(url, document.baseURI)] = fetch(url)
</script>`
    return void response.setHeader('content-type', 'text/html').end(searchParams.has('preload') ? page.replace('<canvas', hints + '<canvas') : page)
  }
  const [, folder, ...rest] = decodeURIComponent(pathname).split('/')
  const file = [folder === 'corpus' ? corpus : dist, ...rest].join('/')
  if (!existsSync(file)) return void response.writeHead(404).end()
  if (!packed.has(file)) packed.set(file, gzipSync(readFileSync(file), { level: 9 }))
  const body = packed.get(file)!
  await new Promise((done) => setTimeout(done, RTT))
  response.writeHead(200, {
    'content-type': types[file.split('.').pop()!] ?? 'application/octet-stream',
    'content-encoding': 'gzip',
    'content-length': body.length,
    'cache-control': 'max-age=3600',
  })
  // In pieces, since a module compiles while it arrives.
  for (let at = 0; at < body.length; at += 14_000) {
    const piece = body.subarray(at, at + 14_000)
    await send(piece.length)
    response.write(piece)
  }
  response.end()
  log.push({ name: pathname.replace(/.*\//, ''), bytes: body.length, from, to: Date.now() })
})
await new Promise<void>((done) => server.listen(0, () => done()))
const origin = `http://localhost:${(server.address() as { port: number }).port}`

const busy: ChildProcess[] = []
if (CPU > 1) {
  const first = cpus().length - CORES
  const cores = Array.from({ length: CORES }, (_, i) => first + i)
  // Children inherit it, so everything of the browser is on these cores.
  spawnSync('taskset', ['-pc', cores.join(','), `${process.pid}`])
  for (const core of cores) for (let i = 1; i < CPU; i++) busy.push(spawn('taskset', ['-c', `${core}`, 'sh', '-c', 'while :; do :; done']))
}
const browser = await chromium.launch()
if (CPU > 1) spawnSync('taskset', ['-apc', `0-${cpus().length - CORES - 1}`, `${process.pid}`])

/** Milliseconds the main thread was busy. */
async function taskTime(session: CDPSession) {
  const { metrics } = await session.send('Performance.getMetrics')
  return metrics.find((m) => m.name === 'TaskDuration')!.value * 1000
}

/** The same for as long a look at the page without an animation. */
async function idle(ms: number) {
  const context = await browser.newContext()
  const tab = await context.newPage()
  const session = await context.newCDPSession(tab)
  await session.send('Performance.enable')
  await tab.goto(origin)
  await tab.waitForTimeout(ms)
  const time = await taskTime(session)
  await context.close()
  return time
}

const median = (all: number[]) => all.sort((a, b) => a - b)[all.length >> 1]!
try {
  for (const [name, path] of Object.entries(files)) {
    const runs: Record<string, number>[] = []
    const hinted: number[] = []
    let sent: Sent[] = []
    for (let i = 0; i < (PRELOAD ? 2 * RUNS : RUNS); i++) {
      // Take turns going first. Each trial has a fresh HTTP cache.
      const preload = PRELOAD && (i % 4 === 1 || i % 4 === 2)
      const context = await browser.newContext()
      const tab = await context.newPage()
      const session = await context.newCDPSession(tab)
      await session.send('Performance.enable')
      log = []
      await tab.goto(`${origin}/?src=/corpus/${encodeURIComponent(path)}${preload ? '&preload' : ''}`)
      const times = await tab.waitForFunction(() => {
        const { times } = window as any
        return (times?.shown || times?.error) && times
      }, undefined, { timeout: 60_000 })
      const { start, ready, shown, error } = await times.jsonValue()
      if (error) throw new Error(error)
      const nav = shown - (await tab.evaluate(() => performance.timeOrigin))
      if (preload) {
        for (const file of ['engine.wasm', 'worker.js', path.split('/').pop()]) {
          if (log.filter((s) => s.name === file).length !== 1) throw new Error(`downloaded more than once: ${file}`)
        }
        hinted.push(nav)
        await context.close()
        continue
      }
      const busy = await taskTime(session)
      sent = log.filter((s) => s.name !== 'index.js').map((s) => ({ ...s, from: s.from - start, to: s.to - start }))
      runs.push({ nav, ready: ready - start, shown: shown - start, busy: busy - (await idle(shown - start)) })
      await context.close()
    }
    const of = (key: string) => median(runs.map((run) => run[key]!)).toFixed(0).padStart(5)
    const kb = sent.reduce((sum, s) => sum + s.bytes, 0) / 1024
    if (hinted.length) {
      const best = (times: number[]) => Math.min(...times).toFixed(0)
      console.log(`${name} navigation to first frame, default vs preload (ms): best ${best(runs.map((r) => r.nav!))} vs ${best(hinted)}, median ${of('nav')} vs ${median(hinted).toFixed(0)}`)
    }
    console.log(`${name.padEnd(9)} first frame ${of('shown')} ms, ready ${of('ready')}, main thread ${of('busy')}, ${sent.length} requests, ${kb.toFixed(1)} KB`)
    if (process.env.V) for (const s of sent.sort((a, b) => a.from - b.from)) console.log(`    ${s.name.padEnd(18)} ${s.from.toFixed(0).padStart(5)} to ${s.to.toFixed(0).padStart(5)} ms ${(s.bytes / 1024).toFixed(1).padStart(6)} KB`)
  }
} finally {
  await browser.close()
  for (const child of busy) child.kill()
  server.close()
}
