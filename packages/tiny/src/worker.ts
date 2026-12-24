/** Draws all animations of a page. See index.ts for what it is told. */
import { read, ready, type Scene } from './draw.ts'

interface Player {
  id: number
  to: OffscreenCanvasRenderingContext2D
  scene?: Scene
  /** Milliseconds from the first frame on. */
  time: number
  playing: boolean
  visible: boolean
  loop: boolean
  calm: boolean
  stale: boolean
}

export type Message = { id: number } & Partial<{
  canvas: OffscreenCanvas
  src: string
  width: number
  height: number
  playing: boolean
  visible: boolean
  loop: boolean
  calm: boolean
  seek: number
  gone: boolean
}>

/** WebKit on Linux crashes, or shows nothing, with a worker's canvas on the GPU. The engine's worker does the same. */
const webkit = /AppleWebKit(?!.*Chrome)/.test(navigator.userAgent)
const players = new Map<number, Player>()
let before = 0
let waiting = false

function paint(p: Player) {
  const s = p.scene
  const { width, height } = p.to.canvas
  if (!s || !width || !height) return
  const long = ((s.last - s.first) / s.fps) * 1e3
  if (p.time >= long) {
    if (p.loop) p.time %= long
    else {
      p.time = long
      p.playing = false
    }
  }
  // Somebody who wants less motion gets a picture from the middle, or the end of what plays once.
  const at = p.calm ? (p.loop ? 0.5 : 1) : p.time / long
  const k = Math.min(width / s.width, height / s.height)
  s.draw(p.to, Math.min(s.last - 0.002, s.first + at * (s.last - s.first)), [k, 0, 0, k, (width - s.width * k) / 2, (height - s.height * k) / 2])
  p.stale = false
}

function frame(now: number) {
  waiting = false
  for (const p of players.values()) {
    const moving = p.playing && !p.calm
    if (moving && p.visible && p.scene) p.time += now - before
    if (p.visible && (moving || p.stale)) paint(p)
  }
  before = now
  wake()
}

function wake() {
  if (waiting) return
  for (const p of players.values()) {
    if (p.visible && p.scene && (p.stale || (p.playing && !p.calm))) {
      waiting = true
      requestAnimationFrame(frame)
      return
    }
  }
}

async function load(p: Player, src: string) {
  const { body } = await fetch(src)
  const data = await new Response(body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
  await ready
  const scene = read(new Uint8Array(data))
  await scene.images
  p.scene = scene
  p.stale = true
  paint(p)
  postMessage(p.id)
  wake()
}

onmessage = ({ data: { id, canvas, src, width, height, seek, gone, ...rest } }: MessageEvent<Message>) => {
  if (canvas) players.set(id, { id, to: canvas.getContext('2d', { willReadFrequently: webkit })!, time: 0, playing: true, visible: false, loop: true, calm: false, stale: true })
  const p = players.get(id)
  // What the observers had still to say about it.
  if (!p) return
  if (gone) {
    players.delete(id)
    return
  }
  Object.assign(p, rest)
  if (src) load(p, src)
  if (seek != null) p.time = seek * 1e3
  p.stale = true
  if (!waiting) before = performance.now()
  if (width) {
    p.to.canvas.width = width
    p.to.canvas.height = height!
    // In the same task, or it would be empty for a moment.
    paint(p)
  }
  wake()
}
