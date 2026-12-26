/** Font files for text in animations: where they are, and what a build says about them. */
import { readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import type { FontFile, FontUse } from './letter.ts'

export type { FontFile, FontUse }

/**
 * Fonts for text whose outlines are not in the animation. The compiler takes the one with the same name, or the same
 * family, weight and style, and never another.
 */
export type Fonts = string | {
  /** Font files, or folders that have some: TrueType, OpenType, WOFF or WOFF2. */
  path?: string | string[]
  /** Also those of the machine that builds. Another one may not have them. */
  allowSystemFonts?: boolean
  /** `false`: never offers in the terminal to save the letters of system fonts in the animations. */
  ask?: boolean
}

const FONT = /\.(tt[fc]|ot[fc]|woff2?)$/i
/** More than a project has. Machines have some thousands. */
const MOST = 20_000

const SYSTEM: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: ['/System/Library/Fonts', '/Library/Fonts', join(homedir(), 'Library/Fonts')],
  win32: [join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts'), join(homedir(), 'AppData/Local/Microsoft/Windows/Fonts')],
}
const UNIX = ['/usr/share/fonts', '/usr/local/share/fonts', join(homedir(), '.fonts'), join(homedir(), '.local/share/fonts')]

/** All files that the option stands for. */
export function fontFiles(fonts: Fonts | undefined, root: string): FontFile[] {
  if (!fonts) return []
  const { path = [], allowSystemFonts } = typeof fonts === 'string' ? { path: fonts } : fonts
  const all: FontFile[] = []
  const add = (path: string, system?: boolean) => {
    // A link can lead nowhere.
    const { size, mtimeMs } = statSync(path, { throwIfNoEntry: false }) ?? {}
    if (size) all.push({ path, stamp: `${size} ${mtimeMs}`, ...(system && { system }) })
  }
  const walk = (folder: string, system?: boolean) => {
    for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort()) if (FONT.test(name) && all.length < MOST) add(join(folder, name), system)
  }
  for (const it of [path].flat()) {
    const at = resolve(root, it)
    const found = statSync(at, { throwIfNoEntry: false })
    if (!found) throw new Error(`bloddie: there is no "${it}", which the option "fonts" names`)
    if (found.isDirectory()) walk(at)
    else add(at)
  }
  if (allowSystemFonts) {
    for (const folder of SYSTEM[process.platform] ?? UNIX) {
      try {
        walk(folder, true)
      } catch {
        // Not every machine has all of them.
      }
    }
  }
  return all
}

/** For the line of an animation in the report. */
export function textIn(fonts: FontUse[] = []) {
  const names = (own: boolean) => [...new Set(fonts.flatMap(({ path, system }) => (path && !system === own ? [basename(path)] : [])))].join(', ')
  return `${names(true) && `, text from ${names(true)}`}${names(false) && `, text from ${names(false)} of this system`}`
}

/** An animation that needs a font. `strict` is a build that fails without it. */
export type Letters = FontUse & { name: string; file?: string; strict?: boolean }

interface Place {
  fonts: Fonts | undefined
  root: string
  /** How the plugin is written in a config. */
  call: string
}

const list = (all: string[]) => (all.length < 2 ? all.join() : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`)
/** Each font once, with the animations that have it. */
function grouped(all: Letters[]) {
  const by = new Map<string, Letters & { names: string[] }>()
  for (const it of all) {
    const key = `${it.font}\n${it.path}`
    const { names } = by.get(key) ?? by.set(key, { ...it, names: [] }).get(key)!
    if (!names.includes(it.name)) names.push(it.name)
  }
  return [...by.values()]
}

/** Where the fonts of a project are, or could be, and the option for that if it says something else yet. */
function home({ fonts, root, call }: Place, system: boolean) {
  const paths = [(typeof fonts === 'string' ? fonts : fonts?.path) ?? []].flat()
  const known = paths.find((path) => statSync(resolve(root, path), { throwIfNoEntry: false })?.isDirectory())
  const folder = known ?? (statSync(join(root, 'src'), { throwIfNoEntry: false }) ? 'src/fonts' : 'fonts')
  const quoted = [...paths, folder].map((path) => `'${path.replace(/[\\']/g, '\\$&')}'`)
  const path = quoted.length > 1 ? `[${quoted.join(', ')}]` : quoted[0]
  return { folder, paths, config: known === undefined ? `${call}({ fonts: ${system ? `{ path: ${path}, allowSystemFonts: true }` : path} })` : undefined }
}

