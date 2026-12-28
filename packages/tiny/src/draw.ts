/** Reads a file of blood/flat (see write.blood) into functions that draw it on a 2D canvas. */
import { headOf } from './head.ts'

type Context = OffscreenCanvasRenderingContext2D
type Matrix = number[]
type Numbers = () => ArrayLike<number>
/** Draws through a matrix, with an opacity. */
type Draw = (m: Matrix, alpha: number) => void

/** Each with copies of half the size, as many as were needed: Firefox and Safari skip pixels in larger steps. */
type Pictures = (ImageBitmap | OffscreenCanvas)[][]

export interface Scene {
  pictures: Pictures
  /** All of the canvas. */
  draw(to: Context, frame: number, m: Matrix): void
}

const BLENDS =
  'source-over,multiply,screen,overlay,darken,lighten,color-dodge,color-burn,hard-light,soft-light,difference,exclusion,hue,saturation,color,luminosity,lighter,destination-out,destination-in,xor,source-atop'.split(
    ',',
  ) as GlobalCompositeOperation[]

/** Layers of the animation that is being drawn. Shared ones would change their size for every animation. */
let layers: Context[]
let depth = 0
let c: Context
let now: number

const mul = (m: Matrix, [a, b, c, d, e, f]: Matrix) => [
  m[0]! * a! + m[2]! * b!,
  m[1]! * a! + m[3]! * b!,
  m[0]! * c! + m[2]! * d!,
  m[1]! * c! + m[3]! * d!,
  m[0]! * e! + m[2]! * f! + m[4]!,
  m[1]! * e! + m[3]! * f! + m[5]!,
]
const size = (m: Matrix) => Math.sqrt(Math.abs(m[0]! * m[3]! - m[1]! * m[2]!))
const each = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i))

function half(p: ImageBitmap | OffscreenCanvas) {
  const to = new OffscreenCanvas(Math.ceil(p.width / 2), Math.ceil(p.height / 2))
  to.getContext('2d')!.drawImage(p, 0, 0, to.width, to.height)
  return to
}

/** Draws on a layer of its own, which it answers. */
function apart(draw: Draw, m: Matrix) {
  const below = c
  const { width, height } = c.canvas
  c = layers[depth++] ??= new OffscreenCanvas(1, 1).getContext('2d')!
  const own = c
  if (own.canvas.width != width || own.canvas.height != height) {
    own.canvas.width = width
    own.canvas.height = height
  } else {
    own.resetTransform()
    own.clearRect(0, 0, width, height)
  }
  own.globalAlpha = 1
  own.globalCompositeOperation = 'source-over'
  draw(m, 1)
  depth--
  c = below
  c.resetTransform()
  c.globalAlpha = 1
  return own.canvas
}

/** Fails for a file that is broken. A count that is wrong would have it go on for good else, or take all memory. */
const hold = (yes: boolean) => {
  if (!yes) throw new Error('This compiled file is broken')
}

/** What is written there, unpacked. */
export function unpack(bytes: Uint8Array, at: number[], end: number) {
  const tape: number[] = []
  const open: number[] = []
  const named = [0, 0]
  const next = (stream: number) => {
    let x = 0
    let k = 1
    let b
    do {
      hold(at[stream]! < bytes.length)
      b = bytes[at[stream]!++]!
      x += (b & 127) * k
      k *= 128
    } while (b > 127)
    return x
  }
  while (at[0]! < end) {
    const code = next(0)
    const x = code >> 2
    if ((code & 3) == 1) {
      const back = next(0)
      for (let n = x >> 2; n-- > 0; ) {
        const v = next(x & 3)
        tape.push((v & 1 ? -(v + 1) / 2 : v / 2) + (back ? tape.at(-back)! : 0))
      }
    } else if ((code & 3) == 3) {
      if (!x) tape[open.pop()!] = tape.length
      else tape.push(x < 4 ? named[x & 1]!++ : named[x & 1]! + 1 - (x >> 1))
    } else {
      tape.push(x)
      if (code & 2) open.push(tape.push(0) - 1)
    }
  }
  return tape
}

