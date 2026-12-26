/** Draws what blood/prog/sheet.blood writes on a 2D canvas. Paths come once, and again when they are other ones. */
type Context = OffscreenCanvasRenderingContext2D

const BLENDS =
  'source-over,multiply,screen,overlay,darken,lighten,color-dodge,color-burn,hard-light,soft-light,difference,exclusion,hue,saturation,color,luminosity,lighter'.split(
    ',',
  ) as GlobalCompositeOperation[]

const colors = new Map<number, string>()
function color(v: number) {
  let s = colors.get(v)
  if (!s) {
    if (colors.size > 4096) colors.clear()
    colors.set(v, (s = `rgb(${(v >> 16) & 255} ${(v >> 8) & 255} ${v & 255}/${(v >>> 24) / 255})`))
  }
  return s
}

export function draw(c: Context, words: Uint32Array, paths: Path2D[]) {
  const numbers = new Float32Array(words.buffer, words.byteOffset, words.length)
  let at = 0
  /** Answers false if nothing of it could be seen. */
  const place = () => {
    const [a, b, d, e, x, y] = numbers.subarray(at, (at += 6)) as unknown as [number, number, number, number, number, number]
    c.setTransform(a, b, d, e, x, y)
    return Math.abs(a * e - b * d) > 1e-12
  }
  const ink = () => {
    const kind = words[at++]!
    if (!kind) return color(words[at++]!)
    const [x, y, u, v] = numbers.subarray(at, (at += 4)) as unknown as [number, number, number, number]
    const g = kind > 1 ? c.createRadialGradient(x, y, 0, x, y, Math.hypot(u - x, v - y)) : c.createLinearGradient(x, y, u, v)
    for (let n = words[at++]!; n--; at += 2) g.addColorStop(numbers[at]!, color(words[at + 1]!))
    return g
  }
  /** The canvas ignores a clip without a size, which leaves nothing. */
  const clip = (some: boolean, path: Path2D, rule: number) => {
    if (some) return c.clip(path, rule ? 'evenodd' : 'nonzero')
    c.resetTransform()
    c.clip(new Path2D())
  }
  c.resetTransform()
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  c.clearRect(0, 0, c.canvas.width, c.canvas.height)
  c.miterLimit = 4
  while (at < words.length) {
    const kind = words[at++]!
    if (kind === 6) {
      c.restore()
      continue
    }
    if (kind === 5) {
      const box = new Path2D()
      box.rect(0, 0, numbers[at++]!, numbers[at++]!)
      c.save()
      clip(place(), box, 0)
      continue
    }
    const i = words[at++]!
    if (kind === 1) {
      const path = (paths[i] = new Path2D())
      const verbs = words[at++]!
      let p = at + 1 + verbs
      const end = p + words[at++]! * 2
      const v = numbers
      for (let k = 0; k < verbs; k++) {
        const verb = words[at + k]!
        if (verb > 2) path.closePath()
        else if (verb === 2) path.bezierCurveTo(v[p++]!, v[p++]!, v[p++]!, v[p++]!, v[p++]!, v[p++]!)
        else if (verb) path.lineTo(v[p++]!, v[p++]!)
        else path.moveTo(v[p++]!, v[p++]!)
      }
      at = end
      continue
    }
    // One that has always been empty was never sent.
    const path = (paths[i] ??= new Path2D())
    if (kind === 4) {
      const rule = words[at++]!
      c.save()
      clip(place(), path, rule)
      continue
    }
    let rule = 0
    if (kind === 3) {
      c.lineWidth = numbers[at++]!
      c.lineCap = (['butt', 'round', 'square'] as const)[words[at++]!]!
      c.lineJoin = (['miter', 'round', 'bevel'] as const)[words[at++]!]!
    } else rule = words[at++]!
    c.globalCompositeOperation = BLENDS[words[at++]!] ?? 'source-over'
    const some = place()
    const style = ink()
    if (!some) continue
    if (kind === 3) {
      c.strokeStyle = style
      c.stroke(path)
    } else {
      c.fillStyle = style
      c.fill(path, rule ? 'evenodd' : 'nonzero')
    }
  }
}
