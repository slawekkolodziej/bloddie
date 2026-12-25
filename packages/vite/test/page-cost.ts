/**
 * What an animation at the top of a page costs it, on a slow connection and a slow device, from a cold cache:
 *
 *     node test/page-cost.ts FILE.json ...
 *     LIGHTHOUSE=/path/to/node_modules/lighthouse node test/page-cost.ts FILE.json ...
 *
 * The same page is built with Vite in several ways: with an empty box, the live player, compiled animations
 * without and with their picture and with `priority`, both builds of lottie-web, and if asked for with `css`
 * an animation that only CSS moves. Variants take turns. As in the player's load-cost.ts,
 * the server is slow by itself and the browser shares its cores with busy loops, since Chromium slows neither
 * workers nor their network down. HEAVY=1 gives the page a stylesheet, a script and a main image of its own, as
 * most have, for the variants with `priority` to compete with. By default all responses share the line, as with
 * hosts that ignore what browsers say about priority; H2=1 serves over HTTP/2 and sends what is urgent first. With LIGHTHOUSE, that measures the same pages with its mobile preset, which
 * simulates the slowness; SLOW=1 makes it measure what really happened behind the slow server.
 */
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash, X509Certificate } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createSecureServer } from 'node:http2'
import { cpus, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateRawSync, deflateSync, gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'
import { build, type InlineConfig } from 'vite'

const { LIGHTHOUSE } = process.env
const RUNS = Number(process.env.RUNS ?? 5)
const SLOW = !LIGHTHOUSE || !!process.env.SLOW
/** Seconds to watch it play. */
const PLAY = Number(process.env.PLAY ?? 2)
const H2 = !!process.env.H2
const HEAVY = !!process.env.HEAVY
const [RTT, KBIT, CPU] = SLOW ? [150, 1600, 4] : [0, 0, 1]
const CORES = 4
const variants = (process.env.VARIANTS ?? 'none,live,compiled,priority,picture,picture-priority,lottie,lottie-light').split(',')

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const temp = mkdtempSync(join(tmpdir(), 'page-cost-'))
const text = 'Teams use it to plan their week, share what they learned and see where the time goes. It works next to the tools they already have, and it is ready in a few minutes. '
const { default: bloddie } = (await import('../dist/index.js' as string)) as typeof import('../src/plugin.ts')

const size = (file: string) => {
  const { w, h } = JSON.parse(readFileSync(file, 'utf8'))
  return [w, h]
}
const page = (box: string, script: string, [w, h]: number[]) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Plan your week</title><meta name="description" content="A page like many">
<link rel="icon" href="data:,"><link rel="stylesheet" href="./page.css">${HEAVY ? '<script type="module" src="./app.js"></script>' : ''}${script && `<script type="module" src="./${script}"></script>`}</head>
<body><h1>Plan your week together</h1><p>${text}</p>${HEAVY ? '<img src="./photo.png" alt="" width="360" height="200" style="width:100%;height:auto">' : ''}<div class="box" style="aspect-ratio:${w}/${h}">${box}</div><main>${`<p>${text.repeat(3)}</p>`.repeat(6)}</main></body></html>`

/** Noise that compresses by about half, always the same. */
let seed = 1
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const words = (n: number) => Array.from({ length: n }, () => 'c' + Math.floor(random() * 1e9).toString(36))
const heavyCss = () => words(4200).map((name) => `.${name}{margin:${Math.floor(random() * 99)}px}`).join('')
const heavyScript = () => `window.words = ${JSON.stringify(words(16000).join(' '))}`
function heavyImage() {
  const [w, h] = [360, 200]
  const rows = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.of(0), Buffer.from(Array.from({ length: w }, () => Math.floor(random() * 256)))])))
  const chunk = (type: string, data: Buffer) => {
    const all = Buffer.concat([Buffer.alloc(4), Buffer.from(type), data, Buffer.alloc(4)])
    all.writeUInt32BE(data.length)
    all.writeUInt32BE(crc32(all.subarray(4, -4)), all.length - 4)
    return all
  }
  const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0])
  header.writeUInt32BE(w)
  header.writeUInt32BE(h, 4)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

/**
 * The page of packages/tiny: its element in the page itself, and early requests for all that the worker is going to
 * want. `tiny-still` has the first picture in the page as well. In `tiny+tiny+live` there are three next to each
 * other, of FILE and those in EXTRA.
 */
function prepareTiny(root: string, files: string[], variant: string) {
  const dist = here('../../tiny/dist/')
  const out = join(root, 'dist')
  const wants: string[] = []
  const raster = variant.includes('raster')
  let part = ''
  variant.split('+').forEach((kind, i) => {
    if (!kind.startsWith('tiny')) return
    const said = spawnSync(join(dist, 'flatcli'), [join(out, `a${i}.fl`), files[i]!], { encoding: 'utf8' }).stdout
    if (!said.startsWith('OK')) throw new Error(`${files[i]} does not fit: ${said}`)
    writeFileSync(join(out, `a${i}.fl`), deflateRawSync(readFileSync(join(out, `a${i}.fl`)), { level: 9 }))
    wants.push(`a${i}.fl`)
    if (/blur|shadow|blend/.test(said)) part = '.fx'
    else if (!/images=0/.test(said)) part ||= '.images'
  })
  wants.push('worker.js')
  copyFileSync(join(dist, raster ? 'worker.raster.js' : 'worker.js'), join(out, 'worker.js'))
  if (raster) {
    copyFileSync(join(dist, `tiny${part}.wasm`), join(out, 'tiny.fx.wasm'))
    wants.push('tiny.fx.wasm')
  }
  const early = `<script>for(let u of ${JSON.stringify(wants)})fetch(u${variant.includes('-low') ? ',{priority:"low"}' : ''})</script>`
  const code = `<script type="module">${readFileSync(join(dist, 'index.js'), 'utf8')}</script>`
  const html = join(out, 'index.html')
  writeFileSync(html, readFileSync(html, 'utf8').replace('</head>', () => `${early}${code}</head>`))
}

const EXTRA = process.env.EXTRA?.split(',') ?? []

async function prepare(file: string, variant: string) {
  const root = join(temp, basename(file), variant)
  mkdirSync(root, { recursive: true })
  copyFileSync(file, join(root, 'file.json'))
  const [w, h] = size(file)
  const tag = `<bloddie-player src="./file.json" autoplay loop width="${w}" height="${h}"></bloddie-player>`
  const lottie = (path: string) => `import lottie from '${here('../node_modules/lottie-web/' + path)}'
import path from './file.json?url'
lottie.loadAnimation({ container: document.querySelector('.box'), renderer: 'svg', loop: true, autoplay: true, path })`
  const tiny = (i: number) => `<bloddie-tiny src="a${i}.fl" style="width:100%;height:100%"></bloddie-tiny>`
  const element = `import ${JSON.stringify(here('../../player/dist/element.js'))}`
  let [box, script, code, plugins] = (
    {
      none: ['', '', '', []],
      tiny: [tiny(0), '', '', []],
      live: [tag.replace('./file.json', './file-as-it-is.json'), 'main.js', element, []],
      compiled: [tag, '', '', [bloddie({ css: false, still: false })]],
      picture: [tag, '', '', [bloddie({ css: false })]],
      priority: [tag.replace(' autoplay', ' priority autoplay'), '', '', [bloddie({ css: false, still: false })]],
      'picture-priority': [tag.replace(' autoplay', ' priority autoplay'), '', '', [bloddie({ css: false })]],
      css: [tag.replace(' autoplay', ' render="css" autoplay'), '', '', [bloddie()]],
      lottie: ['', 'main.js', lottie('build/player/lottie.js'), []],
      'lottie-light': ['', 'main.js', lottie('build/player/lottie_light.js'), []],
    } as Record<string, [string, string, string, NonNullable<InlineConfig['plugins']>]>
  )[variant.startsWith('tiny') ? 'tiny' : variant.replace(/-(low|high)$|[+].*/, '')]!
  const kinds = variant.split('+')
  if (kinds.length > 1) {
    const boxes = kinds.map((kind, i) => `<div style="flex:1;min-width:0">${kind === 'live' ? tag.replace('./file.json', `./live${i}.json`) : tiny(i)}</div>`)
    box = `<div style="display:flex;height:100%">${boxes.join('')}</div>`
    if (kinds.includes('live')) [script, code] = ['main.js', element]
  }
  if (variant.endsWith('-still')) {
    // The very picture that the plugin makes, below the canvas until that has one.
    if (!existsSync(join(temp, basename(file), 'picture-priority/dist'))) await prepare(file, 'picture-priority')
    const still = /<img data-still.*? alt=""[^>]*>/.exec(readFileSync(join(temp, basename(file), 'picture-priority/dist/index.html'), 'utf8'))![0].replace(/ style="[^"]*"/, '')
    if (!still.includes('src="data:')) throw new Error(`the first picture of ${file} is too large for the page`)
    box = `<div style="position:relative;height:100%">${still.replace(' alt=""', ' alt="" style="position:absolute;width:100%;height:100%;object-fit:contain"')}${box}<script>document.currentScript.previousSibling.addEventListener("ready",e=>e.target.previousSibling.remove())</script></div>`.replace('"></bloddie', ';position:relative"></bloddie')
  }
  writeFileSync(join(root, 'page.css'), 'body{margin:0 auto;max-width:42rem;padding:1rem;font:1rem/1.6 system-ui,sans-serif}.box{width:100%;max-height:60vh}bloddie-player{width:100%;height:100%}' + (HEAVY ? heavyCss() : ''))
  if (HEAVY) {
    writeFileSync(join(root, 'app.js'), heavyScript())
    writeFileSync(join(root, 'photo.png'), heavyImage())
  }
  if (script) writeFileSync(join(root, script), code)
  writeFileSync(join(root, 'index.html'), page(box, script, [w, h]))
  await build({ root, base: './', logLevel: 'error', build: { assetsInlineLimit: 0 }, plugins })
  const files = [file, ...EXTRA]
  if (kinds.length > 1) kinds.forEach((kind, i) => kind === 'live' && copyFileSync(files[i]!, join(root, `dist/live${i}.json`)))
  if (variant.includes('tiny')) return prepareTiny(root, files, variant)
  // Hints that ask to be sent before or after everything else, whatever the plugin has decided.
  const html = join(root, 'dist/index.html')
  if (/-(low|high)$/.test(variant)) writeFileSync(html, readFileSync(html, 'utf8').replaceAll(',{priority:"low"})', ')').replace(/<script>fetch.*?<\/script>/, (script) => (variant.endsWith('low') ? script.replace(/\)(;b|<)/g, ',{priority:"low"})$1') : script)))
  if (variant === 'live') copyFileSync(file, join(root, 'dist/file-as-it-is.json'))
}

/** One narrow line for everything that is being sent, a packet each in turn. */
const waiting: { left: number; urgency: number; done: () => void }[] = []
let timer: ReturnType<typeof setTimeout> | undefined
let credit = 0
let then = 0
function pump() {
  const now = performance.now()
  credit += ((now - then) * KBIT!) / 8
  then = now
  while (credit > 0 && waiting.length) {
    // The most urgent first, and those that are equally urgent in turn.
    const urgency = Math.min(...waiting.map((each) => each.urgency))
    const next = waiting.splice(waiting.findIndex((each) => each.urgency === urgency), 1)[0]!
    const packet = Math.min(1400, next.left)
    next.left -= packet
    credit -= packet
    if (next.left > 0) waiting.push(next)
    else next.done()
  }
  timer = waiting.length ? setTimeout(pump, 2) : undefined
}
const send = (bytes: number, urgency: number) =>
  new Promise<void>((done) => {
    if (!KBIT) return done()
    waiting.push({ left: bytes, urgency, done })
    if (timer) return
    credit = 0
    then = performance.now()
    timer = setTimeout(pump, 2)
  })

const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', json: 'application/json', svg: 'image/svg+xml' }
const packed = new Map<string, Buffer>()
let log: string[] = []
let bytes = 0
async function answer(request: IncomingMessage, response: ServerResponse) {
  // 3 is what a request without the header has.
  const urgency = H2 ? Number(/u=(\d)/.exec(`${request.headers.priority}`)?.[1] ?? 3) : 0
  const path = new URL(request.url!, 'http://x').pathname
  const file = join(temp, path.endsWith('/') ? path + 'index.html' : path)
  if (!existsSync(file)) return void response.writeHead(404).end()
  if (!packed.has(file)) packed.set(file, gzipSync(readFileSync(file), { level: 9 }))
  const body = packed.get(file)!
  if (RTT) await new Promise((done) => setTimeout(done, RTT))
  await send(300, urgency)
  response.writeHead(200, { 'content-type': types[file.split('.').pop()!] ?? 'application/octet-stream', 'content-encoding': 'gzip', 'content-length': body.length, 'cache-control': 'max-age=31536000' })
  for (let at = 0; at < body.length; at += 7000) {
    const piece = body.subarray(at, at + 7000)
    await send(piece.length, urgency)
    response.write(piece)
  }
  response.end()
  log.push(path)
  bytes += body.length
}
const key = join(temp, 'key.pem')
const cert = join(temp, 'cert.pem')
if (H2) execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore' })
const server = H2 ? createSecureServer({ key: readFileSync(key), cert: readFileSync(cert) }, answer as any) : createServer(answer)
/** Chromium keeps nothing in its cache that comes with a certificate it does not know. */
const trust = H2
  ? ['--ignore-certificate-errors-spki-list=' + createHash('sha256').update(new X509Certificate(readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64')]
  : []
await new Promise<void>((done) => server.listen(0, () => done()))
const origin = `http${H2 ? 's' : ''}://localhost:${(server.address() as { port: number }).port}`

const busy: ChildProcess[] = []
/** Runs what starts a browser so that the browser gets one part in CPU of a few cores. */
async function slowly<T>(start: () => Promise<T>) {
  if (CPU === 1) return start()
  const first = cpus().length - CORES
  const cores = Array.from({ length: CORES }, (_, i) => first + i)
  spawnSync('taskset', ['-apc', cores.join(','), `${process.pid}`])
  if (!busy.length) for (const core of cores) for (let i = 1; i < CPU!; i++) busy.push(spawn('taskset', ['-c', `${core}`, 'sh', '-c', 'while :; do :; done']))
  const result = await start()
  spawnSync('taskset', ['-apc', `0-${first - 1}`, `${process.pid}`])
  return result
}

const median = (all: number[]) => all.sort((a, b) => a - b)[all.length >> 1]!
type Row = Record<string, number>
const LONGEST = 20_000

/** Notes when the animation is on the screen, by what each player does to the page. */
function watch() {
  const t: any = ((window as any).times = { shift: 0, lcp: 0, fcp: 0, runs: 0, what: '' })
  const on = (type: string, each: (entry: any) => void) => new PerformanceObserver((list) => list.getEntries().forEach(each)).observe({ type, buffered: true })
  on('layout-shift', (entry) => (t.shift += entry.value))
  on('largest-contentful-paint', (entry) => Object.assign(t, { lcp: entry.startTime, what: entry.element?.tagName }))
  on('paint', (entry) => entry.name === 'first-contentful-paint' && (t.fcp = entry.startTime))
  t.tbt = 0
  on('longtask', (entry) => (t.tbt += entry.duration - 50))
  const look = () => {
    const box = document.querySelector('.box')
    const player: any = box?.querySelector('bloddie-player')
    const tiny = [...(box?.querySelectorAll('bloddie-tiny') ?? [])]
    if (tiny.length || (box?.querySelectorAll('bloddie-player').length ?? 0) > 1) {
      const live: any[] = [...box!.querySelectorAll('bloddie-player')]
      let left = tiny.length
      for (const each of tiny) each.addEventListener('ready', () => left--)
      const wait = () => {
        if (left || !live.every((each) => each.player?.info)) return void setTimeout(wait, 5)
        requestAnimationFrame(() => requestAnimationFrame(() => (t.runs = performance.now())))
      }
      return wait()
    }
    const still = player?.querySelector('img')
    const runs = player ? 'css' in player.dataset || (still ? still.style.visibility === 'hidden' : player.player?.info) : box?.querySelector('svg g')
    // Its frame is on the screen in the frame after the next.
    if (runs) requestAnimationFrame(() => requestAnimationFrame(() => (t.runs = performance.now())))
    else setTimeout(look, 10)
  }
  look()
}

async function own(url: string, variant: string, browser: Awaited<ReturnType<typeof chromium.launch>>): Promise<Row> {
  const context = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true })
  const tab = await context.newPage()
  const said: string[] = []
  tab.on('console', (message) => said.push(message.text()))
  tab.on('pageerror', (error) => said.push(error.message))
  const session = await context.newCDPSession(tab)
  await session.send('Performance.enable')
  await tab.addInitScript(watch)
  await tab.goto(url)
  if (variant !== 'none') await tab.waitForFunction(() => (window as any).times.runs, undefined, { timeout: LONGEST }).catch(async () => {
    throw new Error(`${url} never played: ${said.join('; ')}, ${await tab.evaluate(async () => {
      const element: any = document.querySelector('bloddie-player')
      return JSON.stringify([(window as any).times, document.visibilityState, element?.innerHTML.slice(-120), element?.player?.info, performance.now(), performance.getEntriesByType('resource').map(({ name }) => name.replace(/.*\//, ''))])
    })}, sent ${log.join(' ')}`)
  })
  await tab.waitForTimeout(500)
  const times: Row = await tab.evaluate(() => (window as any).times)
  // From here on it only plays.
  const task = async () => (await session.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!.value * 1000
  const loading = await task()
  await tab.waitForTimeout(PLAY * 1000)
  const playing = PLAY && ((await task()) - loading) / PLAY
  await context.close()
  return { ...times, loading, playing }
}

