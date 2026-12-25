/** Reads the scripts of a page with all that they import. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Rolldown, ViteDevServer } from 'vite'
import { follow, inline } from '../../core/src/scripts.ts'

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
    const { code, importedIds, dynamicallyImportedIds } = await context.load({ id })
    return { code, imports: [...importedIds, ...dynamicallyImportedIds] }
  },
})

/** Browsers are about to ask for the same modules, and then the server has them already. */
export const serving = ({ environments: { client }, config }: ViteDevServer, page: string): Modules => ({
  resolve: async (source) => (await client.pluginContainer.resolveId(source, page))?.id,
  async read(id) {
    const url = client.moduleGraph.getModuleById(id)?.url ?? (id.startsWith(`${config.root}/`) ? id.slice(config.root.length) : `/@fs${id}`)
    // Browsers say more about an error in it.
    const made = await client.transformRequest(url).catch(() => null)
    return { code: made?.code, imports: [...(client.moduleGraph.getModuleById(id)?.importedModules ?? [])].flatMap((module) => module.id ?? []) }
  },
})

export async function codeOf(html: string, publicDir: string, { resolve, read }: Modules, isOurs: (id: string) => boolean) {
  const said = [inline(html)]
  const ids = new Set<string>()
  const start = async (source: string) => {
    const id = await resolve(source)
    if (id) ids.add(id)
    // Scripts that are no modules are not bundled.
    else if (source[0] === '/') said.push(await readFile(join(publicDir, source), 'utf8').catch(() => ''))
  }
  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)) {
    const source = /\ssrc\s*=\s*["']?([^"'\s>]+)/.exec(attributes!)?.[1]
    if (source) await start(source)
    for (const [, , path] of code!.matchAll(/\b(from|import)\s*\(?\s*["']([^"']+)["']/g)) await start(path!)
  }
  return [...said, await follow(ids, isOurs, read)].join('\n')
}
