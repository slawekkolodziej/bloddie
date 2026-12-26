/** Where esbuild and Bun differ: their plugins look the same, but not what they know about a build and how they run another one. */
import { dirname } from 'node:path'

export interface Resolve {
  path: string
  importer: string
  namespace: string
  resolveDir: string
  kind: string
}
export interface Load {
  path: string
  namespace: string
  suffix?: string
  /** For which side Bun bundles a module, as it makes a server and its pages at once. */
  side?: 'server' | 'client'
}
export type Loaded = { errors?: { text: string }[]; contents?: string | Uint8Array; loader?: string; resolveDir?: string; watchFiles?: string[] } | undefined
type Later<T> = T | Promise<T>
export interface Filter {
  filter: RegExp
  namespace?: string
}

export interface Metafile {
  inputs: Record<string, { imports: { path: string; external?: boolean }[] }>
  outputs: Record<string, { entryPoint?: string; inputs: Record<string, unknown> }>
}
export interface Output {
  path: string
  text(): Promise<string>
  type: string
}
export interface Result {
  errors?: unknown[]
  success?: boolean
  outputs?: Output[]
}

export interface Plugin {
  name: string
  setup(build: any): Later<void>
}
interface Options {
  absWorkingDir?: string
  format?: string
  logLevel?: string
  platform?: string
  plugins?: Plugin[]
  publicPath?: string
  stdin?: { contents: string | Uint8Array }
}
interface Config {
  entrypoints?: string[]
  format?: string
  outdir?: string
  plugins?: Plugin[]
  publicPath?: string
  target?: string
}
interface Runs<T> {
  build(options: T & Record<string, unknown>): Promise<{ metafile?: Metafile }>
}

export interface Build {
  onStart(run: () => Later<void>): void
  onResolve(what: Filter, run: (args: Resolve) => Later<{ path: string; namespace?: string; errors?: unknown[] } | undefined>): void
  onLoad(what: Filter, run: (args: Load) => Later<Loaded>): void
  onEnd(run: (result: Result) => Later<void>): void
  resolve(path: string, options: object): Promise<{ path: string; errors?: unknown[]; external?: boolean }>
  initialOptions: Options
  esbuild: Runs<Options>
  /** Only Bun has it. */
  config?: Config
}

declare const Bun: Runs<Config> & { resolveSync(path: string, from: string): string; write(path: string, text: string): Promise<number> }

/** Both leave files alone that a plugin gives them, and name them as the project wants it. */
export interface Host {
  bun: boolean
  /** A server of Bun that builds pages as somebody asks for them. It knows no entries, tells of no end, and names files only then. */
  serves: boolean
  /** What paths in a metafile start from. */
  root: string
  /** URLs of files are what comes after this, or relative to the file they are in. */
  publicPath: string | undefined
  /** Whether files can ask where they are. */
  modules: boolean
  quiet: boolean
  /** Other plugins of the project. */
  others: Plugin[]
  /** What the project gives as code, not as a file. */
  stdin: string | Uint8Array | undefined
  isServer(side: Load['side']): boolean
  find(args: Resolve, path: string): Promise<{ path: string; errors?: unknown[] } | undefined>
  /** What a module gives instead of `error`: esbuild would show where in our code it comes from. */
  fail(error: unknown): { errors: { text: string }[] }
  /** Reads all of the app again, with other plugins, and writes nothing. */
  read(plugins: Plugin[]): Promise<Metafile>
}

export function hostOf(build: Build): Host {
  const { config } = build
  const mine = ({ name }: Plugin) => name !== 'bloddie'
  if (config) {
    const { plugins = [], format, publicPath, target } = config
    return {
      bun: true, serves: !config.entrypoints, root: process.cwd(), publicPath: publicPath || undefined, modules: !format || format === 'esm', quiet: false, others: plugins.filter(mine), stdin: undefined,
      isServer: (side) => side === 'server' && /^(bun|node)$/.test(target ?? ''),
      async find({ importer, resolveDir, kind, namespace }, path) {
        const from = resolveDir || dirname(importer)
        try {
          return await build.resolve(path, { importer, resolveDir: from, kind, namespace })
        } catch {
          // Before 1.5 it is there, but only throws.
          return { path: Bun.resolveSync(path, from) }
        }
      },
      fail(error) {
        throw error
      },
      async read(plugins) {
        const { outdir: _, compile: __, ...rest } = config as Config & { compile?: unknown }
        return (await Bun.build({ ...rest, plugins, metafile: true, splitting: false, minify: false, sourcemap: 'none' })).metafile!
      },
    }
  }
  const options = build.initialOptions
  const { absWorkingDir = process.cwd(), format, logLevel = '', platform, plugins = [], publicPath, stdin } = options
  return {
    bun: false, serves: false, root: absWorkingDir, publicPath: publicPath || undefined, modules: format === 'esm', quiet: /^(silent|error|warning)$/.test(logLevel), others: plugins.filter(mine), stdin: stdin?.contents,
    isServer: () => platform === 'node',
    async find({ importer, resolveDir, kind, namespace }, path) {
      const found = await build.resolve(path, { importer, resolveDir, kind, namespace })
      return found.external ? undefined : found
    },
    fail: (error) => ({ errors: [{ text: (error as Error).message }] }),
    read: async (plugins) => (await build.esbuild.build({ ...options, plugins, write: false, metafile: true, logLevel: 'silent', splitting: false, minify: false, sourcemap: false })).metafile!,
  }
}

/** Writes over what Bun has written. */
export async function rewrite(outputs: Output[], at: number, text: string, folder: string | undefined) {
  const { path, type } = outputs[at]!
  if (folder) await Bun.write(path, text)
  const { kind, hash, loader } = outputs[at] as Output & Record<string, unknown>
  outputs[at] = Object.assign(new Blob([text], { type }), { path, kind, hash, loader, sourcemap: null })
}