/** How somebody can have letters saved in animations: at the end of this build, with a key, with another build, or not at all. */
export type Saving = 'end' | 'key' | 'build'

/** What can go wrong with the system's fonts, and how to settle it for good: one text for all animations of a build. */
export function systemFonts(all: Letters[], place: Place, how?: Saving): string | undefined {
  const used = grouped(all.filter(({ path, system }) => path && system))
  if (!used.length) return
  const one = used.length < 2
  const strict = [...new Set(all.filter(({ system, strict }) => system && strict).map(({ name }) => name))]
  const free = all.some(({ system, strict }) => system && !strict)
  const { folder, config } = home(place, true)
  const names = [...new Set(used.flatMap(({ names }) => names))]
  const ways = how === 'end' ? `let this build save the letters in the animation${names.length < 2 ? '' : 's'}, which it offers when it is done, or ` : how === 'build' ? 'run a build in a terminal, which offers to save the letters in the animation, or ' : ''
  return [
    ...(one ? [`${list(used[0]!.names)}: text in the system font "${used[0]!.font}" (${used[0]!.path}).`] : ['System fonts in animations:', ...used.map(({ font, path, names }) => `  "${font}" (${path}) in ${list(names)}`)]),
    `A machine without ${one ? 'it' : 'one of them'}, CI for example, ${[free && 'gives the pages of such an animation the full engine instead', strict.length && `fails to build ${list(strict)}, because ${strict.length < 2 ? 'its import asks' : 'their imports ask'} for a compiled file`].filter(Boolean).join(', and ')}.`,
    `To get the same result everywhere, ${ways}put a font file whose license allows it into ${folder}${config ? ' and name that in the config:' : '.'}`,
    ...(config ? [`  ${config}`] : []),
    ...(how === 'key' ? [`Or press g + enter to save ${one ? 'its' : 'their'} letters in ${list(names)}.`] : []),
  ].join('\n')
}

/** The same from the other side, where there is no file for a font. */
export function missingFonts(all: Letters[], place: Place): string | undefined {
  const missing = grouped(all.filter(({ path }) => !path))
  if (!missing.length) return
  const allowed = typeof place.fonts === 'object' && !!place.fonts.allowSystemFonts
  const { folder, paths, config } = home(place, allowed)
  const places = [paths.length && `in ${list(paths)}`, allowed && 'on this system'].filter(Boolean)
  const them = missing.length < 2 ? 'it' : 'them'
  const at = (url?: string) => (url ? `, which the animation has at ${url}` : '')
  const where = places.length ? `was found ${places.join(' or ')}` : 'is in or next to the animation'
  return [
    ...(missing.length < 2
      ? [`${list(missing[0]!.names)}: text in the font "${missing[0]!.font}"${at(missing[0]!.url)}. No file for it ${where}, so only the full engine can show it.`]
      : [`No file for these fonts ${where}, so only the full engine can show them:`, ...missing.map(({ font, url, names }) => `  "${font}" in ${list(names)}${at(url)}`)]),
    `To have ${them} compiled, put the font file${missing.length < 2 ? '' : 's'} (TTF, OTF, WOFF or WOFF2) into ${folder}${config ? ' and name that in the config:' : '.'}`,
    ...(config ? [`  ${config}`] : []),
    allowed ? `Where the font is installed, a build says which file it is, and offers to save its letters in the animation.` : `Or "allowSystemFonts: true" in the option "fonts" takes ${them} from a system that has ${them}.`,
  ].join('\n')
}
