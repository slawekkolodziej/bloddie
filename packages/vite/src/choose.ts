/** What becomes of the animations of a page: CSS, compiled files or the engine, and what a build says about it. Knows nothing about bundlers. */
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { asksToCompile, plan, runtime, scriptNeeds, type Compiled } from './compiled.ts'
import type { Attributes, Backend, Render } from './elements.ts'
import { kb, type Prepared } from './prepare.ts'

/** An animation in a page. */
export interface Tag {
  match: RegExpExecArray
  attributes: Attributes
  path: string
  it: Prepared
}

export interface Host {
  /** Development shows the engine unless an animation asks for something else, and knows no scripts. */
  building: boolean
  render: Render
  /** Why an animation is not CSS. */
  objection(tag: Tag): Promise<string | undefined>
  /** The code of all scripts of the page. */
  code(): Promise<string>
  compile(path: string): Promise<Compiled>
  /** The name of a file in messages. */
  name(path: string): string
  report(line: string): void
  warn(line: string): void
}

/** Between the two times that a page is looked at, elements say what plays them. */
const CSS = ' data-css'
const COMPILED = /\sdata-compiled="(\w+)\/(\w+)"/
const PLAYER = /<bloddie-player(?![^>]*\sdata-css[\s>])/
/** Stands for the player of compiled files in a page. */
const RUNTIME = /^\/@bloddie\/(raster|canvas)\/(\w+)$/

/** Whether something in a page needs a player. */
export const needsPlayer = (html: string) => PLAYER.test(html)
const filesOf = (found: RegExpExecArray | null) => (found ? runtime(found[1] as Backend, found[2]!) : undefined)
/** The files that play a compiled animation, by its tag, or by the script that stands for them. */
export const playerOf = (tag: string) => filesOf(COMPILED.exec(tag))
export const isRuntime = (id: string) => RUNTIME.test(id)
/** That script: the player, told where its files are. */
export function runtimeCode(id: string, at: (path: string) => string) {
  const files = filesOf(RUNTIME.exec(id))
  return files && `import { start } from ${JSON.stringify(files.page)}\nstart(${JSON.stringify({ workerUrl: at(files.worker), wasmUrl: at(files.wasm) })})`
}
export const unmarked = (tag: string) => tag.replace(COMPILED, '')

/** A line about an animation that is CSS, or about one that is not and why. */
export function line(name: string, it: Prepared, no: string | undefined, how = `engine, ${it.report}`) {
  const css = it.elements && `CSS, ${kb(it.before)} -> ${kb(it.elements.size)} in the page, ${it.elements.count} elements, no player`
  return `${name}: ${no === undefined ? css : `${how}; not CSS: ${no}`}`
}

/** The page with its tags marked, and the script for its player if it is not that of the engine. */
export async function choose(html: string, tags: AsyncIterable<Tag>, host: Host): Promise<{ html: string; script?: string }> {
  const { building, name } = host
  const all: (Tag & { no: string | undefined })[] = []
  for await (const tag of tags) all.push({ ...tag, no: await host.objection(tag) })
  const rest = all.filter(({ no }) => no !== undefined)
  const strangers = html.match(/<bloddie-player\b/g)!.length > all.length
  const wanted = rest.some(({ attributes }) => asksToCompile(attributes)) || (rest.length > 0 && building && host.render !== 'engine')
  const needs = async () => (strangers ? 'the page has an animation whose file is not known' : building ? scriptNeeds(await host.code(), rest.map(({ attributes }) => attributes)) : undefined)
  const made = wanted ? await plan(rest.map(({ path, attributes }) => ({ name: name(path), attributes, compile: () => host.compile(path) })), { render: host.render, needs: await needs() }) : undefined

  const mark = made && made.backend !== 'engine' ? `${made.backend}/${made.build}` : undefined
  let result = ''
  let at = 0
  for (const { match, path, it, attributes, no } of all) {
    const i = rest.findIndex((tag) => tag.match === match)
    let how: string | undefined
    if (i >= 0 && made?.backend === 'engine') {
      // Who asks for the engine knows why.
      if (attributes.render !== 'engine') how = `engine, ${it.report}; not compiled: ${made.reasons[i]}`
      if (asksToCompile(attributes)) host.warn(`${name(path)} is not compiled: ${made.reasons[i]}`)
    } else if (i >= 0 && made) {
      const { films, notes, backend } = made as Exclude<typeof made, { backend: 'engine' }>
      how = `compiled for ${backend}, ${it.report.replace(/^[^,]*/, (before) => `${before} -> ${kb(films[i]!.data.length)}`)}${notes[i] ? `; not for canvas: ${notes[i]}` : ''}`
      if (notes[i] && attributes.render === 'canvas') host.warn(`${name(path)} is not for canvas, and gets the rasterizer: ${notes[i]}`)
    }
    if (building) host.report(line(name(path), it, no, how))
    else if (no !== undefined && attributes.render === 'css') host.warn(`${name(path)} needs the player and is not CSS: ${no}`)
    result += html.slice(at, match.index) + match[0].replace(/\s*>$/, `${no === undefined ? CSS : mark ? ` data-compiled="${mark}"` : ''}>`)
    at = match.index + match[0].length
  }
  return { html: result + html.slice(at), ...(mark && { script: `/@bloddie/${mark}` }) }
}

/** The files of a compiled animation's player, to be emitted. */
export const contentOf = (path: string) => [basename(path), readFileSync(path)] as const
