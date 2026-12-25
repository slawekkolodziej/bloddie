/** What the scripts of a page may do to its animations, as far as that can be told from their code. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Rolldown } from 'vite'

/** The code of all scripts and handlers of an HTML file and of what they import, without modules whose names start with one of `except`. */
export async function codeOf(html: string, page: string, publicDir: string, except: string[], context: Rolldown.PluginContext) {
  const all: string[] = []
  const seen = new Set<string>()
  const walk = async (id: string) => {
    if (seen.has(id) || except.some((start) => id.startsWith(start)) || id[0] === '\0') return
    seen.add(id)
    const { code, importedIds, dynamicallyImportedIds } = await context.load({ id })
    all.push(code ?? '')
    await Promise.all([...importedIds, ...dynamicallyImportedIds].map(walk))
  }
  const start = async (source: string) => {
    const found = await context.resolve(source, page)
    if (found && !found.external) await walk(found.id)
    // Scripts that are no modules are not bundled.
    else if (source[0] === '/') all.push(await readFile(join(publicDir, source), 'utf8').catch(() => ''))
  }
  for (const [, handler] of html.matchAll(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi)) all.push(handler!.slice(1, -1))
  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)) {
    const source = /\ssrc\s*=\s*["']?([^"'\s>]+)/.exec(attributes!)?.[1]
    if (source) await start(source)
    all.push(code!)
    for (const [, , path] of code!.matchAll(/\b(from|import)\s*\(?\s*["']([^"']+)["']/g)) await start(path!)
  }
  return all.join('\n')
}

/** What in the code may be about this animation: any player at all (but `bloddie-player#hero` is only that one), or a string or selector with its id or class. */
export function mention(code: string, { id = '', class: classes = '' }: Record<string, string | undefined>) {
  if (/\bbloddie-player\b(?![#.][\w-])/.test(code)) return 'bloddie-player'
  return [id, ...classes.split(/\s+/)].find((name) => name && new RegExp(`["'\`.#]${name.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`).test(code))
}
