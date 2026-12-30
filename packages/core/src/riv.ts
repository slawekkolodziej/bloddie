/** What a .riv file can become: a picture, elements that CSS moves, a file for packages/tiny, or a program for packages/rive. The counterpart of `convertHere`, which knows Lottie files. */
import { createHash } from 'node:crypto'
import { arrivals, closed, instance, start, type ConvertOptions, type Converted, type Film } from './convert.ts'
import { packScore } from './score.ts'

/** Those of blood/rive_compile. */
interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  rc_open(ptr: number, len: number, board: number, boardLen: number): bigint
  rc_problem(h: bigint): number
  rc_choose(h: bigint, how: number, name: number, nameLen: number): number
  rc_info(h: bigint, out: number, n: number): number
  rc_picture(h: bigint, frame: number): number
  rc_sheets(h: bigint, name: number, nameLen: number, first: number, last: number): number
  rc_film(h: bigint): number
  rc_program(h: bigint): number
  rc_sound(h: bigint): number
  rc_out(h: bigint, ptr: number, len: number): number
}

const problems: Record<string, string> = { '-2': 'it is not a .riv file', '-4': 'it is too large', '-7': 'it uses a newer version of the .riv format' }

/** A film or a program behind a line that says how often it has what, and with `@` which images. A film has them behind its streams, and is said from when on it needs each; for a program it is where they are in `source`. */
function filmIn(all: Uint8Array, more: object, source?: Uint8Array): Film {
  const start = all.indexOf(10) + 1
  const facts = new TextDecoder().decode(all.subarray(0, start)).trim().split(' ').map((fact) => fact.split('=') as [string, string])
  const named = facts.filter(([name]) => name[0] === '@').map(([name, it]) => [Number(name.slice(1)), it] as const)
  const film = Buffer.from(all.subarray(start))
  const [words, ...lengths] = Array.from({ length: 5 }, (_, i) => film.readUInt32LE(i * 4)) as [number, ...number[]]
  const end = lengths.reduce((sum, n) => sum + n, 40 + words * 4)
  const images: Uint8Array[] = []
  let at = end
  if (source) for (const [index, it] of named) images[index] = source.subarray(parseInt(it), parseInt(it) + Number(it.split('+')[1]))
  else for (let i = 0; i < words; i++) images.push(film.subarray(at, (at += film.readUInt32LE(40 + i * 4))))
  const streams = Buffer.from(film.subarray(0, end))
  if (!source && words) streams.fill(0, 40, 40 + words * 4)
  // Nobody knows what somebody does to a program, so it waits for all of them.
  const data = closed(streams, { ...(source && end < film.length && JSON.parse(film.toString('utf8', end))), ...more }, images, source ? named.map(([index]) => [index, 0]) : arrivals(facts))
  return { data, facts: Object.fromEntries(facts.filter(([name]) => name[0] !== '@').map(([name, it]) => [name, Number(it)])) }
}

