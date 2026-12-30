/** What a page says when nothing can play its animation. */
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { build } from 'vite'
import { serve } from '../../core/test/serve.ts'
import { watch } from '../../core/test/page.ts'
import { frameworks } from './apps.ts'
import { configOf, page as pageWith, write } from './setup.ts'

const compiled = `import second from './orbit.json?bloddie&render=raster'`
const mistakes: [what: string, sources: string, says: RegExp][] = [
  ['a URL where the plugin is, without the engine', `export const sources = { first: '/line.json' }, size = {}`, /No player for \/line\.json\. .*import 'bloddie\/element'/],
  ['a file whose import lacks the query', `import first from './line.json'\nexport const sources = { first }, size = {}`, /Add "\?bloddie" to its import/],
]

for (const [name, { file, app, client }] of Object.entries(frameworks)) {
  test(`${name}: mistakes are told, with what to write`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'the same everywhere')
    test.setTimeout(60_000)
    const make = async (at: string, sources: string) => {
      const root = fileURLToPath(new URL(`.site/${at}-${name}/`, import.meta.url))
      write(root, { 'index.html': pageWith(''), [file]: app, 'client.js': client, 'sources.js': sources })
      await build(await configOf(name, 'compiled', root))
      return `${root}dist/`
    }
    for (const [i, [what, sources, says]] of mistakes.entries()) {
      const host = await serve(await make(`mistake${i}`, sources))
      const { wrong } = watch(page)
      await page.goto(`${host.url}index.html`)
      await expect.poll(() => wrong.join('\n'), what).toMatch(says)
      host.close()
    }
    const mixed = await serve(await make('both', `import 'bloddie/element'\n${compiled}\nexport const sources = { first: second }, size = {}`))
    await page.goto(mixed.url)
    await expect.poll(() => page.evaluate(() => !!document.querySelector('bloddie-player')?.player?.info)).toBe(true)
    mixed.close()
  })
}
