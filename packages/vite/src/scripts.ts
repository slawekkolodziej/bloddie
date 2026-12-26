/** Reads the scripts of a page with all that they import. */
import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { Rolldown, ViteDevServer } from 'vite'
import { follow, inline } from '../../core/src/scripts.ts'
import { served } from '../../core/src/vite.ts'

interface Modules {
  resolve(source: string): Promise<string | undefined>
  read(id: string): Promise<{ code: string | null | undefined; imports: string[] }>
}

export const building = (context: Rolldown.PluginContext, page: string): Modules => ({
  async resolve(source) {
    const found = await context.resolve(source, page)
    return found && !found.external ? found.id : undefined
  },
  async read(id) {
    // Else its imports are missing if it is just being loaded, and with Rollup always.
    const { code, importedIds, dynamicallyImportedIds } = await context.load({ id, resolveDependencies: true })
    return { code, imports: [...importedIds, ...dynamicallyImportedIds] }
  },
})

/** Browsers are about to ask for the same modules, and then the server has them already. */
export const serving = ({ environments: { client }, config }: ViteDevServer, page: string): Modules => ({
  resolve: async (source) => (await client.pluginContainer.resolveId(source, page))?.id,
  async read(id) {
    const url = client.moduleGraph.getModuleById(id)?.url ?? (id.startsWith(`${config.root}/`) ? id.slice(config.root.length) : `/${served(id)}`)
    // Browsers say more about an error in it.
    const made = await client.transformRequest(url).catch(() => null)
    return { code: made?.code, imports: [...(client.moduleGraph.getModuleById(id)?.importedModules ?? [])].flatMap((module) => module.id ?? []) }
  },
})

/** What a page says itself, and its scripts in `public`, which are not bundled. */
export async function loose(html: string, publicDir: string) {
  const sources = [...html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']?(\/[^"'\s>]+)/gi)].map(([, source]) => source!)
  return [inline(html), ...(await Promise.all(sources.map((source) => readFile(join(publicDir, source), 'utf8').catch(() => ''))))].join('\n')
}

/** What the scripts of a page say and bring. */
export async function saidBy(html: string, root: string, publicDir: string, { resolve, read }: Modules, isOurs: (id: string) => boolean) {
  const ids = new Set<string>()
  const start = async (source: string) => {
    const id = await resolve(source)
    if (id) ids.add(id)
  }
  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)) {
    const source = /\ssrc\s*=\s*["']?([^"'\s>]+)/.exec(attributes!)?.[1]
    if (source) await start(source)
    for (const [, , path] of code!.matchAll(/\b(from|import)\s*\(?\s*["']([^"']+)["']/g)) await start(path!)
  }
  const said = await follow(ids, { at: (id) => id, read, isOurs, name: (path) => relative(root, path) })
  return { ...said, code: `${await loose(html, publicDir)}\n${said.code}` }
}
