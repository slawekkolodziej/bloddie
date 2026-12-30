/**
 * The sounds of animations, for the page to play: which files there are, when each one sounds, and where the picture is.
 * Loaded only once a page wants to hear one.
 */
import { get } from '../download.ts'
import type { Anchor, FromScore, Note } from '../protocol.ts'
import type { Animation } from './animation.ts'
import { dataUri } from './data-uri.ts'
import { check, type Engine } from './engine.ts'
import { SOUND, ZIP } from './modules.ts'

/** The largest score there can be, with 64 files and 4096 notes: see docs/abi.md. */
const SCORE_BYTES = 4 * (3 + 64 * 4 + 4096 * 8)
/** Decoded, that is a few hundred. */
const MAX_BYTES = 16e6
/** The picture may be so far from where the page thinks it is, in milliseconds, until it is told. */
const SLACK_MS = 60

interface Followed {
  active?: boolean
  ready?: boolean
  animation: Animation
  port: MessagePort
  read: boolean
  /** What the page goes by, if there should be sound. */
  anchor: Anchor | undefined
  /** Where it was when it last had a turn, and when that was. */
  frame: number
  drawn: number
}

const all = new Set<Followed>()

/** Tells the page at the other end of `port` about an animation, until it answers. What this answers has to be called after every change. */
export function follow(animation: Animation, port: MessagePort) {
  const it: Followed = { animation, port, read: false, anchor: undefined, frame: 0, drawn: -1 }
  all.add(it)
  port.onmessage = () => all.delete(it)
  return (hidden: boolean, time: number) => all.forEach((it) => look(it, hidden, time))
}

const say = (port: MessagePort, what: FromScore, transfer: Transferable[] = []) => port.postMessage(what, transfer)

function look(it: Followed, hidden: boolean, time: number) {
  const { port } = it
  const stop = () => {
    if (it.anchor) say(port, { anchor: (it.anchor = undefined) })
  }
  const { heir } = it.animation
  if (heir) {
    stop()
    Object.assign(it, { animation: heir, read: false })
  }
  const { animation, anchor } = it
  const { engine, info, frame, loops, drawn, playing, visible, failed, blends, options } = animation
  if (engine && !it.read) {
    it.read = true
    read(it, engine).catch(skipped)
  }
  const moved = frame - it.frame
  const turn = drawn !== it.drawn
  Object.assign(it, { frame, drawn })
  const intro = ENGINE && (animation as Animation & { intro?: number }).intro
  const film = typeof animation.handle === 'object' ? (animation.handle as unknown as { triggers?: number[]; calm?: boolean; names?: unknown }) : undefined
  if (ENGINE && film && (film.names || film.triggers || intro || it.active) && (animation.machine || intro || it.active)) {
    // A machine at rest can still have a voice playing from the last transition.
    const active = !failed && !hidden && visible && !film.calm
    if (!active && it.active) say(port, { trigger: null })
    if (film.triggers && (!active || it.ready)) {
      let held = 0
      if (active) for (const trigger of film.triggers) {
        if (intro && trigger >= 0) film.triggers[held++] = trigger
        else if (intro || trigger >= 0) say(port, { trigger })
      }
      film.triggers.length = held
    }
    it.active = active
    if (animation.machine || intro) return
    it.active = false
  }
  if (!engine || failed || hidden || !visible || !playing || blends) return stop()
  if (!turn) return
  const { speed = 1, direction = 1, loop, bounce, segment, frameRate } = options
  const way = bounce ? moved || (anchor?.speed ?? 0) : speed * direction
  const pace = (Math.sign(way) * Math.abs(speed) * info!.frameRate) / 1000
  const wait = 1000 / ((frameRate === 'file' ? info!.frameRate : Number(frameRate)) || Infinity)
  time += performance.timeOrigin
  const { firstFrame, lastFrame, markers } = info!
  const marker = typeof segment === 'string' && markers.find(({ name }) => name === segment)
  const [start, end] = marker ? [marker.start, marker.start + marker.duration] : ((segment || [0, 0]) as [number, number])
  const [from, to] = start < end ? [Math.max(start, firstFrame), Math.min(end, lastFrame)] : [firstFrame, lastFrame]
  const left = bounce ? 0 : Math.max(0, (loop === true ? Infinity : loop || 1) - 1 - loops)
  let smooth = false
  let place = frame
  if (anchor) {
    const due = anchor.frame + (time - anchor.time) * anchor.speed - frame
    const laps = anchor.left && Math.round(due / (anchor.to - anchor.from))
    // A pad that is hit again soon goes back by less than what can be a hiccup.
    smooth = Math.abs(due - laps * (anchor.to - anchor.from)) <= (SLACK_MS + wait) * Math.max(pace, anchor.speed) && (moved >= 0 || !!laps)
    const same = anchor.left - laps === left && (!left || (anchor.from === from && anchor.to === to))
    if (smooth && same && anchor.speed === pace) return
    // Between two states the last or the first frame stands for a moment, and time goes on.
    if (smooth && frame <= from) place += due - laps * (anchor.to - anchor.from)
  }
  // It waits for an image, or goes backwards.
  if ((!moved && !smooth) || pace <= 0) return stop()
  say(port, { anchor: (it.anchor = { frame: place, time, speed: pace, from, to, left, smooth }) })
}

const skipped = (error: Error) => console.warn(`bloddie: Sound was skipped: ${error.message}`)

