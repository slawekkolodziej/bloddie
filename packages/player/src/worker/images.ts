/**
 * The images of animations. Loaded only once a file has some.
 *
 * An image is decoded shortly before it is to be seen, at the size it is seen at, which the engine tells for
 * any frame. What is kept for later is its file; pixels go when others need the room.
 */
import type { Animation } from './animation.ts'
import { dataUri } from './data-uri.ts'
import { Text, type Engine } from './engine.ts'

/** Decoded pixels for the whole page, up to 64 MB. Only images of the frames on display may go beyond it. */
const MAX_PIXELS = 12e6
/** The browser decodes to the full size first, so few at a time, and fewer if they are large. */
const MAX_DECODING = 4
const MAX_DECODING_PIXELS = 32e6
/** How far ahead images are decoded, in animation time. */
const AHEAD_S = 1
/** For finding out which images those are, per frame. */
const LOOK_MS = 1
/** A canvas that changes its size does so many times over. */
const SETTLE_MS = 150
/** Smaller versions wait longer: they save memory, but nobody sees the difference. */
const SHRINK_MS = 5000
/** For an image that grows with the animation, so that it is not decoded again for every frame. */
const GROWTH = 1.4
const TIMEOUT_MS = 10_000
/** Files can claim to have any number of frames. */
const MAX_LOOP = 10_000
/** For the pixels of a file nobody has opened yet, where even the animation does not say. */
const GUESS = 8e6
const NAME_ROOM = 4096

/** An image file. Animations of the same file share it. */
interface Source {
  key: string
  users: number
  file: Promise<Blob> | undefined
  /** The file has arrived, or came with the animation. */
  here: boolean
  /** Decoding for some animation. */
  busy: boolean
  pictures: Set<Picture>
  /** Pixels of the file, once known. */
  pixels: number
}

/** Pixels in an engine. */
interface Picture {
  engine: Engine
  source: Source
  width: number
  height: number
  /** What the file has, so more is not to be had. */
  fullWidth: number
  fullHeight: number
  users: Set<Image>
}

/** An image of an animation. */
interface Image {
  album: Album
  index: number
  source: Source
  /** The size in the file, which is what the engine stretches it to. */
  shape: [width: number, height: number]
  /** The largest it is seen at, in device pixels; 0 if it was not seen yet. */
  width: number
  height: number
  picture: Picture | undefined
  /** The canvas changed since it was decoded. */
  resized: boolean
  failed: boolean
}

/** The part of an animation that plays: frames from `lo` to before `hi`, `perSecond` of them, backwards if negative. */
interface Range {
  lo: number
  hi: number
  perSecond: number
}

const sources = new Map<string, Source>()
const albums = new Set<Album>()
let pixels = 0
/** How much smaller images have to be than they are seen, for those on display to have room. */
let squeeze = 1
let decoding = 0
let decodingPixels = 0

/** Gets the images of the first frame of an animation that is being opened. */
export async function illustrate(
  animation: Animation, engine: Engine, id: number, count: number, file: object, base: string | undefined, modules: Promise<unknown>,
) {
  // They can change where images are.
  await modules
  const album = (animation.album = new Album(engine, id, count, file, base, animation))
  animation.fit(engine)
  if (!animation.width) {
    // The page has not told the size of the canvas yet, or it has none and nothing is to be seen.
    await album.download()
    animation.fit(engine)
  }
  // Any other frame waits for its images when it is drawn.
  if (animation.width) await album.prepare(animation.frame || animation.range()[0])
  animation.info!.warnings.push(...album.warnings)
}

export class Album {
  readonly engine: Engine
  readonly id: number
  /** What went wrong, for whoever looks first. */
  readonly warnings: string[] = []
  /** Images of the frames to come, soonest first, with how many frames there are until then. */
  upcoming = new Map<Image, number>()
  /** Pixels in the fullest frame. */
  crowd = 0
  resizedAt = -Infinity
  range: Range = { lo: 0, hi: 1, perSecond: 1 }
  /** Had all it takes for a frame, so from then on others count as well. */
  painted = false
  /** Every frame was looked at and has its images, so there is nothing to do until something changes. */
  settled = false