/** `pictures`: those that it has, by number. Others can come later. */
export function read(bytes: Uint8Array<ArrayBuffer>, pictures: Pictures = []): Scene {
  const { width, height, streams } = headOf(bytes)
  const tape = unpack(bytes, streams, streams[1]!)
  let at = 6
  const what = () => {
    hold(at in tape)
    return tape[at++]!
  }
  const time = () => tape[6 + what()]! / 64
  const eases: ((x: number) => number)[] = [() => 0, (x) => x]
  hold(tape[2]! > 0 && tape[3]! <= tape.length)
  for (let i = tape[2]!; i < tape[3]!; i += 4) {
    const along = (k: number, s: number) => ((1 - s) * ((tape[i + k]! / 1e3) * (1 - s) + (tape[i + k + 2]! / 1e3) * s) * 3 + s * s) * s
    eases.push((x) => {
      let s = 0.5
      for (let k = 0.25; k > 1e-5; k /= 2) s += along(0, s) < x ? k : -k
      return along(1, s)
    })
  }

  const step = () => {
    const code = what()
    return code ? 2 ** (7 - code) : 1 / 255
  }
  const track = (grid: number): Numbers => {
    const d = what()
    const n = what()
    const when = n > 1 ? each(n, time) : []
    const ways = each(when.length && n - 1, () => eases[what()]!)
    const rows = each(n, () => Float64Array.from(each(d, () => what() * grid)))
    const out = rows[0]!.slice()
    let i = 0
    return n < 2
      ? () => out
      : () => {
          if (now < when[i]!) i = 0
          while (i < n - 1 && now >= when[i + 1]!) i++
          const a = rows[i]!
          const b = rows[i + 1] ?? a
          const x = now > when[i]! && ways[i] ? ways[i]!((now - when[i]!) / (when[i + 1]! - when[i]!)) : 0
          for (let k = 0; k < d; k++) out[k] = a[k]! + (b[k]! - a[k]!) * x
          return out
        }
  }
  /** Whether the numbers read last never change. */
  let still: boolean
  const numbers = (): Numbers => {
    const n = what()
    const grid = step()
    still = n == 1 && tape[at + 1] == 1
    const all = each(n, () => track(grid))
    return n < 2 ? all[0]! : () => all.flatMap((f) => [...(f() as number[])])
  }

  const links: (() => Matrix)[] = []
  const link = () => {
    const flags = what()
    const part = (bit: number, none: number[]): Numbers => (flags & bit ? numbers() : () => none)
    const anchor = part(1, [0, 0])
    const place = part(2, [0, 0])
    const scale = part(4, [1, 1])
    const turn = part(8, [0])
    const skew = part(16, [0, 0])
    let then = NaN
    let m: Matrix
    return () => {
      if (then == now) return m
      then = now
      const [x, y] = place() as number[]
      const rad = Math.PI / 180
      const spin = (a: number) => [Math.cos(a * rad), Math.sin(a * rad), -Math.sin(a * rad), Math.cos(a * rad), 0, 0]
      m = [1, 0, 0, 1, x!, y!]
      if (flags & 8) m = mul(m, spin(turn()[0]!))
      if (flags & 16) {
        const [by, axis] = skew() as number[]
        m = mul(mul(mul(m, spin(-axis!)), [1, 0, -Math.tan(by! * rad), 1, 0, 0]), spin(axis!))
      }
      const s = scale()
      const a = anchor()
      return (m = mul(m, [s[0]!, 0, 0, s[1]!, -a[0]! * s[0]!, -a[1]! * s[1]!]))
    }
  }
  /** Where to go on from a matrix. */
  const steps = () => {
    const all: (() => Matrix)[] = []
    for (let code; (code = what()); ) {
      if (code == 1) all.push(links[what()]!)
      else {
        const m = [...(code > 2 ? each(4, () => what() / 4096) : [1, 0, 0, 1]), what() / 16, what() / 16]
        all.push(() => m)
      }
    }
    return (m: Matrix) => {
      for (const f of all) m = mul(m, f())
      return m
    }
  }

  const paths: (() => Path2D)[] = []
  /** How many verbs all paths can have at most, since nearly every one has points. */
  let left = tape.length
  const path = () => {
    const grid = step()
    const verbs: number[] = []
    for (let run; (run = what()); ) for (let i = run >> 2; i-- > 0; verbs.push(run & 3)) hold(left-- > 0)
    const same = tape[at + 1]! < 2
    const points = track(grid)
    let then = NaN
    let p: Path2D
    return () => {
      if (then == now || (p && same)) return p
      then = now
      p = new Path2D()
      const v = points()
      let i = 0
      for (const verb of verbs) {
        if (verb > 2) p.closePath()
        else if (verb == 2) p.bezierCurveTo(v[i++]!, v[i++]!, v[i++]!, v[i++]!, v[i++]!, v[i++]!)
        else if (verb) p.lineTo(v[i++]!, v[i++]!)
        else p.moveTo(v[i++]!, v[i++]!)
      }
      return p
    }
  }

  const color = (v: ArrayLike<number>, i = 0, alpha = 1) => `rgb(${v[i]! * 255} ${v[i + 1]! * 255} ${v[i + 2]! * 255}/${alpha})`

  const line = (flags: number) => {
    const ends = what()
    const miter = what() / 16
    const width = numbers()
    const [from, long, all] = flags & 32 ? [numbers(), numbers(), numbers()] : []
    const [offset, dashes] = flags & 64 ? [numbers(), numbers()] : []
    return () => {
      c.lineWidth = width()[0]!
      c.lineCap = (['butt', 'round', 'square'] as const)[ends % 3]!
      c.lineJoin = (['miter', 'round', 'bevel'] as const)[Math.floor(ends / 3)]!
      c.miterLimit = miter
      let dash = dashes ? [...(dashes() as number[])] : []
      c.lineDashOffset = offset ? offset()[0]! : 0
      if (from) {
        // A trimmed line is one dash, which only starts again if it goes on at the start of the path.
        const [every, whole, near] = all!() as [number, number, number?]
        const n = long!()[0]!
        const slack = every * 1e-4
        // As in blood/tiny/draw.blood.
        const dot = Math.max(near ?? width()[0]! / 8, slack)
        const start = from()[0]!
        let begin = Math.abs(start) < slack ? start : start - Math.floor(start / every) * every
        let wraps = begin + n > every + dot
        if (wraps && begin > whole - dot) {
          begin -= every
          wraps = false
        }
        if (n < every * 1e-5 || (!wraps && n < every - slack && whole < every - slack && whole - begin < Math.min(dot, n / 2))) return false
        const first = wraps ? begin - every : begin
        // Around all of a closed path there are no ends.
        if (n < every - slack && !(first <= slack && first + n >= whole - slack)) dash = [n, wraps ? every - n : 1e5]
        // Browsers find curves a little shorter than they are, and then a dot at the very end would never begin.
        c.lineDashOffset = wraps || n > dot ? -begin : -Math.min(begin, whole - Math.min(dot, whole / 400))
      }
      c.setLineDash(dash)
      return width()[0]! > 0
    }
  }

  const all = (nodes: Draw[]): Draw => (nodes.length == 1 ? nodes[0]! : (m, a) => { for (const f of nodes) f(m, a) })
  const inside = (end: number) => {
    const nodes: Draw[] = []
    while (at < end) nodes.push(node(what(), what()))
    return all(nodes)
  }
  const node = (kind: number, end: number): Draw => {
    if (kind == 1) {
      const when = each(what(), time)
      const f = inside(end)
      return (m, a) => {
        let on = false
        for (const t of when) if (now >= t) on = !on
        if (on) f(m, a)
      }
    }
    if (kind == 2) {
      const go = steps()
      const f = inside(end)
      return (m, a) => f(go(m), a)
    }
    if (kind == 3) {
      const fade = numbers()
      const flags = what()
      const blend = BLENDS[what()]!
      const effects = each(flags >> 1, () => {
        const kind = what()
        const size = numbers()
        return kind % 3 ? { kind, size, by: numbers(), color: numbers() } : { kind, size }
      })
      const f = inside(end)
      return (m, a) => {
        a *= fade()[0]!
        if (a < 0.002) return
        if (!(flags & 1)) return f(m, a)
        const k = size(m)
        let layer = apart(f, m)
        const put = (e: (typeof effects)[0] | undefined, to: () => void) => {
          c.save()
          if (e) {
            const [x, y] = e.size() as number[]
            const s = ((x! + y!) / 2) * k
            if (e.kind) {
              const v = e.color!()
              const [dx, dy] = e.by!() as number[]
              const far = e.kind == 1 ? 1e4 : 0
              c.shadowColor = color(v, 0, v[3]!)
              c.shadowBlur = s * 2
              c.shadowOffsetX = m[0]! * dx! + m[2]! * dy! + far
              c.shadowOffsetY = m[1]! * dx! + m[3]! * dy!
              c.translate(-far, 0)
            } else if (s > 0.1) c.filter = `blur(${s}px)`
          }
          to()
          c.drawImage(layer, 0, 0)
          c.restore()
        }
        for (const e of effects.slice(0, -1)) layer = apart(() => put(e, () => {}), m)
        put(effects.at(-1), () => {
          c.globalAlpha = Math.min(1, a)
          c.globalCompositeOperation = blend
        })
      }
    }
    if (kind < 6) {
      const go = steps()
      const p = paths[what()]!
      const f = inside(end)
      return (m, a) => {
        const at = go(m)
        // The canvas ignores a clip without a size.
        if (size(at) < 1e-6) return
        c.save()
        c.setTransform(...(at as [number, number, number, number, number, number]))
        c.clip(p(), kind > 4 ? 'evenodd' : 'nonzero')
        f(m, a)
        c.restore()
      }
    }
    if (kind == 6) {
      const mode = what()
      const f = inside(end)
      return (m) => {
        const layer = apart(f, m)
        c.globalCompositeOperation = mode ? 'destination-out' : 'destination-in'
        c.drawImage(layer, 0, 0)
      }
    }
    if (kind == 8) {
      const fade = numbers()
      const image = what()
      const blend = BLENDS[what()]!
      const [w, h] = [what() / 16, what() / 16]
      return (m, a) => {
        const p = pictures[image]
        a *= fade()[0]!
        if (!p || a < 0.002) return
        let i = 0
        for (; p[i]!.width > 1 && p[i]!.width / 2 >= w * size(m); i++) p[i + 1] ??= half(p[i]!)
        paint(m, a, blend)
        c.drawImage(p[i]!, 0, 0, w, h)
      }
    }
    const flags = what()
    const p = paths[what()]!
    const blend = BLENDS[what()]!
    const fade = flags & 2 ? numbers() : undefined
    const pen = flags & 16 ? line(flags) : undefined
    let ink: () => string | CanvasGradient
    if (flags & 4) {
      const stops = numbers()
      const ends = numbers()
      const focal = flags & 8 ? numbers() : undefined
      ink = () => {
        const [x, y, u, v] = ends() as [number, number, number, number]
        const k = focal?.()[0]!
        const g = focal ? c.createRadialGradient(x + (u - x) * k, y + (v - y) * k, 0, x, y, Math.hypot(u - x, v - y)) : c.createLinearGradient(x, y, u, v)
        const s = stops()
        for (let i = 0; i < s.length; i += 5) g.addColorStop(Math.min(1, s[i]!), color(s, i + 1, s[i + 4]!))
        return g
      }
    } else {
      const rgb = numbers()
      const same = still && color(rgb())
      ink = () => same || color(rgb())
    }
    return (m, a) => {
      if (fade) a *= fade()[0]!
      if (a < 0.002) return
      paint(m, a, blend)
      if (!pen) {
        c.fillStyle = ink()
        c.fill(p(), flags & 1 ? 'evenodd' : 'nonzero')
      } else if (pen()) {
        c.strokeStyle = ink()
        c.stroke(p())
      } else if (blend == 'destination-in') {
        // What cuts away all around it does so without a line too.
        c.resetTransform()
        c.clearRect(0, 0, c.canvas.width, c.canvas.height)
      }
    }
  }
  const paint = (m: Matrix, a: number, blend: GlobalCompositeOperation) => {
    c.setTransform(...(m as [number, number, number, number, number, number]))
    c.globalAlpha = Math.min(1, a)
    c.globalCompositeOperation = blend
  }
  at = tape[3]!
  while (at < tape[4]!) links.push(link())
  const first = tape[tape[4]!]!
  if (tape[4]! < tape[5]!) for (at = first; at < tape[5]!; ) paths.push(path())
  at = tape[5]!
  const draw = inside(tape.length)
  const own: Context[] = []

  return {
    pictures,
    draw(to, frame, m) {
      c = to
      now = frame
      layers = own
      c.resetTransform()
      c.clearRect(0, 0, c.canvas.width, c.canvas.height)
      // Like the engine: what leaves the picture ends there, where the canvas is larger.
      c.save()
      c.setTransform(...(m as [number, number, number, number, number, number]))
      c.beginPath()
      c.rect(0, 0, width, height)
      c.clip()
      draw(m, 1)
      c.restore()
    },
  }
}