async function readCompiled({ url: source, handle }: Animation, port: MessagePort, send: (file: number, data: ArrayBuffer) => void) {
  if (ENGINE && !MAIN) {
    type Recordings = { plan: ArrayBuffer; files: Uint8Array[] }
    const film = handle as unknown as { recordings?: Recordings | (() => Promise<Recordings | undefined>) }
    if (film.recordings) {
      const live = typeof film.recordings === 'function' ? await film.recordings() : film.recordings
      delete film.recordings
      if (live) {
        notes(port, live.plan)
        live.files.forEach((data, i) => { if (data.length) send(i, data.slice().buffer) })
      }
      return
    }
  }
  const url = source?.split('#sound=')[1]
  if (!url) return
  const response = url.startsWith('data:') ? dataUri(url) : await get(url)
  const raw = await bounded('stream' in response ? response.stream() : response.body!)
  // A raw score starts with the file count (0 to 64), gzip with 31, 139.
  const bytes = new Uint8Array(raw)
  const buffer = bytes[0] === 31 && bytes[1] === 139 ? await bounded(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))) : raw
  const [files, count] = new Uint32Array(buffer, 0, 2) as unknown as [number, number]
  if (files > 64 || count > 4096) throw new Error('invalid score')
  let remaining = MAX_BYTES
  const places = notes(port, buffer)
  for (let i = 0; i < files; i++) {
    const start = places[4 * i]!
    const size = places[4 * i + 1]!
    if (!size) continue
    remaining -= size
    if (remaining < 0 || start + size > buffer.byteLength) throw new Error('invalid sound')
    if (places[4 * i + 2]) {
      const path = new TextDecoder().decode(new Uint8Array(buffer, start, size))
      if (!/^(\/|https?:\/\/)/i.test(path)) throw new Error('invalid sound URL')
      get(new URL(path, location.origin).href).then((r) => bounded(r.body!)).then((data) => send(i, data)).catch(skipped)
    } else send(i, buffer.slice(start, start + size))
  }
}

async function read(it: Followed, engine: Engine) {
  const { animation, port } = it
  function send(file: number, data: ArrayBuffer) {
    if (data.byteLength > MAX_BYTES) throw new Error('it is too large')
    if (it.animation === animation) say(port, { file, data }, [data])
  }
  // Keep the archive reader and the engine ABI out of compiled workers.
  if (MAIN && typeof animation.handle === 'number') {
    const file = await animation.bytes()
    const packed = file[0] === 80 || file[0] === 31
    // What is missing then has been said there.
    if ((await engine.extend(packed ? SOUND | ZIP : SOUND)).length) return
    if (it.animation !== animation) return
    // It was moved to another engine.
    if (animation.engine !== engine) return void (it.read = false)
    const json = packed ? ask(engine, file, '') : file
    const { buffer } = ask(engine, json, '', SCORE_BYTES)
    const places = notes(port, buffer)
    const text = (at: number) => {
      const text = new TextDecoder().decode(json.subarray(places[at]!, places[at]! + places[at + 1]!))
      return text.includes('\\') ? JSON.parse(`"${text}"`) : text
    }
    for (let i = 0; i < places.length / 4; i++) {
      fetched(engine, file, animation.url, text(i * 4), text(i * 4 + 2)).then((data) => send(i, data)).catch(skipped)
    }
  } else {
    await readCompiled(animation, port, send)
    if (ENGINE && it.animation === animation) {
      it.ready = true
      if (animation.machine || it.active) look(it, !it.active, performance.now())
    }
  }
}

async function bounded(stream: ReadableStream<Uint8Array>) {
  let room = MAX_BYTES + SCORE_BYTES
  return new Response(stream.pipeThrough(new TransformStream({
    transform(chunk, to) {
      room -= chunk.length
      if (room < 0) throw new Error('sound is too large')
      to.enqueue(chunk)
    },
  }))).arrayBuffer()
}

function notes(port: MessagePort, buffer: ArrayBuffer) {
  const [files = 0, count = 0] = new Uint32Array(buffer, 0, 2)
  const places = new Uint32Array(buffer, 12, files * 4)
  const rate = new Float32Array(buffer, 8, 1)[0]!
  const notes = Array.from({ length: count }, (_, i): Note => {
    const at = 12 + files * 16 + i * 32
    const [file, joined] = new Uint32Array(buffer, at, 2) as unknown as [number, number]
    const values = new Float32Array(buffer, at + 8, 6)
    if (file >= files || (joined && !i) || !values.every(Number.isFinite) || !(rate > 0) || !Number.isFinite(rate)) throw new Error('invalid note')
    return [file, !!joined, ...(values as unknown as [number, number, number, number, number, number])]
  })
  say(port, { rate, notes, ...(ENGINE && notes[0]?.[3] === -1 && { events: true }) })
  return places
}

/** The file of a sound, in the JSON, in the archive or next to them. */
async function fetched(engine: Engine, file: Uint8Array, base: string | undefined, folder: string, name: string): Promise<ArrayBuffer> {
  if (name.startsWith('data:')) return dataUri(name).arrayBuffer()
  if (file[0] === 80) return ask(engine, file, name).buffer
  return (await get(new URL(folder + name, base).href)).arrayBuffer()
}

/** Calls the module, again if the answer turns out to need more room. */
function ask(engine: Engine, data: Uint8Array, name: string, room = data.length * 2 + 4): Uint8Array<ArrayBuffer> {
  const title = new TextEncoder().encode(name)
  const out = engine.alloc(room)
  let size
  try {
    size = check(engine.lend(data, (d) => engine.lend(title, (n) => engine.ask((x, h) => x.bl_sound(h, d, data.length, n, title.length, out, room >> 2)))))
    if (size <= room - 4) return engine.bytes.slice(out, out + size) as Uint8Array<ArrayBuffer>
  } finally {
    engine.free(out, room)
  }
  return ask(engine, data, name, size + 8)
}
