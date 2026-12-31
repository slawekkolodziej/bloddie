/** Everything players share on the main thread: the worker, the observers and the page listeners. */
import { compile, content, get, insist } from './download.ts'
import { filmMask, Op, rivMask, type FromWorker, type Given, type Helper, type ToWorker } from './protocol.ts'
import type { Stats } from './types.ts'

/** The player side that this module talks to. */
export interface Client {
  canvas: HTMLCanvasElement
  seen(margin: string, near: boolean, empty: boolean): void
  resized(width: number, height: number): void
  receive(type: string, detail: unknown): void
}

declare global {
  /**
   * Downloads that a script in the head of the page has started before this one was there: by absolute URL, and
   * that of `worker.js` under `worker`. See "The first animation" in docs/architecture.md.
   */
  var bloddieEarly: Record<string, Promise<any>> | undefined
}

declare global {
  /** Who uses this player. `bloddie/optimized` brings another one, and warns about that. */
  var bloddieUsed: (() => void) | undefined
}
const used = () => (globalThis.bloddieUsed ??= () => {})()

export interface Config {
  /** Where `worker.js` is served from. Needed only when a bundler or CDN moved it. */
  workerUrl?: string | URL
  /** Where `engine.wasm` is served from, with the other `.wasm` files next to it. */
  wasmUrl?: string | URL
}

let config: Config = {}
/** The one that runs. */
let worker: Worker | undefined
/** Settles when there is one, or there will never be. */
let starting: Promise<void> | undefined
let urgent = false
/** The script of the worker on its way into the HTTP cache, where Safari finds only complete files. */
let cached: Promise<unknown> | undefined
let failure: Error | undefined
let listening = false
let queue: ToWorker[] = []
let transfers: Transferable[] = []
let statsWaiters: ((stats: Stats) => void)[] = []
let sizes: ResizeObserver | undefined
let lastId = 0
const coming: string[] = []
const clients = new Map<number, Client>()
const byCanvas = new Map<Element, Client>()
const margins = new Map<string, IntersectionObserver>()

// After the wasm URL: machine script and rig (Lottie only), interaction, then sound and score.
let scripts: string[]
export const loadSound = (): Promise<typeof import('./sound.ts')> => FINISHED ? import(scripts.at(-2)!) : import('./sound.js')
/** Written out, so that bundlers find them. */
const helpers: Record<Helper, () => Promise<{ serve(port: MessagePort, canvas?: HTMLCanvasElement): void }>> = {
  svg: ENGINE ? () => import('./svg.js') : undefined!,
  interact: () => FINISHED ? import(scripts[ENGINE ? 1 : 3]!) : import('./interact.js') as Promise<any>,
}

/** Sets the locations of the worker and the engine. Call it before the first animation loads. */
export function configure(options: Config) {
  if (MAIN) used()
  if (FINISHED && (ACTS || COMPILED_SOUND)) {
    scripts = String(options.wasmUrl).split('#').map(url => new URL(url, document.baseURI).href)
    options = { ...options, wasmUrl: scripts.join('#') }
  }
  config = options
}

const absolute = (url: string | URL | undefined) => url && new URL(url, document.baseURI).href

function spawn(): Worker {
  // Read through a variable: bundlers would otherwise treat the sibling path as one more asset.
  const here = import.meta.url
  let url = absolute(config.workerUrl)
  if (!url && /^http/.test(here) && new URL(here).origin !== location.origin) url = here.replace(/[^/]*$/, 'worker.js')
  // Bundlers recognise exactly this expression, so it has to stay in one piece, options included.
  if (!url) return new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  if (new URL(url).origin !== location.origin) {
    // A worker has to be same-origin, but what it imports only needs CORS.
    url = URL.createObjectURL(new Blob([`import ${JSON.stringify(url)}`], { type: 'text/javascript' }))
  }
  return new Worker(url, { type: 'module' })
}

/**
 * Where the worker's script is. Only the bundler knows, and it tells nobody but `new Worker`, so for one call something
 * else takes the arguments. This touches the page's globals: never do it unless an animation is urgent.
 */
function script(): string {
  const real = Worker
  let found = ''
  try {
    globalThis.Worker = function (url: string | URL) {
      found = `${url}`
    } as any
    spawn()
  } catch {
    // The page does not allow it. Then the script comes when the browser likes.
  } finally {
    if (Worker !== real) globalThis.Worker = real
  }
  return found
}

/** The engine and the worker matter as much as the photos of the page, if they are not on their way yet. */
export const hurry = () => (urgent = true)

