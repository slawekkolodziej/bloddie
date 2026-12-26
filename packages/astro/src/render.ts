/** What `<Bloddie>` writes. Runs wherever Astro renders: at build time, or on any kind of server. */
import { AstroError } from 'astro/errors'
import { hurry, isRestful } from '../../core/src/early.ts'
import { asksToCompile, needsEngine, wantsSound, type Attributes } from '../../core/src/elements.ts'
import { attributesFor, content, picture, type BuiltAnimation } from '../../core/src/markup.ts'
import type { Optimized } from '../../core/src/optimizer.ts'
import { isRivFile } from '../../core/src/attributes.ts'
import { FILE, isFile, SOURCE, type Source } from './source.ts'
import { instead } from './instead.ts'

type Imported = BuiltAnimation & { [SOURCE]?: Source }

/** What a page is: finished at the end of the build, made on demand, or shown in development. */
export interface Mode {
  later: boolean
  onDemand: boolean
  /** The URL of the engine, in a build. */
  engine: string
  page: string
}

export function render({ src, ...props }: Record<string, unknown>, { later, onDemand, engine, page }: Mode) {
  const own: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(props)) if (value !== undefined && value !== null && value !== false) own[name] = value === true ? '' : value
  const attributes = Object.fromEntries(Object.entries(own).map(([name, value]) => [name, `${value}`])) as Attributes

  if (typeof src === 'string') {
    if (isFile(src)) throw new AstroError(...instead(`<Bloddie src="${src}"> on the page ${page}`, src))
    return { attributes: { src, ...own }, inside: '', player: 'engine', early: '' }
  }
  const it = src as Imported | undefined
  if (typeof it?.src !== 'string') {
    throw new AstroError(...instead(`<Bloddie> on the page ${page} without an animation as its \`src\``, './hero.json', it && 'layers' in it ? 'You gave it the content of the file. Add "?bloddie" to the import.' : undefined))
  }

  // Nobody knew this file when the site was built, and the end of a build has to know that.
  const { player } = it as Partial<Optimized>
  if (player) return { attributes: { ...attributesFor(it, own as Attributes), ...(later && player !== 'css' && { 'data-optimized': '' }) }, inside: content(it, attributes), player: player === 'css' ? '' : 'optimized', early: '' }

  const { file, query = '' } = it[SOURCE] ?? {}
  const asked = Object.fromEntries(new URLSearchParams(query)) as Attributes
  const size = { width: it.width, height: it.height }
  /** What decides about the frames, and so has to be known when the file is converted. */
  const other = ['segment', 'still', 'direction'].find((name) => attributes[name] !== undefined && attributes[name] !== asked[name])
  const add = (query: string) => instead(`<Bloddie> with ${file} on the page ${page}`, `/${file}`, undefined, query)

  if (it.elements) {
    // Without autoplay it is a picture, and nothing has to start it.
    const no = needsEngine({ autoplay: '', ...attributes }) ?? (wantsSound(attributes) ? 'sound needs the engine' : undefined)
    if (no) throw new AstroError(`<Bloddie> on the page ${page}: ${file} is imported as CSS with "render=css", but ${no}.`, 'Remove "&render=css" from the import.')
    if (other === 'segment') throw new AstroError(...add(`&render=css&segment=${attributes.segment}`))
    return { attributes: { ...size, ...own, 'data-css': '' }, inside: content(it, attributes), player: '', early: '' }
  }
  if (asksToCompile(asked) && wantsSound(attributes)) throw new AstroError(`<Bloddie> on the page ${page}: ${file} is imported as a compiled file with "render=${asked.render}", but sound needs the engine.`, `Remove "&render=${asked.render}" from the import, or \`sound\` from the tag.`)
  const riv = !!file && isRivFile(file)
  // One way for all modes: on demand it would be too late to ask for it here.
  if (riv && attributes['state-machine'] !== undefined && attributes['state-machine'] !== asked['state-machine']) throw new AstroError(...add(`&state-machine=${attributes['state-machine'] || 'true'}`))
  if (attributes.render === 'css' && asked.render !== 'css') throw new AstroError(...add('&render=css'))
  if (onDemand && !riv && asksToCompile(attributes) && !asksToCompile(asked)) throw new AstroError(...add(`&render=${attributes.render}`))
  // In development the engine plays these, too.
  const compiled = !later && !!engine && !riv && asksToCompile(asked)
  const still = other ? '' : picture(it, attributes)
  const early = !later && engine && !compiled && !riv && 'priority' in attributes ? hurry(new Set([engine, it.src]), new Set(), undefined, isRestful(!!still, attributes)) : ''
  return {
    // Here nobody can say which player comes first, so this one is only for the other.
    attributes: { ...(riv && !later ? { 'data-css': '', 'data-rivb': it.src } : { src: it.src }), ...size, ...(asked.still && { still: asked.still }), ...(riv && asked['state-machine'] && { 'state-machine': asked['state-machine'] }), ...(later && asksToCompile(asked) && { render: asked.render }), ...own, ...(later && file && { [FILE]: file }) },
    inside: still, player: riv ? 'riv' : compiled ? 'app' : 'engine', early,
  }
}