export function convertRiv(source: Uint8Array, { still: moment, elements: segment, film: wanted, machine, artboard = '', most, format, progress, sound }: ConvertOptions, module: WebAssembly.Module, pcm?: WebAssembly.Module): Converted {
  const x = instance(module, most, progress) as unknown as Exports
  const put = (data: Uint8Array): [ptr: number, len: number] => {
    const ptr = x.blood_alloc(data.length || 1, 16) >>> 0
    if (!ptr) throw new Error('out of memory')
    new Uint8Array(x.memory.buffer).set(data, ptr)
    return [ptr, data.length]
  }
  const h = x.rc_open(...put(source), ...put(Buffer.from(artboard)))
  const output = () => {
    const [ptr, length] = put(new Uint8Array(x.rc_out(h, 0, 0)))
    x.rc_out(h, ptr, length)
    return new Uint8Array(x.memory.buffer, ptr, length).slice()
  }
  const text = () => new TextDecoder().decode(output())
  const problem = x.rc_problem(h)
  if (problem === -3) throw new Error(`it has no artboard "${artboard}"`)
  if (problem) throw new Error(problems[problem] ?? 'it is damaged')
  const chosen = x.rc_choose(h, machine === false ? 2 : machine ? 1 : 0, ...put(Buffer.from(machine || '')))
  if (chosen < 0) throw new Error(text())
  const acts = chosen === 1
  const [room] = put(new Uint8Array(36))
  x.rc_info(h, room, 9)
  const watermark = !!new Float32Array(x.memory.buffer, room, 9)[8]
  const [width, height, frameRate, firstFrame, lastFrame, loops, speed, bounces] = new Float32Array(x.memory.buffer, room, 8) as unknown as [number, number, number, number, number, number, number, number]
  const bounce = !!bounces
  const it: Converted = {
    still: undefined, stillProblem: undefined, elements: undefined, elementsProblem: undefined, film: undefined, filmProblem: undefined, fonts: undefined, lettered: undefined,
    slots: false, sounds: false, modules: 0, width, height, frameRate, firstFrame, lastFrame, riv: { acts, ...(watermark && { watermark }) },
  }

  const plan = x.rc_sound(h) > 0 ? output() : undefined
  if (plan) {
    it.sounds = true
    const words = new Uint32Array(plan.buffer)
    if (Array.from({ length: words[0]! }, (_, i) => words[4 + i * 4]).includes(0)) it.riv!.warning = 'a sound is missing or too large and was skipped'
  }
  if (moment) {
    const [first, last] = moment.segment ?? [firstFrame, lastFrame]
    const begin = typeof moment.frame === 'number' ? moment.frame : moment.backwards ? Math.max(first, Math.min(last, lastFrame) - 1) : first
    // Only what repeats can start anywhere without skipping something.
    const frames = acts ? [0] : watermark ? [firstFrame] : [begin, ...(moment.frame === 'first' && (moment.loop || !loops) ? [0.5, 0.25, 0.75].map((part) => first + (last - first) * part) : [])]
    for (const frame of frames) {
      const length = x.rc_picture(h, frame)
      const svg = text()
      if (length < 0) it.stillProblem = svg
      else if (svg || !it.still) it.still = { svg, frame }
      if (length) break
    }
  }
  if (segment) {
    const [from, to] = segment.length ? [Math.max(segment[0]!, firstFrame), Math.min(segment[1]!, lastFrame)] : [firstFrame, lastFrame]
    const name = `b${createHash('sha256').update(source).update(`${from} ${to} ${artboard}`).digest('hex').slice(0, 6)}_`
    const length = x.rc_sheets(h, ...put(new TextEncoder().encode(name)), from, to)
    const page = text()
    if (length < 0) it.elementsProblem = page
    else {
      const [head, html, css] = page.split('\n') as [string, string, string]
      const [count, area, ...rests] = head.split(' ').map(Number)
      it.elements = { html, css, width, height, seconds: (to - from) / frameRate, rests: rests as [number, number], settings: { loops, speed, bounce }, count: count!, area: area!, first: from, last: to, rate: frameRate }
    }
  }
  if (wanted) {
    // As the file has it, where nobody says anything else. What a machine plays goes by itself.
    const settings = { ...((!loops || speed < 0 || bounce) && { settings: { autoplay: false, loop: !loops, speed: 1, direction: speed < 0 ? -1 : 1, bounce } }) }
    const more = { ...(format && { format }), ...(!acts && settings) }
    if (!acts) {
      if (x.rc_film(h) < 0) it.filmProblem = text()
      else it.film = filmIn(output(), more)
    } else it.filmProblem = 'a state machine controls it'
    if (x.rc_program(h) < 0) it.riv!.problem = text()
    else it.riv!.program = filmIn(output(), more, source)
    if (plan && sound) {
      const words = new Uint32Array(plan.buffer)
      const recordings = Array.from({ length: words[0]! }, (_, i) => {
        const at = words[3 + i * 4]!, len = words[4 + i * 4]!
        return source.subarray(at, at + len)
      })
      if (recordings.some(file => file.length)) {
        let own: ReturnType<typeof start> | undefined
        const audio = { before: 0, after: 0 }
        const score = packScore(plan, recordings, () => own ??= start(pcm!, most), audio)
        for (const film of [it.film, it.riv!.program]) if (film) Object.assign(film, { score, audio })
      }
    }
  }
  return it
}
