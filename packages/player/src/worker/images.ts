/**
 * The images of animations. Loaded only once a file has some.
 *
 * The engine knows which image it needs when, and at what size. This gets the files, has the browser decode
 * them and hands over the pixels. What is kept is the files: pixels go when others need the room.
 */
import type { Animation } from './animation.ts'
import { dataUri } from './data-uri.ts'
import { Text, Tick, type Engine } from './engine.ts'

/** For an image of which not even the animation says how large it is. */
const MAX_PIXELS = 4e6

interface Host {
  file: Uint8Array
  base: string | undefined
  alive: () => boolean
  /** An image is there, or never will be. */
  arrived: () => void
  /** By image. */
  warnings: string[]
  /** Its first frame has all it needs. */
  open?: boolean
  /** The files of its images, shared with other animations of the same file, like what is being decoded. */
  blobs: (Blob | Promise<Blob>)[]
  busy: Record<string, Promise<ImageData>>
}

const files = new WeakMap<Uint8Array, Pick<Host, 'blobs' | 'busy'>>()
const engines = new WeakMap<Engine, Host[]>()
let timer = 0

/** Gets the images of the first frame, and any others when it is time. Answers what went wrong until then. */
export async function show(animation: Animation, engine: Engine, id: number, count: number, file: Uint8Array, alive: () => boolean) {
  const hosts = engines.get(engine) ?? []
  engines.set(engine, hosts)
  const pump = (engine.pump = () => serve(engine, hosts))
  const shared = files.get(file) ?? { blobs: [], busy: {} }
  files.set(file, shared)
  const host: Host = (hosts[id] = { file, base: animation.url, alive, arrived: () => {}, warnings: [], ...shared })
  /** Downloads can take longer than the second that images are asked for ahead. */
  const download = () => Promise.all(Array.from({ length: count }, async (_, index) => {
    try {
      if (!host.warnings[index]) await blobOf(engine, host, id, index)
    } catch (error) {
      if (alive()) lose(engine, host, id, index, error)
    }
  }))
  animation.fit(engine)
  if (!animation.width) {
    // The page has not told the size of the canvas yet, or it has none and nothing is to be seen.
    await download()
    if (alive()) animation.fit(engine)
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
function serve(engine: Engine, hosts: Host[]) {
  hosts.forEach((host, id) => host.alive() || delete hosts[id])
  clearTimeout(timer)
  while (hosts.some(Boolean)) {
    const answer = engine.ask((x, h, nums) => x.bl_image_want(h, performance.now(), nums, 6))
    const [id, index, ...size] = engine.numbers(6) as unknown as number[]
    if (answer === 2) timer = setTimeout(serve, id, engine, hosts) as unknown as number
    if (answer !== 1) return
    // One that came when this code could not be loaded has nobody to get its images.
    if (hosts[id!]) load(engine, hosts[id!]!, id!, index!, size)
    else give(engine, id!, index!)
  }
}

async function load(engine: Engine, host: Host, id: number, index: number, size: number[]) {
  const { blobs, busy, alive } = host
  try {
    const blob = blobOf(engine, host, id, index)
    // Playing goes on while it downloads.
    if (host.open && blob instanceof Promise) give(engine, id, index)
    const { width, height, data } = await (busy[`${index} ${size}`] ??= decode(blob, size).finally(() => delete busy[`${index} ${size}`]))
    if (alive()) give(engine, id, index, width, height, data)
  } catch (error) {
    delete blobs[index]
    if (alive()) lose(engine, host, id, index, error)
  }
  host.arrived()
  engine.pump!()
}

function give(engine: Engine, id: number, index: number, width = 0, height = 0, data = new Uint8ClampedArray()) {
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
    const bytes = file.subarray(at, at! + length)
    // Compiled animations have the image itself there. The browser sees what kind it is.
    if (file[0] === 0xb1) return (blobs[index] = new Blob([bytes as Uint8Array<ArrayBuffer>]))
    text = new TextDecoder().decode(bytes)
    if (text.includes('\\')) text = JSON.parse(`"${text}"`)
  }
  return (blobs[index] = text.startsWith('data:') ? dataUri(text) : download(new URL(text, base).href).then((blob) => (blobs[index] = blob)))
}

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.blob()
}

/** Decodes a file for `w` by `h` pixels. What does not have the shape of the animation is cropped to it, as lottie-web does. */
async function decode(blob: Blob | Promise<Blob>, [w, h, width, height]: number[]) {
  let bitmap = await createImageBitmap(await blob)
  let { width: cw, height: ch } = bitmap
  const scale = Math.min(cw / width!, ch / height!)
  if (scale < 1 / 0) {
    cw = Math.max(1, Math.round(width! * scale))
    ch = Math.max(1, Math.round(height! * scale))
  }
  let x = (bitmap.width - cw) >> 1
  let y = (bitmap.height - ch) >> 1
  const fit = Math.min(1, Math.sqrt(MAX_PIXELS / (cw * ch)))
  w = Math.min(cw, w || Math.ceil(cw * fit))
  h = Math.min(ch, h || Math.ceil(ch * fit))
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
  return context.getImageData(0, 0, w, h)
}
