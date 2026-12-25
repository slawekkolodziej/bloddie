/** Letters of a font that go into the animation, as After Effects can write them, too. blood/precompile/letters.blood makes them; this checks what comes of it. */
import type { Film, start } from './convert.ts'
import { archive, entries, packed, unpack } from './images.ts'

/** What a font says about itself. Any of it can be empty, and all of it can be nonsense. */
export interface Terms {
  name: string
  copyright: string
  license: string
  url: string
  /** `fsType` of OS/2. */
  embedding?: number
}

/** The animation with its letters, or why it cannot have them, and the fonts they come from. */
export type Lettered = { data?: Uint8Array; problem?: string; terms: Terms[] }

type Compiler = ReturnType<typeof start>
/** The part of an archive that is an animation. */
const ANIMATION = /^(a|animations)\/[^/]+\.json$/

/** For an animation that is compiled already. `again` compiles without any fonts. */
export async function lettered({ x, put, bytes, text }: Compiler, h: bigint, source: Uint8Array, again: (data: Uint8Array) => Promise<{ film: Film | undefined; filmProblem: string | undefined }>): Promise<Lettered> {
  x.bc_terms(h)
  const terms = text(h).split('\n').slice(0, -1).map((line): Terms => {
    const [, name, copyright, license, url, embedding] = line.split('\t') as [string, string, string, string, string, string]
    return { name, copyright, license, url, ...(embedding && { embedding: Number(embedding) }) }
  })
  const no = (problem: string) => ({ problem, terms })

  const files = Buffer.from(source.subarray(0, 4)).toString('latin1') === 'PK\x03\x04' ? entries(Buffer.from(source)) : undefined
  const [animation, another] = files?.filter(({ name }) => ANIMATION.test(name)) ?? []
  if (files && (!animation || another)) return no('the archive has more than one animation')
  if (x.bc_letters(h, ...put(animation ? unpack(animation) : source)) < 0) return no(text(h))
  const json = Buffer.from(bytes(h))
  // Other players look into this list first.
  const { fonts, chars } = JSON.parse(json.toString('utf8').replace(/^\uFEFF/, '')) as { fonts?: { list?: { fFamily?: string; fStyle?: string }[] }; chars: { fFamily: string; style: string }[] }
  if (!chars.every((it) => fonts?.list?.some(({ fFamily, fStyle }) => fFamily === it.fFamily && fStyle === it.style))) return no('its text has a font that is not in its list of fonts')

  const data = animation ? archive(files!.map((it) => (it === animation ? { ...it, ...packed(json) } : it))) : json
  const { film, filmProblem } = await again(data)
  if (!film) return no(`then ${filmProblem}`)
  if (x.bc_astray(h, ...put(film.data)) > 100) return no('it would look different')
  return { data, terms }
}