  #images: Image[] = []
  /** Images by frame, for the frames that were looked at. */
  #frames = new Map<number, Image[]>()
  #at = 0
  /** All that decides where images are and how large. */
  #view = ''
  #room: number
  #size: number
  #timers: ReturnType<typeof setTimeout>[] = []
  #waiting: (() => void) | undefined
  #animation: Animation

  /** `file` is what the animation was loaded from. */
  constructor(engine: Engine, id: number, count: number, file: object, base: string | undefined, animation: Animation) {
    this.engine = engine
    this.id = id
    this.#animation = animation
    this.#size = Math.max(NAME_ROOM, count * 8)
    this.#room = engine.alloc(this.#size)
    for (let index = 0; index < count; index++) {
      const length = engine.ask((x, h, nums) => x.bl_string(h, id, Text.Image, index, this.#room, NAME_ROOM, nums, 2))
      const [width, height] = engine.numbers(2)
      // Longer than any address, or not one: the image itself, which is not worth a copy yet.
      const name = length > NAME_ROOM ? 'data:' : new TextDecoder().decode(engine.bytes.subarray(this.#room, this.#room + length))
      const source = open(name.startsWith('data:') ? `${idOf(file)} ${index}` : addressOf(name, base))
      this.#images.push({ album: this, index, source, shape: [width!, height!], width: 0, height: 0, picture: undefined, resized: false, failed: false })
    }
    albums.add(this)
  }

  /** Gets the files that did not come with the animation, which takes longer than the time images are decoded ahead. */
  async download() {
    const missing = this.#images.filter(({ source }) => !source.here)
    await Promise.all(missing.map((image) => fileOf(image).catch((error) => fail(image, error))))
  }

  /** Waits for the images of a frame. */
  async prepare(frame: number) {
    while (albums.has(this) && !this.#ready(frame)) await new Promise<void>((done) => (this.#waiting = done))
  }

  /** Whether `frames`, or without any the current one, have to wait for images. `refresh` follows. Meanwhile the clock stands still. */
  holds(frames: number[]): boolean {
    const animation = this.#animation
    // Seeking does not tell where it ended up. No time passes in this tick.
    if (!frames.length) animation.tick(animation.last, false)
    if ((frames.length ? frames : [animation.frame]).every((frame) => this.#ready(frame))) return false
    animation.last = 0
    return true
  }

  /** Whether the images of a frame are there. One still downloading does not count once there is something on the canvas. */
  #ready(frame: number): boolean {
    const { width, height, options: { fit, align, speed = 1, direction = 1 }, info, painted } = this.#animation
    const [lo, hi] = this.#animation.range()
    const { frameRate } = info!
    const perSecond = frameRate * speed * direction || frameRate
    this.range = { lo, hi, perSecond }
    this.#at = Math.floor(frame)
    const view = [width, height, fit, align, this.engine.modules, lo, hi].join()
    if (view !== this.#view) this.resize()
    this.#view = view
    if (this.settled) return true
    const shown = this.#frames.get(this.#at) ?? this.#look(this.#at, frame)
    const until = performance.now() + LOOK_MS
    const ahead = Math.min(Math.ceil(Math.abs(perSecond) * AHEAD_S), Math.ceil(hi - lo) - 1)
    this.upcoming = new Map(shown.map((image) => [image, 0]))
    for (let i = 1; i <= ahead; i++) {
      const next = this.#after(i)
      let images = this.#frames.get(next)
      if (!images) {
        if (performance.now() > until) break
        images = this.#look(next, next)
      }
      for (const image of images) if (!this.upcoming.has(image)) this.upcoming.set(image, i)
    }
    const there = shown.every((image) => image.picture || image.failed || (painted && !image.source.here))
    if (there && !this.painted) {
      this.painted = true
      this.download()
    }
    work(this)
    this.settled = this.known && this.#images.every((image) => !lacks(image))
    // Another animation may have had them.
    return there || shown.every((image) => image.picture || image.failed)
  }

  /** The canvas or the animation changed: what is known about sizes no longer holds. */
  resize() {
    this.#frames.clear()
    this.settled = false
    this.crowd = 0
    this.resizedAt = performance.now()
    for (const image of this.#images) {
      image.width = image.height = 0
      image.resized = true
    }
    this.#timers.forEach(clearTimeout)
    if (!this.#images.some(({ picture }) => picture)) return
    this.#timers = [SETTLE_MS, SHRINK_MS].map((ms) => setTimeout(() => this.changed(), ms + 10))
  }

  /** Something arrived, or is worth another look. */
  changed() {
    if (!albums.has(this)) return
    this.settled = false
    this.#waiting?.()
    this.#animation.refresh()
  }

  /** Whether all sizes are final. */
  get known() {
    return this.#frames.size >= Math.ceil(this.range.hi - this.range.lo)
  }

  get seen() {
    const { visible, options } = this.#animation
    return visible || options.offscreen === 'render'
  }

  /** The picture that will not be needed for the longest time, and for how many seconds. */
  farthest(): [Image, number] | undefined {
    let left = this.#images.filter((image) => image.picture && !(this.seen && this.upcoming.has(image)))
    const length = Math.min(MAX_LOOP, Math.ceil(this.range.hi - this.range.lo))
    if (!left.length) return
    if (!this.seen) return [left[0]!, Infinity]
    for (let i = 1; i < length; i++) {
      const images = this.#frames.get(this.#after(i))
      const later = images ? left.filter((image) => !images.includes(image)) : left
      if (!later.length) return [left[0]!, i / Math.abs(this.range.perSecond)]
      left = later
    }
    return [left[0]!, Infinity]
  }

  /** Without an `engine` it is gone altogether. If the animation trapped, what it was drawing with is `lost` to others as well. */
  close(engine: Engine | undefined, lost = false) {
    engine?.free(this.#room, this.#size)
    albums.delete(this)
    this.#timers.forEach(clearTimeout)
    for (const image of this.#images) {
      const { picture, source } = image
      if (engine && lost) {
        for (const other of [...(picture?.users ?? [])]) {
          if (other === image) continue
          drop(other)
          other.album.changed()
        }
      }
      forget(image)
      if (!--source.users) sources.delete(source.key)
    }
    this.#waiting?.()
  }

  /** The frame `i` after the current one, going around at the end. */
  #after(i: number) {
    const { lo, hi, perSecond } = this.range
    const first = Math.floor(lo)
    const length = Math.max(1, Math.ceil(hi - lo))
    const at = (this.#at - first + (perSecond < 0 ? -i : i)) % length
    return first + (at < 0 ? at + length : at)
  }

  /** Asks the engine for the images of a frame and keeps the answer under `key`. */
  #look(key: number, frame: number): Image[] {
    const { engine, id } = this
    const count = this.#images.length * 2
    engine.ask((x, h) => x.bl_images(h, id, frame, this.#room, count))
    const sizes = new Float32Array(engine.bytes.buffer, this.#room, count)
    let sum = 0
    const shown = this.#images.filter((image, i) => {
      // Less than nothing: of unknown size, so all of it is needed.
      const [width, height] = [sizes[i * 2]!, sizes[i * 2 + 1]!].map((size) => (size < 0 ? 1e5 : Math.ceil(size - 0.01)))
      if (!width || !height) return false
      image.width = Math.max(image.width, width)
      image.height = Math.max(image.height, height)
      sum += Math.min(width * height, image.source.pixels || GUESS)
      return true
    })
    this.crowd = Math.max(this.crowd, sum)
    this.#frames.set(key, shown)
    return shown
  }
}

/** What an image comes from. Embedded ones have no address, but the file they are in is the same object for all its animations. */
const files = new WeakMap<object, number>()
let fileCount = 0
function idOf(file: object) {
  if (!files.has(file)) files.set(file, ++fileCount)
  return files.get(file)!
}

/** One that makes no sense fails when it is needed. */
function addressOf(name: string, base: string | undefined) {
  try {
    return new URL(name, base).href
  } catch {
    return name
  }
}

const embedded = ({ key }: Source) => /^\d+ /.test(key)

function open(key: string): Source {
  let source = sources.get(key)
  if (!source) {
    source = { key, users: 0, file: undefined, here: false, busy: false, pictures: new Set(), pixels: 0 }
    source.here = embedded(source)
    sources.set(key, source)
  }
  source.users++
  return source
}

/** The file of an image, which is downloaded or taken out of the animation once. */
function fileOf({ source, album: { engine, id }, index }: Image): Promise<Blob> {
  if (source.file) return source.file
  const file = (source.file = (async () => {
    let blob: Blob
    if (embedded(source)) blob = dataUri(engine.text(id, Text.Image, index).text)
    else {
      const response = await fetch(new URL(source.key), { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!response.ok) throw new Error(`${source.key} answered ${response.status}`)
      blob = await response.blob()
    }
    source.here = true
    return blob
  })())
  // The next animation tries again.
  file.catch(() => (source.file = undefined))
  return file
}

/** The pixels an image should have. */
const needed = ({ width, height }: Image): [number, number] => [Math.ceil(width * squeeze), Math.ceil(height * squeeze)]

/** Whether `picture` is large enough, or all there is. */
const covers = ({ width, height, fullWidth, fullHeight }: Picture, w: number, h: number) =>
  width >= Math.min(w, fullWidth) * 0.98 && height >= Math.min(h, fullHeight) * 0.98

/** Whether an image has fewer pixels than it is seen with, or for a while already far more. */
function lacks(image: Image): boolean {
  const { width, picture, failed, resized, album } = image
  if (failed || !width) return false
  if (!picture) return true
  const [w, h] = needed(image)
  if (!covers(picture, w, h)) return true
  return resized && album.known && performance.now() - album.resizedAt > SHRINK_MS && picture.width * picture.height > 2 * w * h
}

/** Starts what is most urgent, as far as there is room. `caller` is drawn next in any case. */
function work(caller: Album) {
  const now = performance.now()
  let crowd = 0
  for (const album of albums) if (album.seen) crowd += album.crowd
  squeeze = Math.min(1, Math.sqrt(MAX_PIXELS / crowd))
  const queue: [Image, number][] = []
  for (const album of albums) {
    // Out of sight it can wait, once it has something to scroll in with.
    const late = album.seen || !album.painted ? 0 : 100
    for (const [image, frames] of album.upcoming) {
      const { picture, width } = image
      if (image.source.busy || !lacks(image) || (frames && !album.painted)) continue
      // Not in the middle of resizing, unless it shows.
      if (picture && now - album.resizedAt < SETTLE_MS && width < picture.width * GROWTH) continue
      queue.push([image, late + frames / Math.abs(album.range.perSecond)])
    }
  }
  queue.sort((a, b) => a[1] - b[1])
  for (const [image, seconds] of queue) {
    const { source, album, picture, resized } = image
    const growth = picture && !resized ? GROWTH : 1
    const [w, h] = needed(image).map((size) => Math.ceil(size * growth)) as [number, number]
    if (share(image, w, h)) {
      if (album !== caller) album.changed()
      continue
    }
    if (source.busy || decoding >= MAX_DECODING || (decoding && decodingPixels + sizeOf(image) > MAX_DECODING_PIXELS)) continue
    const more = Math.min(w * h, sizeOf(image))
    if (makeRoom(more, seconds)) load(image, w, h, more)
  }
}

/** Uses pixels that another animation has, if they fit. */
function share(image: Image, w: number, h: number): boolean {
  const { source, album: { engine, id }, index } = image
  for (const picture of source.pictures) {
    if (picture.engine !== engine || !covers(picture, w, h) || picture.width * picture.height > Math.max(2 * w * h, 1024)) continue
    const [other] = picture.users
    if (engine.ask((x, e) => x.bl_image_share(e, id, index, other!.album.id, other!.index)) < 0) continue
    use(image, picture)
    return true
  }
  return false
}

const sizeOf = ({ source, shape: [w, h] }: Image) => source.pixels || w * h || GUESS

/** Drops pictures that are needed later than in `seconds` until there is room for `more` pixels. */
function makeRoom(more: number, seconds: number): boolean {
  while (pixels + more > MAX_PIXELS) {
    let last: [Image, number] | undefined
    for (const album of albums) {
      const one = album.farthest()
      if (one && (!last || one[1] > last[1])) last = one
    }
    if (!last || last[1] <= seconds) return !seconds
    drop(last[0])
  }
  return true
}

async function load(image: Image, w: number, h: number, room: number) {
  const { source, album } = image
  const size = sizeOf(image)
  source.busy = true
  decoding++
  decodingPixels += size
  pixels += room
  try {
    const { data, fullWidth, fullHeight } = await decode(await fileOf(image), image.shape, w, h)
    source.pixels = fullWidth * fullHeight
    if (albums.has(album)) give(image, data, fullWidth, fullHeight)
  } catch (error) {
    fail(image, error as Error)
  }
  source.busy = false
  decoding--
  decodingPixels -= size
  pixels -= room
  // Others may have waited for this one, or for its place.
  for (const other of albums) if (!other.settled) other.changed()
}

function fail(image: Image, { message }: Error) {
  const { album, index, failed } = image
  if (failed || !albums.has(album)) return
  image.failed = true
  const text = `Image ${index} was skipped: ${message}`
  album.warnings.push(text)
  if (album.painted) console.warn(`bloddie: ${text}`)
}

function give(image: Image, { width, height, data }: ImageData, fullWidth: number, fullHeight: number) {
  const { album: { engine, id }, index, source, shape } = image
  // Running out of memory in the middle of a call would be the end of the engine, so that is tried first.
  engine.free(engine.alloc(data.length * 3), data.length * 3)
  const code = engine.lend(data, (ptr) => engine.ask((x, h) => x.bl_image(h, id, index, width, height, ptr, data.length)))
  if (code < 0) throw new Error(`engine error ${code}`)
  const picture: Picture = { engine, source, width, height, fullWidth, fullHeight, users: new Set() }
  source.pictures.add(picture)
  pixels += width * height
  use(image, picture)
  // Only now it is known where it is seen.
  if (!(shape[0] > 0 && shape[1] > 0)) image.album.resize()
}

/** Notes that `image` has `picture` now. */
function use(image: Image, picture: Picture) {
  forget(image)
  image.picture = picture
  image.resized = false
  picture.users.add(image)
}

function forget(image: Image) {
  const { picture } = image
  image.picture = undefined
  if (!picture) return
  picture.users.delete(image)
  if (picture.users.size) return
  picture.source.pictures.delete(picture)
  pixels -= picture.width * picture.height
}

function drop(image: Image) {
  const { engine, id } = image.album
  engine.ask((x, h) => x.bl_image(h, id, image.index, 0, 0, 0, 0))
  forget(image)
  image.album.settled = false
}

let averages: Promise<boolean> | undefined

/** Whether this browser takes all pixels into account when it makes an image much smaller. WebKit on Linux skips most. */
async function probe() {
  const canvas = new OffscreenCanvas(16, 16)
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 16, 16)
  // Seen only by those that look at nothing but the middle.
  c.clearRect(6, 6, 4, 4)
  return read(await createImageBitmap(canvas, { resizeWidth: 1, resizeHeight: 1, resizeQuality: 'high' }), 1, 1).data[3]! > 128
}

let context: OffscreenCanvasRenderingContext2D | undefined

function read(bitmap: ImageBitmap, width: number, height: number, x = 0, y = 0): ImageData {
  context ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
  context.canvas.width = width
  context.canvas.height = height
  context.drawImage(bitmap, -x, -y)
  bitmap.close()
  return context.getImageData(0, 0, width, height)
}

/** Decodes a file for `w` by `h` pixels. What does not have the `shape` of the animation is cropped to it, as lottie-web does. */
async function decode(file: Blob, [width, height]: [number, number], w: number, h: number) {
  let bitmap = await createImageBitmap(file)
  let { width: cw, height: ch } = bitmap
  const scale = Math.min(cw / width, ch / height)
  if (scale > 0 && scale < Infinity) [cw, ch] = [width, height].map((size) => Math.max(1, Math.round(size * scale))) as [number, number]
  let [x, y] = [(bitmap.width - cw) >> 1, (bitmap.height - ch) >> 1]
  const [fullWidth, fullHeight] = [cw, ch]
  w = Math.min(w, cw)
  h = Math.min(h, ch)
  averages ??= probe().catch(() => false)
  const all = await averages
  while (cw > w || ch > h) {
    // Halving with plain interpolation reads every pixel.
    const resizeWidth = all ? w : Math.max(w, Math.ceil(cw / 2))
    const resizeHeight = all ? h : Math.max(h, Math.ceil(ch / 2))
    const next = await createImageBitmap(bitmap, x, y, cw, ch, { resizeWidth, resizeHeight, resizeQuality: all ? 'high' : 'low' })
    bitmap.close()
    bitmap = next
    x = y = 0
    cw = resizeWidth
    ch = resizeHeight
  }
  return { data: read(bitmap, cw, ch, x, y), fullWidth, fullHeight }
}
