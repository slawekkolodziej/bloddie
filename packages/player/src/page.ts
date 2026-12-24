/** Everything players share on the main thread: the worker, the observers and the page listeners. */
import { compile } from './download.ts'
import { Op, type FromWorker, type ToWorker } from './protocol.ts'
import type { Stats } from './types.ts'

/** The player side that this module talks to. */
export interface Client {
  canvas: HTMLCanvasElement
  seen(margin: string, near: boolean): void
  resized(width: number, height: number): void
  receive(type: string, detail: unknown): void
}

export interface Config {
  /** Where `worker.js` is served from. Needed only when a bundler or CDN moved it. */
  workerUrl?: string | URL
  /** Where `engine.wasm` is served from, with the other `.wasm` files next to it. */
  wasmUrl?: string | URL
}

let config: Config = {}
let worker: Worker | undefined
let failure: Error | undefined
let listening = false
let queue: ToWorker[] = []
let transfers: Transferable[] = []
let statsWaiters: ((stats: Stats) => void)[] = []
let sizes: ResizeObserver | undefined
let lastId = 0
const clients = new Map<number, Client>()
const byCanvas = new Map<Element, Client>()
const margins = new Map<string, IntersectionObserver>()

/** Sets the locations of the worker and the engine. Call it before the first animation loads. */
export function configure(options: Config) {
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
 * Gets the engine while the worker is still being downloaded, which saves a round trip. If that fails, the
 * worker tries for itself and knows what to say.
 */
function sendCore(lean: boolean) {
  const own = absolute(config.wasmUrl ?? (config.workerUrl && new URL('./engine.wasm', absolute(config.workerUrl))))
  let url = own ?? new URL('./engine.wasm', import.meta.url).href
  if (COMPILED && lean) url = (own ? new URL('./lean.wasm', own) : new URL('./lean.wasm', import.meta.url)).href
  compile(url)
    .catch(() => undefined)
    .then((core) => worker!.postMessage([[Op.Core, core]] satisfies ToWorker[]))
}

async function handOver(url: string, response: Promise<Response>) {
  delete bloddieEarly![url]
  const data = await response.then((it) => (it.ok ? it.arrayBuffer() : undefined)).catch(() => undefined)
  worker!.postMessage([[Op.Early, url, data]] satisfies ToWorker[], data ? [data] : [])
}

function fail(reason: string) {
  failure = new Error(`${reason} Check the Content-Security-Policy, or set its URL with configure().`)
  for (const client of [...clients.values()]) client.receive('error', failure)
}

/** Creates the worker now. Does nothing if it exists. */
export function start() {
  if (worker || failure) return
  try {
    worker = spawn()
  } catch (error) {
    return fail(`The worker could not start: ${error}.`)
  }
  worker.onerror = () => fail('The worker could not be loaded.')
  worker.onmessage = ({ data }: MessageEvent<FromWorker[]>) => {
    for (const [id, type, detail] of data) {
      if (type === 'stats') statsWaiters.splice(0).forEach((resolve) => resolve(detail))
      else clients.get(id)?.receive(type, detail)
    }
  }
  // Compiled animations take no parser. One that comes later and does gets it as a module.
  const lean = COMPILED && queue.every((message) => message[0] !== Op.Add || /\.blo([?#]|$)/.test(`${message[4]}`))
  sendCore(lean)
  const init: ToWorker & { 0: Op.Init } = [Op.Init, absolute(config.wasmUrl)]
  if (COMPILED) {
    // The core is not among them any more.
    const early = globalThis.bloddieEarly ?? {}
    init.push(lean, Object.keys(early))
    for (const url in early) handOver(url, early[url]!)
  }
  queue.unshift(init)
  flush()
}

/** Creates the worker when the page has nothing better to do. */
export function startWhenIdle() {
  if (worker) return
  // Safari has no requestIdleCallback.
  if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 1000 })
  else setTimeout(start, 100)
}

function flush() {
  if (!worker || !queue.length) return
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
      for (const entry of entries) byCanvas.get(entry.target)?.seen(margin, entry.isIntersecting)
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
  return new Promise((resolve) => {
    if (!worker) return resolve(undefined)
    statsWaiters.push(resolve)
    send([Op.Stats])
  })
}