async function lighthouse(url: string, launch: () => Promise<{ port: number; kill(): void }>): Promise<Row> {
  const { default: run } = await import(join(LIGHTHOUSE!, 'core/index.js'))
  const chrome = await launch()
  try {
    const { lhr } = await run(url, { port: chrome.port, onlyCategories: ['performance'], logLevel: 'silent', ...(SLOW && { throttlingMethod: 'provided' }) })
    if (lhr.runtimeError) throw new Error(lhr.runtimeError.message)
    const of = (id: string) => lhr.audits[id]?.numericValue ?? 0
    return {
      score: lhr.categories.performance.score * 100,
      fcp: of('first-contentful-paint'),
      lcp: of('largest-contentful-paint'),
      speed: of('speed-index'),
      tbt: of('total-blocking-time'),
      shift: of('cumulative-layout-shift'),
      work: of('mainthread-work-breakdown'),
    }
  } finally {
    chrome.kill()
  }
}

try {
  const files = process.argv.slice(2)
  for (const file of files) for (const variant of variants) await prepare(file, variant)
  const { launch } = LIGHTHOUSE ? await import(join(LIGHTHOUSE, '../chrome-launcher/dist/index.js')).catch(() => import(process.env.CHROME_LAUNCHER!)) : { launch: undefined }
  const chrome = () => slowly(() => launch({ chromePath: chromium.executablePath(), chromeFlags: ['--headless=new', '--no-sandbox', ...trust] })) as Promise<{ port: number; kill(): void }>
  const browser = LIGHTHOUSE ? undefined : await slowly(() => chromium.launch({ args: trust }))
  const rows = new Map<string, Row[]>()
  let repeated = 0
  for (let i = 0; i < RUNS; i++) {
    for (const file of files) {
      const again = [...variants]
      for (let variant; (variant = again.shift()); ) {
        const url = `${origin}/${basename(file)}/${variant}/dist/`
        log = []
        bytes = 0
        const row = await (LIGHTHOUSE ? lighthouse(url, chrome) : own(url, variant, browser!)).catch((error: Error) => {
          // Somebody else's container came or went on this machine, and Chromium dropped all its requests.
          if (!/NETWORK_CHANGED|Failed to fetch/.test(error.message) || ++repeated > 20) throw error
          return undefined
        })
        if (!row) {
          again.push(variant)
          continue
        }
        rows.set(url, [...(rows.get(url) ?? []), { ...row, requests: log.length, kb: bytes / 1024 }])
        if (new Set(log).size < log.length) throw new Error(`${url} got a file twice: ${log.join(' ')}`)
      }
    }
  }
  for (const file of files) {
    console.log(`\n${basename(file)}, ${(gzipSync(readFileSync(file), { level: 9 }).length / 1024).toFixed(1)} KB gzip`)
    for (const variant of variants) {
      const all = rows.get(`${origin}/${basename(file)}/${variant}/dist/`)!
      const cells = Object.keys(all[0]!).map((key) => (typeof all[0]![key] === 'string' ? `${key} ${all[0]![key]}` : `${key} ${median(all.map((row) => row[key]!)).toFixed(key === 'shift' ? 3 : key === 'kb' ? 1 : 0)}`))
      console.log(`  ${variant.padEnd(13)}${cells.map((cell) => cell.padEnd(12)).join('')}`)
    }
  }
  if (repeated) console.log(`\n${repeated} runs repeated because of the network`)
  await browser?.close()
} finally {
  for (const child of busy) child.kill()
  server.close()
  rmSync(temp, { recursive: true, force: true })
}
