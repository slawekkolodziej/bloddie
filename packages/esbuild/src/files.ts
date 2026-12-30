/** Files that the plugin adds to the output, as modules: neither bundler lets a plugin do that itself, but both know how to name them. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { Build } from './host.ts'
import { asset } from '../../core/src/asset.ts'

/** What starts an import of them, in the code and the pages that the plugin writes. */
const FILE = 'bloddie:file/'
const SPACE = 'bloddie-file'
const WORKER = /^(riv-)?worker\.js$/

export type Files = ReturnType<typeof files>

export function files(player: string) {
  const all = new Map<string, Uint8Array | string>()
  const add = (name: string, data: Uint8Array | string) => {
    const id = `${createHash('sha256').update(data).digest('hex').slice(0, 16)}/${name}`
    all.set(id, data)
    return FILE + id
  }

  /** Neither knows files by `new URL('./fonts.js', import.meta.url)`. So the page tells the worker where they are, behind the `#` of its URL. */
  function worker(name: string) {
    const names: string[] = []
    const code = pointed(readFileSync(`${player}${name}`, 'utf8'), (name) => `new URL(bloddieFiles[${(names.includes(name) ? names.indexOf(name) : names.push(name) - 1)}])`)
    // If the player comes from another origin, only the module knows, and else both.
    return { code: `const bloddieFiles=(self.location.hash||import.meta.url).split("#")[1].split("%20");${code}`, names }
  }

  /** A file of the player, as `add`. */
  const part = (name: string) => add(basename(name), WORKER.test(name) ? worker(name).code : readFileSync(player + name))

  return {
    add, part,
    addFile: (path: string) => add(basename(path), asset(path)),
    /** The module of a player that looks for files next to itself. `base`: what URLs of files in it are relative to. */
    whole(path: string, base: string) {
      const used: string[] = []
      const file = (name: string) => {
        const id = part(name)
        return `file${used.includes(id) ? used.indexOf(id) : used.push(id) - 1}`
      }
      const code = pointed(readFileSync(path, 'utf8'), (name) => (/\.js$/.test(name) ? `bloddieWorker(${[name, ...(WORKER.test(name) ? worker(name).names : [])].map(file)})` : `new URL(${file(name)},${base})`))
      const start = `const bloddieWorker=(...files)=>{const [it,...all]=files.map((file)=>new URL(file,${base}).href),url=it+"#"+all.join(" ");return new URL(url).origin===location.origin?url:URL.createObjectURL(new Blob(["import "+JSON.stringify(url)],{type:"text/javascript"}))}\n`
      return used.map((id, i) => `import file${i} from ${JSON.stringify(id)}\n`).join('') + start + code
    },
    setup(build: Build) {
      build.onResolve({ filter: /^bloddie:file\// }, ({ path }) => ({ path: path.slice(FILE.length), namespace: SPACE }))
      build.onLoad({ filter: /./, namespace: SPACE }, ({ path }) => ({ contents: all.get(path)!, loader: 'file' }))
    },
  }
}

/**
 * Puts something else into a module of the player where it looks for a file next to itself, and it finds none without
 * that: in some formats a script cannot know where it is.
 */
export const pointed = (code: string, url: (name: string) => string = () => '""') => code.replace(/new URL\(\s*["'`]\.\/([\w./-]+)(?:\?no-inline)?["'`],\s*import\.meta\.url\)|import\.meta\.url/g, (_, name) => (name ? url(name) : '""'))
