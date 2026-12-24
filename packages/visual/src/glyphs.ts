import { readFileSync } from "node:fs"
import type { Paint, TypefaceFontProvider } from "canvaskit-wasm"
import type { Lottie } from "./corpus.ts"
import type { Animation, GlyphPicture, GlyphWant } from "./engine.ts"
import { fontFiles } from "./fonts.ts"
import { skia } from "./skia.ts"

/** Frames can need glyphs that only show once others have been placed. */
const MAX_ROUNDS = 4

/**
 * Draws `frame`, playing the browser's part for text without embedded glyphs. The font files are the
 * ones the oracles get, so what is left of a difference is the engine's.
 */
export function drawWithGlyphs(animation: Animation, frame: number, draw: GlyphPainter | undefined): Uint8Array {
  let pixels = animation.draw(frame, true)
  for (let i = 0; draw && i < MAX_ROUNDS; i++) {
    const wants = animation.glyphWants()
    if (!wants.length) break
    for (const want of wants) animation.supplyGlyph(want.slot, draw(want))
    pixels = animation.draw(frame, true)
  }
  return pixels
}

export type GlyphPainter = (want: GlyphWant) => GlyphPicture

/** `families` names the engine's fonts in its own order. */
export async function glyphPainter(lottie: Lottie, families: string[]): Promise<GlyphPainter | undefined> {
  const files = fontFiles(lottie)
  if (!files.length) return undefined
  const kit = await skia()
  const fonts: TypefaceFontProvider = kit.TypefaceFontProvider.Make()
  files.forEach(({ file }, i) => fonts.registerFont(new Uint8Array(readFileSync(file)).buffer, `f${i}`))
  const clear = new kit.Paint()
  clear.setColor(kit.TRANSPARENT)

  return ({ font, size, stroke, text }) => {
    const known = files.findIndex(({ family }, i) => family === families[font] && (i === font || files[font]?.family !== family))
    const paint: Paint = new kit.Paint()
    paint.setAntiAlias(true)
    if (stroke) {
      paint.setStyle(kit.PaintStyle.Stroke)
      paint.setStrokeWidth(stroke)
      paint.setStrokeMiter(4)
    }
    const textStyle = { fontFamilies: [`f${Math.max(0, known)}`], fontSize: size }
    const style = new kit.ParagraphStyle({ textStyle, applyRoundingHack: false })
    const builder = kit.ParagraphBuilder.MakeFromFontProvider(style, fonts)
    builder.pushPaintStyle(new kit.TextStyle(textStyle), paint, clear)
    builder.addText(text)
    const paragraph = builder.build()
    paragraph.layout(1e6)
    const advance = paragraph.getMaxIntrinsicWidth()
    const pad = Math.ceil(size * 0.4 + stroke * 2)
    const [w, h] = [Math.ceil(advance) + pad * 2, Math.ceil(paragraph.getHeight()) + pad * 2]
    const surface = kit.MakeSurface(w, h)!
    surface.getCanvas().drawParagraph(paragraph, pad, pad)
    surface.flush()
    const info = { width: w, height: h, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Premul, colorSpace: kit.ColorSpace.SRGB }
    const image = surface.makeImageSnapshot()
    const rgba = image.readPixels(0, 0, info)!
    const coverage = Uint8Array.from({ length: w * h }, (_, i) => rgba[i * 4 + 3])
    const top = -pad - paragraph.getAlphabeticBaseline()
    for (const object of [image, surface, paragraph, builder, paint]) object.delete()
    return { w, h, coverage, advance, left: -pad, top }
  }
}
