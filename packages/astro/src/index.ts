/**
 * The integration for Astro. `<Bloddie src={hero}>` writes an animation that the player plays. In a build, when all
 * pages are done and all scripts are known, those that can are turned into elements that only CSS moves.
 */
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AstroConfig, AstroIntegration } from 'astro'
import { choices, type BloddieOptions, type Choices } from '../../core/src/choice.ts'
import { isOpen } from '../../core/src/pages.ts'
import { isRivFile } from '../../core/src/attributes.ts'
import { autoImport, compiledImport, follow, rivImport, slashes } from '../../core/src/scripts.ts'
import { APP, appIn, ELEMENT, graph, imports, playerFolder, RIV_APP } from '../../core/src/vite.ts'
import type { Backend } from '../../core/src/elements.ts'
import { finish, type Site } from './finish.ts'
import { SOURCE } from './source.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

const element = slashes(fileURLToPath(new URL('./element.js', import.meta.url)))
const own = slashes(fileURLToPath(new URL('.', import.meta.url)))
const WHERE = 'virtual:bloddie/where'
/** Starts the player for compiled imports of pages on demand. */
const COMPONENT = 'virtual:bloddie/component'
/** The same for .riv files, also in development. */
const RIV_COMPONENT = 'virtual:bloddie/component-riv'

/** Code as it is before and after Vite has put its last touches on it. */
const plain = (code: string) => code.replace(/\/\*[^]*?\*\/|\s/g, '')

