/** Colors that slots and themes change, for pages that need it. The build has found out where they are: see blood/precompile/slots.blood. */
import { instead, type Engine, type Film } from './engine.ts'
import type { Color, Named } from '../parts.ts'

interface Open extends Film {
  data: Uint8Array<ArrayBuffer>
  named: Named
  given: Record<string, Color | undefined>
}

/** Says it once for each. */
function refuse({ said }: Film, what: string, why: string) {
  if (said.has(what)) return
  said.add(what)
  throw instead(why)
}

export const withSlots = <T extends new (...all: any[]) => Engine<any>>(Base: T) =>
  class extends Base {
    /** Goes on with other colors in `film.data`. */
    declare again: (film: Open) => void

    protected override async open(film: Film, data: Uint8Array<ArrayBuffer>, images: (Blob | undefined)[]) {
      const { named = { slots: {}, wear: {} }, ...info } = film.info as typeof film.info & { named?: Named }
      return Object.assign(await super.open(film, data, images), { info, data, named, given: {} })
    }

    override slot(film: Open, name: string, json: string) {
      const { k, a } = JSON.parse(json || '{}')
      const fits = !json || (!a && k?.length > 2 && k.every(Number.isFinite))
      if (!film.named.slots[name] || !fits) return json && refuse(film, name, `Only colors that do not move can change in a compiled animation, and only in slots that it has for nothing else: not "${name}" to ${json}`)
      film.given[name] = json ? k.map((x: number) => Math.round(Math.min(Math.max(x, 0), 1) * 255)) : undefined
      this.#paint(film)
    }

    override theme(film: Open, name: string) {
      if (name && !film.named.wear[name]) return refuse(film, name, `This compiled animation has no theme "${name}"`)
      film.named.theme = name
      this.#paint(film)
    }

    #paint(film: Open) {
      const { slots, wear, theme = '' } = film.named
      for (const [name, [color, ...places]] of Object.entries(slots)) {
        const all = film.given[name] ?? wear[theme]?.[name] ?? color
        // As blood/flat/write.blood has them: twice the number, seven bits in the first byte.
        for (const at of places) all.slice(0, 3).forEach((x, i) => film.data.set([((x * 2) & 127) | 128, x >> 6], at + i * 2))
      }
      this.again(film)
    }
  }
