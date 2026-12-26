/**
 * Which player an app needs is only known when all of its modules are, and then it is too late to add one. So where that
 * matters, the app is read twice: the first time only to see what is in it.
 */
import { readFile } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { QUERY } from '../../core/src/attributes.ts'
import { follow, slashes } from '../../core/src/scripts.ts'
import type { Build, Filter, Host, Load, Metafile, Plugin } from './host.ts'

const text = (it: string | Uint8Array) => (typeof it === 'string' ? it : new TextDecoder().decode(it))

/** The other plugins, which only do what a module needs. `heard` gets the code that they make of one. */
const quiet = ({ name, setup }: Plugin, root: string, heard: (key: string, code: string) => void): Plugin => ({
  name,
  setup: (build: Build) =>
    setup(
      new Proxy(build, {
        get(_, key: keyof Build | 'onDispose') {
          if (key === 'onEnd' || key === 'onDispose') return () => {}
          if (key !== 'onLoad') return typeof build[key] === 'function' ? (build[key] as Function).bind(build) : build[key]
          return (what: Filter, run: Parameters<Build['onLoad']>[1]) =>
            build.onLoad(what, async (args) => {
              const it = await run(args)
              if (it?.contents !== undefined) heard(keyOf(args, root), text(it.contents))
              return it
            })
        },
      }),
    ),
})
/** What a metafile calls a module. */
const keyOf = ({ path, namespace, suffix = '' }: Load, root: string) => (namespace === 'file' ? slashes(relative(root, path)) : `${namespace}:${path}`) + suffix

const SCRIPT = /\.[mc]?[jt]sx?$/

export type App = Awaited<ReturnType<typeof scan>>

/** `resolves`: how imports of animations are resolved. */
export async function scan(host: Host, resolves: (build: Build) => void, isOurs: (id: string) => boolean, auto: boolean) {
  const { root } = host
  const code = new Map<string, string>(host.stdin === undefined ? [] : [['<stdin>', text(host.stdin)]])
  const stubs: Plugin = {
    name: 'bloddie',
    setup(build: Build) {
      resolves(build)
      build.onLoad({ filter: /./, namespace: 'bloddie' }, () => ({ contents: 'export default ""', loader: 'js' }))
    },
  }
  const { inputs, outputs }: Metafile = await host.read([stubs, ...host.others.map((plugin) => quiet(plugin, root, (key, it) => code.set(key, it)))])
  const importsOf = (key: string) => (inputs[key]?.imports ?? []).filter(({ external }) => !external).map(({ path }) => path)
  return {
    entries: [...new Set(Object.values(outputs).flatMap(({ entryPoint }) => entryPoint ?? []))],
    /** The pages, as absolute paths, and what each imports. */
    pages: new Map(host.bun ? Object.keys(inputs).filter((key) => key.endsWith('.html')).map((key) => [resolve(root, key), importsOf(key)]) : []),
    said: (starts: string[]) =>
      follow(starts, {
        at: (key) => (/^[\w-]{2,}:/.test(key) && !QUERY.test(key) ? key : resolve(root, key.replace(/^bloddie:/, ''))),
        isOurs, auto,
        name: (path) => slashes(relative(root, path)),
        read: async (key) => ({
          code: code.get(key) ?? (SCRIPT.test(key) ? await readFile(resolve(root, key), 'utf8').catch(() => '') : ''),
          imports: importsOf(key).filter((path) => !path.endsWith('.html')),
        }),
      }),
  }
}
