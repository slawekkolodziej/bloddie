/**
 * The images of animations. Loaded only once a file has some.
 *
 * The engine knows which image it needs when, and at what size. This gets the files, has the browser decode
 * them and hands over the pixels. What is kept is the files: pixels go when others need the room.
 */
import type { FromWorker } from '../protocol.ts'
import type { Animation } from './animation.ts'
import { dataUri } from './data-uri.ts'
import { Text, Tick, type Engine } from './engine.ts'

/** For an image of which not even the animation says how large it is. */
const MAX_PIXELS = 4e6

/**
 * How long to wait for the first try to decode an image. Each one after it gets twice the time of the one before, up to
 * half a day, and it never gives up: a phone that is short of memory or whose screen goes off fails to decode an image
 * that is fine, or never answers.
 */
const PATIENCE_MS = 2000

interface Host {
  file: Uint8Array
  base: string | undefined
  alive: () => boolean
  /** An image is there, or never will be. */
  arrived?: () => void
  /** By image. */
  warnings: string[]
  /** Its first frame has all it needs. */
  open?: boolean
  /** The files of its images, shared with other animations of the same file, like what is being decoded. */
  blobs: (Blob | Promise<Blob>)[]
  busy: Record<string, Promise<ImageData>>
}

/** By the number of the animation, and when to look at them again. */
type Hosts = Host[] & { timer?: ReturnType<typeof setTimeout> }

const nothing = { width: 0, height: 0, data: new Uint8ClampedArray() }
const engines = new WeakMap<Engine, Hosts>()
const files = new WeakMap<Uint8Array, Pick<Host, 'blobs' | 'busy'>>()

/** Gets the images of the first frame, and any others when it is time. Answers what went wrong until then. */
export async function show(animation: Animation, engine: Engine, id: number, count: number, file: Uint8Array, alive: () => boolean) {
  const hosts = engines.get(engine) ?? []
  engines.set(engine, hosts)
  const pump = (engine.pump = () => serve(engine, hosts))
  const shared = files.get(file) ?? { blobs: [], busy: {} }
  files.set(file, shared)
  const host: Host = (hosts[id] = { file, base: animation.url, alive, warnings: [], ...shared })
  /** Downloads can take longer than the second that images are asked for ahead. */
  const download = () => Promise.all(Array.from({ length: count }, async (_, index) => {
    try {
      if (!host.warnings[index]) await blobOf(engine, host, id, index)
    } catch (error) {
      // Others are tried again once the image is needed.
      if (alive() && isFinal(error as Error)) lose(engine, host, id, index, error)
      delete host.blobs[index]
    }
  }))
  animation.fit(engine)
  if (!animation.width) {
    // The page has not told the size of the canvas yet, or it has none and nothing is to be seen.
    await download()
    // Without a size no image would be missing, and it would begin without them.
    for (let n = 0; alive(); n++) {
      animation.fit(engine)
      if (animation.width || animation.options.empty || n > 200) break
      await sleep(10)
    }
  }
  while (alive()) {
    const next = new Promise<void>((done) => (host.arrived = done))
    pump()
    if (!(engine.tick(id, 0) & Tick.Waits)) break
    await next
  }
  host.open = true
  host.arrived = () => animation.refresh()
  if (alive()) download()
  return Object.values(host.warnings)
}

/** Starts to decode whatever the engine wants. */
function serve(engine: Engine, hosts: Hosts) {
  hosts.forEach((host, id) => host.alive() || delete hosts[id])
  clearTimeout(hosts.timer)
  while (hosts.some(Boolean)) {
    const answer = engine.ask((x, h, nums) => x.bl_image_want(h, performance.now(), nums, 6))
    const [id, index, ...size] = engine.numbers(6) as unknown as number[]
    if (answer === 2) hosts.timer = setTimeout(engine.pump!, id)
    if (answer !== 1) return
    // One that came when this code could not be loaded has nobody to get its images.
    if (hosts[id!]) load(engine, hosts[id!]!, id!, index!, size)
    else give(engine, id!, index!)
  }
}

