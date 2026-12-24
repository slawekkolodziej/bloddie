/**
 * Text the file has no outlines for, drawn with the browser's fonts. Loaded only once an animation
 * asks for such text.
 */
import { Text, type Engine } from './engine.ts'
import { dataUri } from './data-uri.ts'
import { IMAGES } from './modules.ts'

interface Font {
  /** Everything of the `font` shorthand but the size. */
  style: string
  families: string
  /** The files behind it. They load when their characters are first needed. */
  faces: FontFace[]
  /** Characters that need no more waiting. */
  known: Set<string>
}

interface Want {
  slot: number
  font: Font
  size: number
  stroke: number
  text: string
}

const TIMEOUT_MS = 10_000
const POLL_MS = 100
const MAX_FONTS = 256
/** Glyphs beyond this are cut off, instead of failing on a canvas the browser cannot make. */
const MAX_SIDE = 4096
const TEXT_ROOM = 1024
const generic = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i
const pictures = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u

/** Font families are global in a worker, so every animation's get names of their own. */
let count = 0
let context: OffscreenCanvasRenderingContext2D | undefined

/** Safari has it in workers since 16.4 and Firefox since 105; without it only installed fonts work. */
const faces = () => (self as unknown as { fonts?: FontFaceSet }).fonts

const quote = (family: string) => (generic.test(family) ? family : JSON.stringify(family.replace(/["\\\n\r\f]/g, '')))

/** Finds the files behind the animation's fonts. A font without one is looked for on the device. */
export function hire(engine: Engine, id: number, base: string | undefined) {
  return new Letterer(engine, id).open(base)
}

export class Letterer {
  #engine: Engine
  #id: number
  #fonts: Font[] = []
  #asked: Promise<unknown> | undefined

  constructor(engine: Engine, id: number) {
    this.#engine = engine
    this.#id = id
  }

  async open(base: string | undefined) {
    const fonts = listFonts(this.#engine, this.#id)
    await Promise.all(
      fonts.map(async ({ family, style, source, weight }, index) => {
        const alias = `bloddie-${count++}`
        const slant = /italic|oblique/i.test(style) ? 'italic' : 'normal'
        const font = { style: `${slant} ${weight || 400}`, families: `${quote(alias)},${quote(family)},sans-serif`, faces: [] as FontFace[], known: new Set<string>() }
        this.#fonts[index] = font
        const set = faces()
        if (!set || !source) return
        try {
          font.faces = await filesOf(source, base, alias, { weight: `${weight || 400}`, style: slant })
          for (const face of font.faces) set.add(face)
        } catch (error) {
          console.warn(`bloddie: font "${family}" was not loaded: ${(error as Error).message}`)
        }
      }),
    )
    return this
  }

  /**
   * Gives the engine what its last render lacked. Answers true if that was all of it, so that
   * rendering again shows it, or a promise if fonts have to load first.
   */
  supply(): boolean | Promise<unknown> {
    const wants = this.#wants()
    const missing = new Map<Font, Set<string>>()
    for (const { font, text } of wants) {
      if (!font.faces.length) continue
      for (const c of text) {
        if (!font.known.has(c)) missing.set(font, (missing.get(font) ?? new Set<string>()).add(c))
      }
    }
    const loading: Promise<unknown>[] = [...missing].map(([font, characters]) => fetchFor(font, characters))
    // Words with colors are drawn as images. Asked for once: without the module they have the color of the text.
    if (!this.#asked && wants.some(({ text }) => pictures.test(text))) loading.push((this.#asked = this.#engine.extend(IMAGES)))
    if (loading.length) return Promise.all(loading)
    for (const want of wants) this.#draw(want)
    return wants.length > 0
  }

  close() {
    for (const font of this.#fonts) for (const face of font?.faces ?? []) faces()?.delete(face)
  }

  #wants(): Want[] {
    const engine = this.#engine
    const wants: Want[] = []
    const room = engine.alloc(TEXT_ROOM)
    for (;;) {
      const next = want(engine, this.#id, wants.length, room)
      if (!next) break
      const [length, slot, font, size, stroke] = next
      // Longer than any word; drawn as nothing instead of being asked for again and again.
      const text = length! > TEXT_ROOM ? '' : new TextDecoder().decode(engine.bytes.subarray(room, room + length!))
      wants.push({ slot: slot!, font: this.#fonts[font!] ?? fallback, size: size!, stroke: stroke!, text })
    }
    engine.free(room, TEXT_ROOM)
    return wants
  }

  #draw({ slot, font, size, stroke, text }: Want) {
    context ??= new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true })!
    const set = () => {
      const c = context!
      c.font = `${font.style} ${size}px ${font.families}`
      c.lineWidth = stroke
      c.miterLimit = 4
    }
    set()
    const { width: advance, actualBoundingBoxLeft: l, actualBoundingBoxRight: r, actualBoundingBoxAscent: a, actualBoundingBoxDescent: d } = context.measureText(text)
    // Miters reach further than half the line.
    const margin = 1 + Math.ceil(stroke * 2)
    const left = -Math.ceil(l) - margin
    const top = -Math.ceil(a) - margin
    const w = Math.min(MAX_SIDE, Math.ceil(r) + margin - left)
    const h = Math.min(MAX_SIDE, Math.ceil(d) + margin - top)
    if (!(l + r > 0 && a + d > 0)) return give(this.#engine, this.#id, slot, 0, 0, new Uint8Array(), advance, 0, 0)

    const { canvas } = context
    if (canvas.width < w || canvas.height < h) {
      canvas.width = Math.max(canvas.width, w)
      canvas.height = Math.max(canvas.height, h)
      set()
    }
    context.clearRect(0, 0, w, h)
    if (stroke) context.strokeText(text, -left, -top)
    else context.fillText(text, -left, -top)
    const { data } = context.getImageData(0, 0, w, h)
    const pixels = this.#engine.modules & IMAGES && pictures.test(text) && data.some((value, i) => value > 0 && i % 4 < 3) ? data : data.filter((_, i) => i % 4 === 3)
    give(this.#engine, this.#id, slot, w, h, pixels, advance, left, top)
  }
}

const fallback: Font = { style: 'normal 400', families: 'sans-serif', faces: [], known: new Set() }

function listFonts(engine: Engine, id: number) {
  engine.ask((x, h, nums) => x.bl_info(h, id, nums, 9))
  return Array.from({ length: Math.min(MAX_FONTS, engine.numbers(8)[7]!) }, (_, i) => {
    const { text: family, a: weight } = engine.text(id, Text.Font, i)
    return { family, weight, style: engine.text(id, Text.FontStyle, i).text, source: engine.text(id, Text.FontSource, i).text }
  })
}

/** The text's length, slot, font, size and line width of a missing glyph; its text goes to `ptr`. */
function want(engine: Engine, id: number, index: number, ptr: number): number[] | undefined {
  const length = engine.ask((x, h, nums) => x.bl_glyph_want(h, id, index, ptr, TEXT_ROOM, nums, 4))
  return length < 0 ? undefined : [length, ...engine.numbers(4)]
}

function give(engine: Engine, id: number, slot: number, w: number, height: number, pixels: Uint8Array | Uint8ClampedArray, ...placed: [advance: number, left: number, top: number]) {
  engine.lend(pixels, (ptr) =>
    engine.ask((x, h, nums) => {
      new Float32Array(x.memory.buffer, nums, 3).set(placed)
      return x.bl_glyph(h, id, slot, w, height, ptr, pixels.length, nums, 3)
    }),
  )
}

/** Loads what a font needs for some characters. Ones that fail are drawn with the next family. */
async function fetchFor(font: Font, characters: Set<string>) {
  const loading = faces()!.load(`${font.style} 16px ${font.families}`, [...characters].join(''))
  let polls = 0
  let timer: ReturnType<typeof setInterval>
  // WebKit never settles the promise of a file that failed; only its status tells.
  const failed = new Promise<void>((done) => {
    timer = setInterval(() => {
      if (++polls * POLL_MS > TIMEOUT_MS || font.faces.every(({ status }) => status !== 'loading')) done()
    }, POLL_MS)
  })
  await Promise.race([loading.catch(() => {}), failed])
  clearInterval(timer!)
  for (const c of characters) font.known.add(c)
}

/** The faces at `source`: a font file, or a style sheet that names some, such as Google Fonts'. */
async function filesOf(source: string, base: string | undefined, family: string, own: FontFaceDescriptors): Promise<FontFace[]> {
  // Decoded by hand, since font-src rarely allows data URIs.
  if (source.startsWith('data:')) return [new FontFace(family, await dataUri(source).arrayBuffer(), own)]
  const url = new URL(source, base).href
  if (/\.(woff2?|ttf|otf)([?#]|$)/i.test(url)) return [new FontFace(family, `url(${JSON.stringify(url)})`, own)]
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return sheet(await response.text(), url, family)
}

function sheet(css: string, url: string, family: string): FontFace[] {
  const found: FontFace[] = []
  for (const [, body] of css.replace(/\/\*[^]*?\*\//g, '').matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const value = (name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(body!)?.[1]!.trim()
    const file = /url\(\s*(["']?)(.*?)\1\s*\)/.exec(value('src') ?? '')?.[2]
    if (!file || found.length >= MAX_FONTS) continue
    const descriptors: FontFaceDescriptors = { weight: value('font-weight') ?? '400', style: value('font-style') ?? 'normal' }
    const range = value('unicode-range')
    if (range) descriptors.unicodeRange = range
    found.push(new FontFace(family, `url(${JSON.stringify(new URL(file, url).href)})`, descriptors))
  }
  return found
}