/** Hands over a download. If it fails, the worker tries for itself and knows what to say. */
function bring(url: string, what: Promise<Given>) {
  coming.push(url)
  what.catch(() => undefined).then((data) => send([Op.Given, url, data], data instanceof WebAssembly.Module ? undefined : data))
}

/**
 * Before the first worker: downloads the engine and the animation at `url`, and creates the worker when the page has
 * nothing better to do. A worker could not ask for them before its own code is there, which browsers download after
 * everything else. With an urgent animation nothing waits.
 */
export function prepare(url: string | undefined, priority?: 'high' | 'low') {
  if (worker) return
  const mask = MAIN && url ? (filmMask(url) ?? rivMask(url)) : undefined
  const early = globalThis.bloddieEarly ?? {}
  if (!coming.length) {
    const own = absolute(config.wasmUrl ?? (config.workerUrl && new URL('./engine.wasm', absolute(config.workerUrl))))
    const core = own ?? new URL('./engine.wasm', import.meta.url).href
    const prio = urgent ? 'high' : 'low'
    bring('', compile(core, early[FINISHED && (ACTS || COMPILED_SOUND) ? scripts[0]! : core], prio))
    if (MAIN) {
      const preloadUrls = {
        lines: /* @__PURE__ */ new URL('./lines.wasm', import.meta.url),
        drawings: /* @__PURE__ */ new URL('./drawings.wasm', import.meta.url),
        images: /* @__PURE__ */ new URL('./images.wasm', import.meta.url),
        fx: /* @__PURE__ */ new URL('./fx.wasm', import.meta.url),
        reel: /* @__PURE__ */ new URL('./reel.wasm', import.meta.url),
        acts: /* @__PURE__ */ new URL('./acts.wasm', import.meta.url),
        original: /* @__PURE__ */ new URL('./original.wasm', import.meta.url),
      }
      const at = (name: keyof typeof preloadUrls) => (own ? new URL(`./${name}.wasm`, own) : preloadUrls[name]).href
      const want = new Set<string>()
      for (const key of Object.keys(early)) if (key.endsWith('.wasm') && key !== core) want.add(key)
      if (mask !== undefined) {
        if (mask & ((1 << 21) | (1 << 28) | (1 << 29))) want.add(at('lines'))
        if (mask & ((1 << 19) | (1 << 20) | (1 << 23) | 2 | 64 | (1 << 25) | (1 << 26))) want.add(at('drawings'))
        if (mask & (64 | (1 << 25))) want.add(at('images'))
        if (mask & (2 | (1 << 26))) want.add(at('fx'))
        if (mask & ((1 << 28) | (1 << 29))) want.add(at('reel'))
        if (mask & (1 << 29)) want.add(at('acts'))
      } else if (url && /\.riv([?#]|$)/i.test(url)) {
        want.add(at('lines'))
        want.add(at('reel'))
      } else {
        want.add(at('original'))
      }
      for (const href of want) bring(href, compile(href, early[href], prio))
    }
    // Browsers download the script of a worker after everything else, unless it is in the HTTP cache by then. What a
    // blob imports is not that late.
    cached = early.worker
    const at = urgent && !cached && script()
    if (at && !at.startsWith('blob:')) cached = fetch(at).then((response) => response.arrayBuffer())
    if (urgent) start()
    // Safari has no requestIdleCallback.
    else if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 1000 })
    else setTimeout(start, 100)
  }
  // The worker can start playing a film while its images are still arriving.
  if (url && !coming.includes(url)) {
    const streamed = MAIN && mask !== undefined && !!(mask & 64)
    if (!streamed || early[url]) {
      bring(url, get(url, early[url], priority).then(streamed ? (r) => {
        try {
          const probe = new ReadableStream()
          structuredClone(probe, { transfer: [probe] })
          return r.body! as unknown as Given
        } catch {
          return r.arrayBuffer()
        }
      } : content))
    }
  }
}

function fail(cause: unknown) {
  failure = new Error(FINISHED ? 'The worker could not be loaded. Check the connection and the Content-Security-Policy, or set its URL with configure().' : 'Worker URL: configure()', { cause })
  for (const client of [...clients.values()]) client.receive('error', failure)
}

/** Creates the worker as soon as its script is there. Does nothing the second time. */
export const start = () => void (cached ? cached.then(create, create) : create())

/** What a worker gets that never runs is lost, canvases for good. So nothing is sent before one has said something. */
const attempt = () =>
  new Promise<void>((done, lost) => {
    const it = spawn()
    it.onerror = (event) => (worker ? fail(event) : lost(event))
    it.onmessage = ({ data }: MessageEvent<FromWorker[]>) => {
      worker = it
      done()
      for (const [id, type, detail] of data) {
        if (type === 'stats') statsWaiters.splice(0).forEach((resolve) => resolve(detail))
        else if (type === 'calls') note(...detail)
        else if (ACTS && type === 'helper') helpers[detail[0]]().then(({ serve }) => serve(detail[1], clients.get(id)?.canvas), (error) => detail[1].postMessage(error))
        else clients.get(id)?.receive(type, detail)
      }
    }
  })

