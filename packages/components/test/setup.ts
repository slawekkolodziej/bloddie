/** Builds each app twice: for a server that writes the page, with all warnings of the framework, and as a page that only has scripts. */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build, type InlineConfig } from 'vite'
import { serve } from '../../core/test/serve.ts'
import { slide } from '../../rive/test/make.ts'
import { cases, frameworks } from './apps.ts'

export interface Made {
  folder: string
  url: string
}

const files = new URL('../../vite/example/', import.meta.url)
export const page = (html: string) => `<!doctype html><html><head><meta charset="utf-8"><title>test</title><style>body{margin:0}</style><script>heard = []</script></head><body><div id="app">${html}</div><script type="module" src="./client.js"></script></body></html>`

/** Writes the files of an app. */
export function write(root: string, all: Record<string, string>) {
  rmSync(root, { recursive: true, force: true })
  mkdirSync(`${root}public`, { recursive: true })
  for (const [name, text] of Object.entries(all)) writeFileSync(root + name, text)
  for (const [name, from] of [['line', 'check'], ['orbit', 'orbit']]) for (const folder of ['', 'public/']) cpSync(new URL(`${from}.json`, files), `${root}${folder}${name}.json`)
  writeFileSync(`${root}small.json`, JSON.stringify({ ...JSON.parse(readFileSync(new URL('orbit.json', files), 'utf8')), w: 200, h: 200 }))
  writeFileSync(`${root}slide.riv`, slide())
  writeFileSync(`${root}wide.riv`, slide(400))
}

export async function configOf(name: string, which: string, root: string): Promise<InlineConfig> {
  const { default: bloddie } = await import('bloddie/vite')
  return { root, configFile: false, logLevel: 'error', cacheDir: `${root}cache`, plugins: [await frameworks[name]!.plugin?.(), !cases[which]!.bare && bloddie()] }
}

export default async function setup() {
  const made: Record<string, Made> = {}
  const ends: (() => unknown)[] = []
  const before = process.env.NODE_ENV
  for (const [name, { file, app, client, server }] of Object.entries(frameworks)) {
    for (const [which, { sources }] of Object.entries(cases)) {
      const root = fileURLToPath(new URL(`.site/${name}-${which}/`, import.meta.url))
      write(root, { 'index.html': page(''), [file]: app, 'client.js': client, 'server.js': server, 'sources.js': sources })
      // Plugins remember what they have built.
      const run = async (mode: string, options: InlineConfig['build']) => build({ ...(await configOf(name, which, root)), mode, build: options! })
      for (const mode of ['production', 'development']) {
        process.env.NODE_ENV = mode
        let html = ''
        if (mode === 'development') {
          await run(mode, { ssr: 'server.js', outDir: 'server', minify: false })
          html = await (await import(`${root}server/server.js`)).html()
          writeFileSync(`${root}index.html`, page(html))
        }
        const outDir = `${root}${mode}/`
        await run(mode, { outDir, minify: mode === 'production' })
        const host = await serve(outDir)
        ends.push(host.close)
        made[`${name} ${which} ${mode === 'production' ? 'scripts' : 'server'}`] = { folder: outDir, url: `${host.url}index.html` }
      }
    }
  }
  if (before === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = before
  process.env.BLODDIE_MADE = JSON.stringify(made)
  return () => ends.forEach((end) => end())
}