export default function bloddie(given: BloddieOptions = {}): AstroIntegration {
  const options = { ...given }
  const player = slashes(playerFolder())
  let config: AstroConfig
  let building = false
  let root = ''
  let warn = console.warn
  let say = console.info
  /** Tells what the scripts of a page say, by its HTML. */
  let said: Site['said'] = () => {
    throw new Error('The scripts are not built')
  }
  /** The script that starts the player for compiled imports, if it is one alone. */
  let app: string | undefined
  /** The one that starts the engine, for islands. */
  let live: string | undefined
  let rivApp: string | undefined
  /** Imports that finished pages can have compiled. */
  const others = new Set<string>()
  /** Whether one of the pages imports a compiled file, and not only their scripts. */
  let onServer = false
  /** Whether pages use `optimize()`: then one player for everything stands for the others, as they can meet on a page. */
  let optimizes = false
  /** The same for .riv files. */
  let rivOnServer = false
  const told: Parameters<Choices['tell']>[] = []
  const all = choices(options, () => ({ root, cache: fileURLToPath(new URL('bloddie', config.cacheDir)), call: 'bloddie', warn: (text) => warn(text), say: (text) => say(text) }))

  return {
    name: 'bloddie',
    hooks: {
      'astro:config:setup'({ command, updateConfig, addMiddleware, config: { build } }) {
        // `import.meta.env.PROD` also follows NODE_ENV.
        building = command === 'build'
        // A worker is a bundle of its own, with other names: without this, its files would be there twice.
        const output = { assetFileNames: `${build.assets}/[name].[hash][extname]` }
        updateConfig({
          vite: {
            worker: { rollupOptions: { output } },
            ssr: { noExternal: ['bloddie'] },
            plugins: [
              {
                name: 'bloddie:optimize',
                enforce: 'pre',
                resolveId(id, importer) {
                  const { consumer, resolve } = this.environment.config
                  if (id === 'bloddie/optimize' && consumer === 'server') {
                    optimizes = true
                    // It finds its files and threads next to it, but Workers have no such place.
                    return resolve.conditions.includes('workerd') ? undefined : { id, external: true }
                  }
                  if (consumer === 'client' && optimizes && (id === element || id === ELEMENT || id === 'bloddie/element' || (id === './element.js' && importer?.startsWith(own)))) return `${player}optimized.js`
                },
              },
              imports({
                // What becomes of most is only known at the end.
                choices: { ...all, tell: (...it) => told.push(it) }, element, player,
                // Finished pages are not known there, so nobody can say what shares one.
                plain: true,
                heard(path, query, server) {
                  // Once the pages are finished it is too late to choose a player that can play these, too.
                  if (server && !isRivFile(path) && options.render !== 'engine' && !/(^|&)render=/.test(query)) others.add(path)
                  onServer ||= server && !!compiledImport(`${path}?${query}`)
                  rivOnServer ||= server && !!rivImport(`${path}?${query}`)
                  return server ? `it[Symbol.for(${JSON.stringify(SOURCE.description)})] = ${JSON.stringify({ file: path.slice(root.length).replace(/^\//, ''), query })}` : ''
                },
              }),
              {
                name: 'bloddie:scripts',
                resolveId: (id) => ([WHERE, COMPONENT, RIV_COMPONENT].includes(id) ? `\0${id}` : undefined),
                load(id) {
                  if (id === `\0${WHERE}`) return `export const folder = ${JSON.stringify(fileURLToPath(config.publicDir))}, base = ${JSON.stringify(config.base)}, building = ${building}`
                  // Astro builds the script whether a page on demand needs it or not.
                  if (id === `\0${RIV_COMPONENT}`) return rivOnServer || !building ? `import ${JSON.stringify(RIV_APP)}` : 'export {}'
                  if (id === `\0${COMPONENT}`) {
                    if (!onServer) return 'export {}'
                    if (optimizes) return `import 'bloddie/optimized'`
                    // On demand, only the finished DOM tells us whether an original also brings the shared worker.
                    return `if (![...document.querySelectorAll('bloddie-player[src]:not([data-css])')].some(tag => !/\\.bin([?#]|$)|^data:application\\/octet-stream/.test(tag.getAttribute('src')))) import(${JSON.stringify(APP)})`
                  }
                },
                async moduleParsed({ id }) {
                  if (this.environment.name !== 'client') return
                  // Its pages may need the engine, and only they bring it.
                  if (all.auto.free && autoImport(id)) this.emitFile({ type: 'chunk', id: element, name: 'bloddie-engine' })
                  if (id !== `\0${APP}`) return
                  // Astro has made the pages' own side by now.
                  for (const path of others) if ((await all.compile(path)).film) all.share(path, all.render as Backend, {}, true)
                  // For components and scripts, so that a page with both does not get it twice.
                  if (others.size) this.emitFile({ type: 'chunk', id: APP, name: 'bloddie' })
                },
                generateBundle(_, bundle) {
                  if (this.environment.name !== 'client') return
                  app = appIn(bundle)
                  live = Object.values(bundle).find((it) => it.type === 'chunk' && it.facadeModuleId === element)?.fileName
                  rivApp = appIn(bundle, RIV_APP)
                  // Later nobody knows them any more.
                  const known = new Map([...this.getModuleIds()].map((id) => [id, this.getModuleInfo(id)!]))
                  const modules = graph({ getModuleInfo: (id) => known.get(id) ?? null }, root, [own, player], all.auto.free)
                  // Vite takes out what would only bring styles.
                  const starts = Object.values(bundle).flatMap((it) => (it.type === 'chunk' ? [{ file: basename(it.fileName), code: plain(it.code).replace(/^(import"[^"]*";)+/, ''), ids: [it.facadeModuleId ?? [], it.moduleIds].flat() }] : []))
                  said = (html) => {
                    // Astro writes small ones into the page.
                    const written = plain(html)
                    const found = starts.filter(({ file, code }) => html.includes(file) || (code && written.includes(code)))
                    // Their modules tell more than what is left of them.
                    const rest = html.replace(/(<script\b[^>]*>)([^]*?)(?=<\/script>)/gi, (whole, tag: string, text: string) => (text && found.some(({ code }) => code === plain(text)) ? tag : whole))
                    return { scripts: follow(found.flatMap(({ ids }) => ids), modules), rest }
                  }
                },
              },
            ],
          },
        })
        if (!building) addMiddleware({ order: 'pre', entrypoint: new URL('./check.js', import.meta.url) })
      },

      'astro:config:done'({ config: done, logger }) {
        config = done
        // Only finished pages can tell what they need. With an adapter a server may make some.
        all.auto.free &&= building && !done.adapter
        root = slashes(fileURLToPath(done.root))
        warn = (text) => logger.warn(text)
        say = (text) => logger.info(text)
        if (done.security.csp && options.css !== false) {
          options.css = false
          logger.info('Animations don\'t become CSS by themselves here, because the Content-Security-Policy of Astro blocks their styles.')
        }
      },

      async 'astro:build:done'({ dir, logger }) {
        const seen = await finish({ config, root, folder: fileURLToPath(dir), player, app, live, rivApp, said, choices: all, warn })
        for (const [path, it, no, ...more] of told) {
          if (!isOpen(no)) all.tell(path, it, no, ...more)
          else if (!seen.has(path)) all.tell(path, it, 'no prerendered page uses it. For islands and pages on demand, add "&render=css" to the import')
        }
        const lines = all.report('end')
        if (lines.length) logger.info(['Animations:', ...lines].join('\n  '))
        // Astro ends the process when it is done, so there is no later.
        await all.save()
      },
    },
  }
}
