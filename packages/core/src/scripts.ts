/** What the scripts of a page may do to its animations, as far as that can be told from their code. */

/** What the scripts and handlers in a page say, without those in files. */
export const inline = (html: string) =>
  [...html.matchAll(/<script\b[^>]*>([^]*?)<\/script>|\son\w+\s*=\s*("[^"]*"|'[^']*')/gi)].map(([, script, handler]) => script ?? handler!.slice(1, -1)).join('\n')

/**
 * What some modules say, and all that they import. Ours say `bloddie-player` without a meaning, but it counts that a
 * script brings the player.
 */
export async function follow(ids: Iterable<string>, isOurs: (id: string) => boolean, read: (id: string) => Promise<{ code: string | null | undefined; imports: readonly string[] }>) {
  const all: string[] = []
  const seen = new Set<string>()
  const walk = async (id: string) => {
    if (seen.has(id) || id[0] === '\0') return
    seen.add(id)
    if (isOurs(id)) return void (/\/(element|index)\.js/.test(id) && all.push(PLAYER))
    const { code, imports } = await read(id)
    all.push(code ?? '')
    await Promise.all(imports.map(walk))
  }
  await Promise.all([...ids].map(walk))
  return all.join('\n')
}

/** Stands for the player in the code of a page. */
export const PLAYER = "'bloddie'"

/** What in the code may be about this animation: any player at all (but `bloddie-player#hero` is only that one), or a string or selector with its id or class. */
export function mention(code: string, { id = '', class: classes = '' }: Record<string, string | undefined>) {
  if (/\bbloddie-player\b(?![#.][\w-])/.test(code)) return 'bloddie-player'
  return [id, ...classes.split(/\s+/)].find((name) => name && new RegExp(`["'\`.#]${name.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`).test(code))
}
