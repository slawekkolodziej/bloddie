/**
 * What plays imports that do not say it, `?bloddie` alone: compiled files if nothing speaks against it, and else the engine. One
 * answer for a whole app, as its chunks share one player. The import itself is the same either way, so a server need not know:
 * its `src` is the real file, and the player for compiled ones knows which of them stands for it (packages/tiny/src/known.ts).
 */
import { basename, extname } from 'node:path'
import { appNeeds, stiffness, type Compiled } from './compiled.ts'
import type { Colors, Film } from './convert.ts'
import { ACTS, type Attributes, type Backend, type Render } from './elements.ts'
import type { FontUse } from './fonts.ts'
import type { Prepared } from './prepare.ts'
import { codeOf, escaped, ownScripts, type Auto, type Said } from './scripts.ts'

interface Tools {
  render: Render
  name(path: string): string
  get(path: string, attributes: Attributes): Promise<Prepared>
  open(path: string, colors: Colors): Promise<Compiled>
  /** Remembers which fonts a file takes, for the report. */
  letter(path: string, fonts: FontUse[]): void
}

/** Why it takes the engine to hear a file. */
export const SOUND = 'sound needs the engine'
/** While somebody works on a site nothing waits for a compiler. The build of a server alone does not know either. */
const LATER = 'the build for browsers compiles it if possible'

/** Whether a tag that a server has written into a page is for one of these imports. Only names tell, which have a hash in them: its build was another one. */
export function writtenFor({ auto, settled = [] }: Said, building = true) {
  const names = [...auto, ...settled].map(({ path }) => {
    const extension = extname(path)
    return new RegExp(`(^|/)${escaped(basename(path, extension))}([-.][\\w-]{8,})${building ? '' : '?'}\\${extension}$`)
  })
  return names.length ? (src: string) => names.some((name) => name.test(src)) : undefined
}

export function autos({ render, name, get, open, letter }: Tools) {
  /** What tags on a page with such an import need. */
  let against: string | undefined
  let decided: { why?: string; /** Whether the app itself says so. */ sure?: boolean; /** Whose reason that is, if it is one of the files. */ who?: string; made: Map<string, Compiled> } | undefined
  const keyOf = ({ path, colors }: Pick<Auto, 'path' | 'colors'>) => `${path}\n${colors.theme ?? ''}`

  /** Why the engine has to play a file, by what is in it and what the app does. */
  async function fileNeeds({ path, colors, attributes }: Auto, { film, problem }: Compiled, said: Said) {
    if (!film) return problem
    if (film.facts.acts) return ACTS
    if (/\bsound\b/.test(codeOf(said)) && (await get(path, { ...attributes, render: 'engine' })).sounds) return SOUND
    return stiffness(film, ownScripts(said).map((it) => ({ ...it, who: it.name })), colors.theme)
  }

  return {
    /** Whether the build decides at all. */
    free: render !== 'engine',
    /** In development: whether some import asks for a compiled file, so that these have to be some, too. */
    mixed: false,
    /** Makes it so. */
    mix() {
      this.mixed = true
    },
    /** Forgets the last build. */
    start() {
      against = decided = undefined
    },
    object: (why: string) => void (against ??= why),
    /** Decides for all entries of an app. Tells whether compiled files play, or nothing if there is nothing to decide. */
    async decide(saids: Said[], building = true): Promise<boolean | undefined> {
      const mine = saids.filter(({ auto }) => auto.length)
      if (!mine.length) return void (decided = undefined)
      const all = [...new Map(mine.flatMap(({ auto }) => auto).map((it) => [keyOf(it), it])).values()]
      const made: typeof decided & {} = (decided = { made: new Map() })
      // While somebody works on a site it only matters that all have the same player.
      const need = against ?? mine.map(appNeeds).find(Boolean)
      made.sure = !!need
      const why = building || saids.some(({ compiled }) => compiled.length) ? need : LATER
      if (why) return !(made.why = why)
      const both: Said = { scripts: [...new Set(mine.flatMap(({ scripts }) => scripts))], element: false, engine: [], compiled: [], auto: [], rivs: [] }
      const files = await Promise.all(all.map(({ path, colors }) => open(path, colors)))
      for (const [i, it] of all.entries()) {
        made.made.set(keyOf(it), files[i]!)
        const why = await fileNeeds(it, files[i]!, both)
        if (why && !made.why) Object.assign(made, { why, who: it.path })
      }
      // The engine has none of the fonts that were found.
      for (const [i, { path }] of all.entries()) letter(path, (files[i]!.fonts ?? []).filter(({ path }) => !made.why || !path))
      return !made.why
    },
    decided: () => !!decided,
    /** In development: whether a build would take the engine for what the app does. */
    sure: () => !!decided?.sure,
    /** Why the engine plays them, once that is decided. */
    why: () => decided?.why,
    /** The same scripts with the answer in place of the question. */
    settled(said: Said): Said {
      if (!decided || !said.auto.length) return said
      const { why } = decided
      if (why) return { ...said, auto: [], settled: said.auto, element: true, engine: [...said.engine, ...said.auto.map(({ who }) => `${who}, which needs the engine: ${why}`)] }
      return { ...said, auto: [], settled: said.auto, compiled: [...said.compiled, ...said.auto.map(({ path, colors, who }) => ({ path, colors, who, backend: render as Backend }))] }
    },
    /** The same for a page in development, which has the engine for them if it brings that itself, or until some page has compiled files. */
    settledHere(said: Said): Said {
      const { compiled, auto } = said
      if (compiled.length && auto.length) this.mix()
      if (this.mixed && !said.engine.length) return { ...said, auto: [], settled: auto, compiled: [...compiled, ...auto.map((it) => ({ ...it, backend: render as Backend }))] }
      return { ...said, auto: [], settled: auto, element: said.element || auto.length > 0, engine: [...said.engine, ...auto.map(({ who }) => who)] }
    },
    /** Whether they play compiled, but this one was not among them. */
    lacks: (it: Pick<Auto, 'path' | 'colors'>) => !!decided && !decided.why && !decided.made.has(keyOf(it)),
    /** Those of some imports that can be compiled, whatever else is there. */
    async compiled(all: Auto[]) {
      const files = await Promise.all(all.map(async (it) => ({ ...it, film: (await open(it.path, it.colors)).film })))
      return files.flatMap(({ film, ...it }) => (film ? [{ ...it, film }] : []))
    },
    /** All that are compiled, with the file that each stands for. */
    films: () => (decided && !decided.why ? [...decided.made].map(([key, { film }]) => ({ path: key.split('\n')[0]!, film: film as Film })) : []),
    /** For the report: the compiled file, or why there is none. */
    of(path: string, colors: Colors): { made?: Compiled; note?: string } {
      const { why = LATER, who, made } = decided ?? {}
      const it = made?.get(keyOf({ path, colors }))
      if (it && !decided!.why) return { made: it }
      return { note: why === LATER ? `; ${why}` : `; not compiled: ${!who || who === path ? why : `${name(who)} in the same app needs the engine: ${why}`}` }
    },
  }
}