const create = () =>
  (starting ??= insist(attempt).then(() => {
    queue.unshift([Op.Init, absolute(config.wasmUrl), coming])
    flush()
  }, fail))

/**
 * Tells the worker when the page is called for a refresh, which its own browser may not, and how busy it is: how long it
 * took to hear this question from `asked`, or to have time after a call. In WebKit timeouts go before other tasks, so only
 * the question notices those. It is one try against several, and counts twice.
 */
function note(count: number, asked: number) {
  const times: number[] = []
  let late = (performance.timeOrigin + performance.now() - asked) * 2
  const call = (now: number) => {
    times.push(performance.timeOrigin + now)
    setTimeout(() => {
      late = Math.max(late, performance.now() - now)
      if (times.length < count) requestAnimationFrame(call)
      else send([Op.Calls, times, late])
    })
  }
  requestAnimationFrame(call)
}

function flush() {
  if (!worker) return
  worker.postMessage(queue, transfers)
  queue = []
  transfers = []
}

/** Messages of one task travel together. Before the worker exists they wait for it. */
export function send(message: ToWorker, transfer?: Transferable) {
  if (worker && !queue.length) queueMicrotask(flush)
  queue.push(message)
  if (transfer) transfers.push(transfer)
}

/** What the worker needs to know about the page itself; one listener for all players. */
function listen() {
  if (listening) return
  listening = true
  const motion = matchMedia('(prefers-reduced-motion:reduce)')
  const update = () => send([Op.Page, document.hidden, motion.matches])
  document.addEventListener('visibilitychange', update)
  motion.addEventListener('change', update)
  update()
}

export function watch(margin: string, canvas: Element) {
  let observer = margins.get(margin)
  if (!observer) {
    // scrollMargin does for nested scrollers what rootMargin does for the page.
    const init = { rootMargin: margin, scrollMargin: margin }
    observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting, boundingClientRect: { width, height } } of entries) byCanvas.get(target)?.seen(margin, isIntersecting, !(width && height))
    }, init)
    margins.set(margin, observer)
  }
  observer.observe(canvas)
}

export const unwatch = (margin: string, canvas: Element) => margins.get(margin)?.unobserve(canvas)

/** Reports the size now and on every change, in device pixels. */
export function measure(canvas: Element) {
  if (!sizes) {
    sizes = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { inlineSize, blockSize } = entry.contentBoxSize[0]!
        const exact = entry.devicePixelContentBoxSize?.[0]
        const [width, height] = [inlineSize * devicePixelRatio, blockSize * devicePixelRatio]
        // The exact size only settles rounding. In the device emulation of DevTools it ignores the pixel ratio.
        const trust = exact && Math.abs(exact.inlineSize - width) < 2
        byCanvas.get(entry.target)?.resized(trust ? exact.inlineSize : Math.round(width), trust ? exact.blockSize : Math.round(height))
      }
    })
    watchRatio()
  }
  try {
    sizes.observe(canvas, { box: 'device-pixel-content-box' })
  } catch {
    // Safari knows CSS pixels only.
    sizes.observe(canvas)
  }
}

/** A window that moves to another display changes no sizes in CSS pixels, so the observer may stay silent. */
function watchRatio() {
  const again = () => {
    for (const canvas of byCanvas.keys()) {
      sizes!.unobserve(canvas)
      measure(canvas)
    }
    watchRatio()
  }
  matchMedia(`(resolution:${devicePixelRatio}dppx)`).addEventListener('change', again, { once: true })
}

export function join(client: Client): number {
  if (byCanvas.has(client.canvas)) throw new Error('This canvas already has a player; destroy() it first')
  listen()
  if (MAIN) used()
  byCanvas.set(client.canvas, client)
  clients.set(++lastId, client)
  return lastId
}

export function leave(id: number, canvas: Element) {
  clients.delete(id)
  byCanvas.delete(canvas)
  sizes?.unobserve(canvas)
  for (const observer of margins.values()) observer.unobserve(canvas)
}

export const workerFailure = () => failure

/** Counters of the shared worker, or `undefined` while no animation has needed it. */
export function stats(): Promise<Stats | undefined> {
  if (MAIN) used()
  return new Promise((resolve) => {
    if (!starting) return resolve(undefined)
    statsWaiters.push(resolve)
    send([Op.Stats])
  })
}