/** Whatever happens, the engine gets an answer: the clock stands still until then. */
async function load(engine: Engine, host: Host, id: number, index: number, size: number[]) {
  const { blobs, busy, alive, file } = host
  const key = `${index} ${size}`
  const tries: Promise<ImageData>[] = []
  for (let n = 0; alive(); n++) {
    const late = sleep(PATIENCE_MS << (n & 15))
    let error: any
    try {
      const blob = blobOf(engine, host, id, index)
      // Playing goes on while it downloads.
      if (host.open && blob instanceof Promise) give(engine, id, index)
      const ready = await blob
      tries.push((busy[key] ??= decode(ready, size)))
      const image = await Promise.race([Promise.any(tries), late])
      if (!image) throw new TypeError('timed out')
      if (alive()) give(engine, id, index, image)
    } catch (reason) {
      error = (reason as AggregateError).errors?.[0] ?? reason
    }
    delete busy[key]
    if (!alive()) return
    if (error) {
      // Safari keeps the bytes of a blob in another process, so the next try has a new one. An archive's is the last.
      if (file[0] !== 80) delete blobs[index]
      // That try comes at once, unless a server has kept everybody waiting already. Then the animation goes on without
      // the image, which can still come later.
      if (!n && !isFinal(error) && error.name !== 'TimeoutError') continue
      lose(engine, host, id, index, error)
    }
    host.arrived?.()
    engine.pump!()
    if (!error || isFinal(error)) return
    await late
  }
}

/** Whether there is no point in trying again. Errors of the browser have other classes than those from here. */
const isFinal = (error: Error) => error.constructor === Error

function give(engine: Engine, id: number, index: number, { width, height, data } = nothing) {
  // Running out of memory in the middle of a call would be the end of the engine, so that is tried first.
  engine.free(engine.alloc(data.length * 3), data.length * 3)
  engine.lend(data, (ptr) => engine.ask((x, h) => x.bl_image(h, id, index, width, height, ptr, data.length)))
}

function lose(engine: Engine, { open, warnings }: Host, id: number, index: number, error: unknown) {
  give(engine, id, index)
  if (warnings[index]) return
  const text = (warnings[index] = `Image ${index} was skipped: ${(error as Error).message}`)
  if (open) console.warn('bloddie: ' + text)
}

/** The file of an image. One that is embedded in the JSON is read from there: the engine only says where. */
function blobOf(engine: Engine, { blobs, file, base }: Host, id: number, index: number) {
  if (blobs[index]) return blobs[index]
  let { text } = engine.text(id, Text.Image, index)
  const [, , at, length] = new Uint32Array(engine.numbers(4).buffer)
  if (length) {
    text = new TextDecoder().decode(file.subarray(at, at! + length))
    if (text.includes('\\')) text = JSON.parse(`"${text}"`)
  }
  const keep = (blob: Blob) => (blobs[index] = blob)
  let url
  try {
    if (text.startsWith('data:')) return keep(dataUri(text))
    url = new URL(text, base).href
  } catch (error) {
    // No try after this one would do better.
    throw new Error((error as Error).message)
  }
  return (blobs[index] = download(url).then(keep))
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.blob()
}

/** Only a page can draw an SVG. */
function drawn(...what: [Blob, ...number[]]) {
  const { port1, port2 } = new MessageChannel()
  postMessage([[0, 'helper', ['svg', port2]]] satisfies FromWorker[], [port2])
  port1.postMessage(what)
  return new Promise<ImageData>((done, fail) => {
    port1.onmessage = ({ data }) => (data instanceof Error ? fail(data) : done(data))
  })
}

/** Decodes a file for `w` by `h` pixels. What does not have the shape of the animation is cropped to it, as lottie-web does. */
async function decode(blob: Blob, [w, h, width, height]: number[]) {
  if (/svg/.test(blob.type)) return drawn(blob, w!, h!)
  let bitmap = await createImageBitmap(blob)
  let { width: cw, height: ch } = bitmap
  if (width && height) {
    const scale = Math.min(cw / width, ch / height)
    cw = Math.max(1, Math.round(width * scale))
    ch = Math.max(1, Math.round(height * scale))
  }
  let x = (bitmap.width - cw) >> 1
  let y = (bitmap.height - ch) >> 1
  const most = Math.sqrt(MAX_PIXELS / (cw * ch))
  w = Math.min(cw, w || Math.ceil(cw * most))
  h = Math.min(ch, h || Math.ceil(ch * most))
  while (cw > w || ch > h) {
    // Exact halves are averages of four pixels in every browser. More at once, or at 'high' quality, is not.
    const resizeWidth = Math.max(w, cw >> 1)
    const resizeHeight = Math.max(h, ch >> 1)
    const next = await createImageBitmap(bitmap, x, y, Math.min(cw, resizeWidth * 2), Math.min(ch, resizeHeight * 2), { resizeWidth, resizeHeight })
    bitmap.close()
    bitmap = next
    cw = resizeWidth
    ch = resizeHeight
    x = y = 0
  }
  const context = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!
  context.drawImage(bitmap, -x, -y)
  bitmap.close()
  const pixels = context.getImageData(0, 0, w, h)
  // Safari has a limit for all canvases together, and counts this one until it is collected.
  context.canvas.width = 0
  return pixels
}
