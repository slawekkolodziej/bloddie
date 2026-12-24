/** Reads a file of blood/flat (see write.blood) into functions that draw it on a 2D canvas. */

type Context = OffscreenCanvasRenderingContext2D
type Matrix = number[]
type Numbers = () => ArrayLike<number>
/** Draws through a matrix, with an opacity. */
type Draw = (m: Matrix, alpha: number) => void

export interface Scene {
  width: number
  height: number
  fps: number
  first: number
  last: number
  images: Promise<unknown>
  /** All of the canvas. */
  draw(to: Context, frame: number, m: Matrix): void
}

const BLENDS =
  'source-over,multiply,screen,overlay,darken,lighten,color-dodge,color-burn,hard-light,soft-light,difference,exclusion,hue,saturation,color,luminosity,lighter,destination-out,destination-in,xor,source-atop'.split(
    ',',
  ) as GlobalCompositeOperation[]

/** What to wait for before `read`; see raster.ts. */
export const ready = 0 as unknown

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

export function read(bytes: Uint8Array<ArrayBuffer>): Scene {
  const from = (at: number) => () => {
    let x = 0
    let k = 1
    let b
    do {
      b = bytes[at++]!
      x += (b & 127) * k
      k *= 128
    } while (b > 127)
    return x
  }
  const signed = (read: () => number) => () => {
    const x = read()
    return x & 1 ? -(x + 1) / 2 : x / 2
  }
  // Numbers of a kind are together.
  const lengths = new Uint32Array(bytes.buffer, 0, 4)
  let start = 16
  const part = (i: number) => from((start += lengths[i]!) - lengths[i]!)
  const what = part(0)
  const when = part(1)
  const much = signed(part(2))
  const dots = signed(part(3))

  const [width, height, fps, first, last] = each(5, () => signed(what)() / 128) as [number, number, number, number, number]
  let sum = 0
  const times = each(what(), () => (sum += signed(when)() / 64))
  const eases: ((x: number) => number)[] = [
    () => 0,
    (x) => x,
    ...each(what(), () => {
      const [x1, y1, x2, y2] = each(4, () => signed(when)() / 1e3) as [number, number, number, number]
      const along = (a: number, b: number, s: number) => ((1 - s) * (a * (1 - s) + b * s) * 3 + s * s) * s
      return (x: number) => {
        let s = 0.5
        for (let k = 0.25; k > 1e-5; k /= 2) s += along(x1, x2, s) < x ? k : -k
        return along(y1, y2, s)
      }
    }),
  ]

  /** `d` numbers with `n` keys. Those of a `path` go on from the point before. */
  const track = (d: number, n: number, grid: number, path?: boolean): Numbers => {
    const rows: Float64Array[] = []
    let k = 0
    const at = n > 1 ? each(n, () => times[(k += when())]!) : []
    const ways = each(at.length && n - 1, () => eases[when()]!)
    for (let i = 0; i < n; i++) {
      const row = new Float64Array(d)
      for (let k = 0; k < d; k++) row[k] = (path ? dots : much)() * grid + (i ? rows[i - 1]![k]! : path && k > 1 ? row[k - 2]! : 0)
      rows.push(row)
    }
    const out = rows[0]!.slice()
    let i = 0
    return n < 2
      ? () => out
      : () => {
          if (now < at[i]!) i = 0
          while (i < n - 1 && now >= at[i + 1]!) i++
          const a = rows[i]!
          const b = rows[i + 1] ?? a
          const x = now > at[i]! && ways[i] ? ways[i]!((now - at[i]!) / (at[i + 1]! - at[i]!)) : 0
          for (let k = 0; k < d; k++) out[k] = a[k]! + (b[k]! - a[k]!) * x
          return out
        }
  }
  const step = () => {
    const code = what()
    return code ? 2 ** (7 - code) : 1 / 255
  }
  /** Whether the numbers read last never change. */
  let still: boolean
  const numbers = (d: number, grid = step()): Numbers => {
    const n = what()
    still = n == 2
    if (!(n & 1)) return track(d, n / 2, grid)
    const all = each(d, () => track(1, what(), grid))
    const out: number[] = []
    return () => {
      for (let i = 0; i < d; i++) out[i] = all[i]!()[0]!
      return out
    }
  }

  const links: (() => Matrix)[] = []
  const link = () => {
    const flags = what()
    const part = (bit: number, d: number, none: number[]): Numbers => (flags & bit ? numbers(d) : () => none)
    const anchor = part(1, 2, [0, 0])
    const place = part(2, 2, [0, 0])
    const scale = part(4, 2, [1, 1])
    const turn = part(8, 1, [0])
    const skew = part(16, 2, [0, 0])
    let at = NaN
    let m: Matrix
    return () => {
      if (at == now) return m
      at = now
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
      if (code == 1) links.push(link())
      if (code == 1 || code > 4) all.push(links.at(code == 1 ? -1 : 4 - code)!)
      else {
        const [a, d] = code > 2 ? [much() / 4096, much() / 4096] : [1, 1]
        const [b, c] = code > 3 ? [much() / 4096, much() / 4096] : [0, 0]
        const m = [a!, b!, c!, d!, much() / 16, much() / 16]
        all.push(() => m)
      }
    }
    return (m: Matrix) => {
      for (const f of all) m = mul(m, f())
      return m
    }
  }

  const paths: (() => Path2D)[] = []
  const path = () => {
    const known = what()
    if (known) return paths.at(-known)!
    const grid = step()
    const keys = what()
    const verbs: number[] = []
    let count = 0
    for (let run; (run = what()); ) {
      const verb = run & 3
      for (let i = run >> 2; i--; ) verbs.push(verb)
      count += (run >> 2) * [2, 2, 6, 0][verb]!
    }
    const points = track(count, keys, grid, true)
    let at = NaN
    let p: Path2D
    const f = () => {
      if (at == now || (p && keys < 2)) return p
      at = now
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
    paths.push(f)
    return f
  }

  const color = (v: ArrayLike<number>, i = 0, alpha = 1) => `rgb(${v[i]! * 255} ${v[i + 1]! * 255} ${v[i + 2]! * 255}/${alpha})`

  const line = (flags: number) => {
    const ends = what()
    const miter = what() / 16
    const width = numbers(1)
    const [from, long, all] = flags & 64 ? [numbers(1), numbers(1), numbers(2)] : []
    const count = flags & 128 ? what() : 0
    const dashes = count ? numbers(count) : undefined
    const offset = count ? numbers(1) : undefined
    return () => {
      c.lineWidth = width()[0]!
      c.lineCap = (['butt', 'round', 'square'] as const)[ends % 3]!
      c.lineJoin = (['miter', 'round', 'bevel'] as const)[Math.floor(ends / 3)]!
      c.miterLimit = miter
      let dash = dashes ? [...(dashes() as number[])] : []
      c.lineDashOffset = offset ? offset()[0]! : 0
      if (from) {
        // A trimmed line is one dash, which only starts again if it goes on at the start of the path.
        const [every, whole] = all!() as [number, number]
        const n = long!()[0]!
        const slack = every * 1e-3
        const begin = from()[0]! - Math.floor((from()[0]! + slack) / every) * every
        const wraps = begin + n > every + slack
        if (n < slack || (begin > whole - slack && !wraps)) return false
        if (n < every - slack) dash = [n, wraps ? every - n : 1e5]
        c.lineDashOffset = -begin
      }
      c.setLineDash(dash)
      return width()[0]! > 0
    }
  }

  /** Each with copies of half the size, as many as were needed: Firefox and Safari skip pixels in larger steps. */
  const pictures: (ImageBitmap | OffscreenCanvas)[][] = []
  const all = (nodes: Draw[]): Draw => (nodes.length == 1 ? nodes[0]! : (m, a) => { for (const f of nodes) f(m, a) })
  const inside = () => {
    const nodes: Draw[] = []
    for (let kind; (kind = what()); ) nodes.push(node(kind))
    return all(nodes)
  }
  const node = (kind: number): Draw => {
    if (kind == 1) {
      // 0 is before all times, and what is past the last one never comes.
      const at = each(what(), () => times[when() - 1] ?? NaN)
      if (at[0] != at[0]) at[0] = -1e9
      const f = inside()
      return (m, a) => {
        let on = false
        for (const t of at) if (now >= t) on = !on
        if (on) f(m, a)
      }
    }
    if (kind == 2) {
      const go = steps()
      const f = inside()
      return (m, a) => f(go(m), a)
    }
    if (kind == 3) {
      const flags = what()
      const blend = BLENDS[flags & 2 ? what() : 0]!
      const fade = numbers(1, 1 / 255)
      const effects = each(flags >> 2, () => {
        const kind = what()
        const size = numbers(2)
        return kind ? { kind, size, by: numbers(2), color: numbers(4, 1 / 255) } : { kind, size }
      })
      const f = inside()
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
      const p = path()
      const f = inside()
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
      const f = inside()
      return (m) => {
        const layer = apart(f, m)
        c.globalCompositeOperation = mode ? 'destination-out' : 'destination-in'
        c.drawImage(layer, 0, 0)
      }
    }
    if (kind == 8) {
      const image = what()
      const blend = BLENDS[what()]!
      const fade = numbers(1, 1 / 255)
      return (m, a) => {
        const p = pictures[image]
        a *= fade()[0]!
        if (!p || a < 0.002) return
        const [w, h] = [sizes[image * 2]!, sizes[image * 2 + 1]!]
        let i = 0
        for (; p[i]!.width > 1 && p[i]!.width / 2 >= w * size(m); i++) p[i + 1] ??= half(p[i]!)
        paint(m, a, blend)
        c.drawImage(p[i]!, 0, 0, w, h)
      }
    }
    const flags = what()
    const p = path()
    const blend = BLENDS[flags & 2 ? what() : 0]!
    const fade = flags & 4 ? numbers(1, 1 / 255) : undefined
    let ink: () => string | CanvasGradient
    if (flags & 8) {
      const n = what()
      const stops = numbers(n, 1 / 255)
      const ends = numbers(4)
      const focal = flags & 16 ? numbers(1) : undefined
      ink = () => {
        const [x, y, u, v] = ends() as [number, number, number, number]
        const k = focal?.()[0]!
        const g = focal ? c.createRadialGradient(x + (u - x) * k, y + (v - y) * k, 0, x, y, Math.hypot(u - x, v - y)) : c.createLinearGradient(x, y, u, v)
        const s = stops()
        for (let i = 0; i < n; i += 5) g.addColorStop(Math.min(1, s[i]!), color(s, i + 1, s[i + 4]!))
        return g
      }
    } else {
      const rgb = numbers(3, 1 / 255)
      const same = still && color(rgb())
      ink = () => same || color(rgb())
    }
    const pen = flags & 32 ? line(flags) : undefined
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
      }
    }
  }
  const paint = (m: Matrix, a: number, blend: GlobalCompositeOperation) => {
    c.setTransform(...(m as [number, number, number, number, number, number]))
    c.globalAlpha = Math.min(1, a)
    c.globalCompositeOperation = blend
  }
  const draw = inside()
  const own: Context[] = []

  const sizes: number[] = []
  const images = Promise.all(
    each(what(), async (i) => {
      sizes.push(what() / 16, what() / 16)
      const n = what()
      const blob = new Blob([bytes.subarray(start, (start += n))])
      if (n) pictures[i] = [await createImageBitmap(blob)]
    }),
  )
  return {
    width,
    height,
    fps,
    first,
    last,
    images,
    draw(to, frame, m) {
      c = to
      now = frame
      layers = own
      c.resetTransform()
      c.clearRect(0, 0, c.canvas.width, c.canvas.height)
      draw(m, 1)
    },
  }
}
