/** What only Astro has. What it shares with the other adapters is in packages/core/test. */
import { spawn } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import node from '@astrojs/node'
import react from '@astrojs/react'
import { expect, test } from '@playwright/test'
import { build, dev, type AstroInlineConfig } from 'astro'
import { listen, site } from '../../core/test/adapters.ts'
import { kinds, middle, watch } from '../../core/test/page.ts'
import { serve } from '../../core/test/serve.ts'

process.env.ASTRO_TELEMETRY_DISABLED = '1'
// Each of them builds a site.
test.describe.configure({ mode: 'default', timeout: 60_000 })

const page = (front: string, body: string, head = '') => `---
import Bloddie from 'bloddie/astro/Bloddie.astro'
${front}
---
<html><head><meta charset="utf-8"><title>test</title>${head}</head><body>
${body}
</body></html>`

const play = 'autoplay loop style="width:200px"'

/** `pages`: by their names. `public/pub.json` is there, too. */
async function make(name: string, pages: Record<string, string>, more: AstroInlineConfig = {}, files: Record<string, string> = {}) {
  const project = `${test.info().project.name}-${name}`
  const { root, write } = site('astro', project, 'src/anim/')
  write('public/pub.json', readFileSync(join(root, 'src/anim/line.json'), 'utf8'))
  for (const [page, text] of Object.entries(pages)) write(`src/pages/${page}.astro`, text)
  for (const [file, text] of Object.entries(files)) write(file, text)
  const { default: bloddie } = await import('bloddie/astro')
  return { root, config: { root, configFile: false, build: { format: 'file' }, integrations: [bloddie(), react()], devToolbar: { enabled: false }, ...more } as AstroInlineConfig }
}

async function built(name: string, pages: Record<string, string>, more?: AstroInlineConfig, other?: Record<string, string>) {
  const { root, config } = await make(name, pages, more, other)
  const [, said] = await listen(() => build(config))
  return { root, said, files: readdirSync(`${root}dist`, { recursive: true, encoding: 'utf8' }), read: (file: string) => readFileSync(join(root, 'dist', file), 'utf8') }
}

/** What Astro has built for a server, while it runs. */
async function running(root: string, run: (url: string) => Promise<void>) {
  const server = spawn(process.execPath, [`${root}dist/server/entry.mjs`], { env: { ...process.env, HOST: '127.0.0.1', PORT: '0' }, stdio: 'pipe' })
  try {
    await run(await new Promise<string>((done, fail) => {
      let said = ''
      const hear = (data: Buffer) => { said += data; const found = /http:\/\/127\.0\.0\.1:\d+/.exec(said); if (found) done(found[0]) }
      server.stdout.on('data', hear); server.stderr.on('data', hear); server.on('exit', () => fail(new Error(said)))
    }))
  } finally {
    server.kill()
  }
}

const wrong: Record<string, [front: string, body: string, says: RegExp[]]> = {
  'a plain tag with a path': ['', `<bloddie-player src="../anim/orbit.json" autoplay loop></bloddie-player>`, [/index/, /<bloddie-player src="..\/anim\/orbit.json"/, /import orbit from '..\/anim\/orbit.json\?bloddie'/, /<Bloddie src=\{orbit\} autoplay loop \/>/]],
  'a component with a path': ['', `<Bloddie src="../anim/orbit.json" autoplay loop />`, [/<Bloddie src="..\/anim\/orbit.json"> on the page \/:/, /import orbit from '..\/anim\/orbit.json\?bloddie'/, /<Bloddie src=\{orbit\} autoplay loop \/>/]],
  'an import without its query': [`import orbit from '../anim/orbit.json'`, `<Bloddie src={orbit} />`, [/Add "\?bloddie" to the import/]],
  'a segment that the CSS does not have': [`import orbit from '../anim/orbit.json?bloddie&render=css'`, `<Bloddie src={orbit} autoplay loop segment="3,9" />`, [/import orbit from '\/src\/anim\/orbit.json\?bloddie&render=css&segment=3,9'/]],
  'CSS on the component': [`import orbit from '../anim/orbit.json?bloddie'`, `<Bloddie src={orbit} autoplay loop render="css" />`, [/import orbit from '\/src\/anim\/orbit.json\?bloddie&render=css'/]],
  'CSS that a script listens to': [`import orbit from '../anim/orbit.json?bloddie&render=css'`, `<Bloddie src={orbit} loop onclick="go()" />`, [/it has an event handler/]],
}
for (const [what, [front, body, says]] of Object.entries(wrong)) {
  test(`${what} stops the build and the page in development, and says what to write`, async ({ browserName }) => {
    test.skip(browserName !== 'chromium', 'needs no browser')
    const { config } = await make(`wrong-${Object.keys(wrong).indexOf(what)}`, { index: page(front, body) })
    const error = await listen(() => build(config)).then(() => new Error('it was built'), (error: Error) => error)
    for (const text of says) expect(error.message).toMatch(text)
    const [server] = await listen(() => dev({ ...config, logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, vite: { server: { watch: { ignored: () => true }, hmr: false } } }))
    // The page itself only gets it through the socket for hot reloads, as an overlay.
    const [response, said] = await listen(() => fetch(`http://127.0.0.1:${(server.address as AddressInfo).port}/`))
    expect(response.status).toBe(500)
    for (const text of says.filter((it) => !/index/.test(it.source))) expect(said).toMatch(text)
    await server.stop()
  })
}

test('CSS without autoplay is a picture that needs no script', async ({ page: tab }) => {
  const { root } = await built('stands', { index: page(`import orbit from '../anim/orbit.json?bloddie&render=css'`, `<Bloddie id="orbit" src={orbit} loop autoplay={false} style="width:200px" />`) })
  const host = await serve(`${root}dist`)
  const { wrong, asked } = watch(tab)
  await tab.goto(host.url)
  expect(await kinds(tab)).toEqual([['orbit', 'css']])
  // There are none before the first frames: until then the browser does not know that it is in view.
  await expect.poll(() => tab.evaluate(() => [...new Set(document.getAnimations().filter((it) => (it as CSSAnimation).animationName !== 'bloddie-seen').map((it) => it.playState))])).toEqual(['paused'])
  expect(asked.filter((url) => /\.(js|wasm)$/.test(url))).toEqual([])
  expect(wrong).toEqual([])
  host.close()
})

test('a build is one whatever NODE_ENV says', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'needs no browser')
  const { NODE_ENV } = process.env
  process.env.NODE_ENV = 'development'
  try {
    const { read } = await built('env', { index: page(`import line from '../anim/line.json?bloddie'`, `<Bloddie src={line} ${play} />`) })
    expect(read('index.html')).toMatch(/src="[^"]*\.bin"/)
  } finally {
    if (NODE_ENV === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = NODE_ENV
  }
})

test('a URL stays what it is, and gets the player', async ({ page: tab }) => {
  const { root, said, files } = await built('public', {
    index: page('', `<Bloddie id="component" src="/pub.json" ${play} /><Bloddie id="other" src="https://example.com/none.json" ${play} />`),
    plain: page('', `<bloddie-player src="/pub.json" ${play}></bloddie-player>`),
    relative: page('', `<bloddie-player id="near" src="pub.json" ${play}></bloddie-player><script>import 'bloddie/element'</script>`),
  })
  const host = await serve(`${root}dist`)
  await tab.route('https://example.com/**', (route) => route.abort())
  await tab.goto(host.url)
  await expect.poll(async () => (await kinds(tab))[0]).toEqual(['component', 'engine'])
  await tab.goto(`${host.url}relative`)
  await expect.poll(() => kinds(tab)).toEqual([['near', 'engine']])
  expect(files.filter((file) => /engine/.test(file))).toHaveLength(1)
  // Only there does no script start it.
  expect(said).toContain('plain.html has a <bloddie-player> but no script that starts it')
  expect(said).not.toContain('relative.html has')
  host.close()
})

test('with a base and the first animation urgent, all URLs are right and each file is there once', async ({ page: tab }) => {
  const { root, files, read } = await built('base', { index: page(`import line from '../anim/line.json?bloddie'\nimport orbit from '../anim/orbit.json?bloddie'`, `<Bloddie id="line" src={line} priority ${play} /><Bloddie id="orbit" src={orbit} ${play} />`) }, { base: '/docs' })
  expect(files.filter((file) => /engine/.test(file))).toHaveLength(1)
  expect(files.filter((file) => /line.*bin/.test(file))).toHaveLength(1)
  expect(read('index.html')).not.toMatch(/data-bloddie-file|<!--/)
  const host = await serve(`${root}dist`)
  const { wrong, asked } = watch(tab)
  // The host has them at its root.
  await tab.route(/\/docs\//, async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace('/docs/', '/') }) }))
  await tab.goto(`${host.url}docs/index.html`)
  await expect.poll(() => kinds(tab)).toEqual([['line', 'compiled'], ['orbit', 'css']])
  expect(wrong).toEqual([])
  expect(asked.filter((url) => /wasm/.test(url)).map((url) => url.replace(/.*\/|\..*/g, ''))).toEqual(['lines'])
  host.close()
})

test('from page to page without a new start, animations go on where they can', async ({ page: tab }) => {
  const front = `import { ClientRouter } from 'astro:transitions'\nimport line from '../anim/line.json?bloddie'\nimport orbit from '../anim/orbit.json?bloddie'`
  const links = '<a href="/">css</a> <a href="/one">one</a> <a href="/two">two</a>'
  const { root } = await built('router', {
    index: page(front, `${links}<Bloddie id="orbit" src={orbit} ${play} />`, '<ClientRouter />'),
    one: page(front, `${links}<Bloddie id="kept" src={line} priority transition:persist="line" ${play} />`, '<ClientRouter />'),
    two: page(front, `${links}<h1>two</h1><Bloddie id="kept" src={line} priority transition:persist="line" ${play} /><Bloddie id="orbit" src={orbit} ${play} />`, '<ClientRouter />'),
  })
  const host = await serve(`${root}dist`)
  const { wrong, wasm, asked } = watch(tab)
  await tab.goto(host.url)
  await tab.evaluate(() => ((window as any).same = true))
  await expect.poll(() => kinds(tab)).toEqual([['orbit', 'css']])
  expect(wasm()).toEqual([])
  await tab.getByText('one', { exact: true }).click()
  await expect.poll(() => kinds(tab)).toEqual([['kept', 'compiled']])
  await tab.evaluate(() => ((window as any).player = document.querySelector('bloddie-player')!.player))
  await tab.getByRole('link', { name: 'two' }).click()
  await expect.poll(() => kinds(tab)).toEqual([['kept', 'compiled'], ['orbit', 'css']])
  expect(await tab.evaluate(() => [(window as any).same, document.querySelector('bloddie-player')!.player === (window as any).player])).toEqual([true, true])
  const moves = () => tab.evaluate(() => new Promise<number>((done) => { const off = (window as any).player.on('frame', (frame: number) => (off(), done(frame))) }))
  const before = await moves()
  await expect.poll(moves).not.toBe(before)
  await tab.getByText('css', { exact: true }).click()
  await expect.poll(() => kinds(tab)).toEqual([['orbit', 'css']])
  await tab.getByText('one', { exact: true }).click()
  await expect.poll(() => kinds(tab)).toEqual([['kept', 'compiled']])
  expect(new Set(wasm()).size).toBe(1)
  expect(asked.filter((url) => /engine/.test(url))).toEqual([])
  expect(wrong).toEqual([])
  host.close()
})

const component = (file: string, id: string, query = '&render=raster') => `import { useState } from 'react'
import { Bloddie } from 'bloddie/react'
import animation from './anim/${file}.json?bloddie${query}'

export default function Hero() {
  const [count, setCount] = useState(0)
  return <><Bloddie src={animation} id="${id}" autoplay loop style={{ width: 200 }} /><button onClick={() => setCount(count + 1)}>${id} {count}</button></>
}
`
const islands = { 'src/Hero.jsx': component('orbit', 'hero'), 'src/Later.jsx': component('line', 'later') }
const withIslands = page(`import line from '../anim/line.json?bloddie'\nimport Hero from '../Hero.jsx'\nimport Later from '../Later.jsx'`, `<Bloddie id="line" src={line} ${play} /><Hero client:load /><Later client:only="react" />`)

test('islands of React play compiled files, with the same player as components', async ({ page: tab }) => {
  const { root } = await built('react', { index: withIslands, island: page(`import Hero from '../Hero.jsx'`, `<Hero client:visible />`) }, {}, islands)
  const host = await serve(`${root}dist`)
  const { wrong, wasm } = watch(tab)
  await tab.goto(host.url)
  await expect.poll(() => kinds(tab)).toEqual([['line', 'compiled'], ['hero', 'compiled'], ['later', 'compiled']])
  // Orbit needs more than lines.
  expect(new Set(wasm()).size).toBe(1)
  expect(wasm()[0]).toMatch(/drawings/)
  await tab.evaluate(() => ((window as any).before = document.querySelector('#hero')))
  await tab.getByRole('button', { name: 'hero 0' }).click()
  await expect(tab.getByRole('button', { name: 'hero 1' })).toBeVisible()
  expect(await tab.evaluate(() => (window as any).before === document.querySelector('#hero'))).toBe(true)
  // The picture is there without any script.
  expect(readFileSync(`${root}dist/island.html`, 'utf8')).toMatch(/<bloddie-player [^>]*id="hero"[^>]*>\s*<img data-still/)
  await tab.goto(`${host.url}island`)
  await expect.poll(() => kinds(tab)).toEqual([['hero', 'compiled']])
  expect(wrong).toEqual([])
  host.close()
})

test('islands whose imports do not say what plays them get what their page needs', async ({ page: tab }) => {
  // As the README has it.
  const plain = { 'src/Hero.jsx': component('orbit', 'hero', ''), 'src/Later.jsx': component('line', 'later', '') }
  const only = `import Later from '../Later.jsx'`
  const live = [`import line from '../anim/line.json?bloddie'`, `<Bloddie id="line" src={line} render="engine" ${play} />`]
  const pages: Record<string, [text: string, becomes: [string, string][]]> = {
    index: [withIslands, [['line', 'compiled'], ['hero', 'compiled'], ['later', 'compiled']]],
    only: [page(only, '<Later client:only="react" />'), [['later', 'compiled']]],
    live: [page(`${live[0]}\n${only}`, `${live[1]}<Later client:only="react" />`), [['line', 'engine'], ['later', 'engine']]],
  }
  const { root, said } = await built('plain', Object.fromEntries(Object.entries(pages).map(([name, [text]]) => [name, text])), {}, plain)
  expect(said).toMatch(/orbit\.json: compiled for raster/)
  expect(said).toMatch(/line\.json: engine, .*; not compiled: \S*line\.json on the same page needs the engine: you asked for engine/)
  const open = async (folder: string, name: string, becomes: [string, string][]) => {
    const host = await serve(folder)
    const { wrong, wasm } = watch(tab)
    await tab.goto(`${host.url}${name}.html`)
    await expect.poll(() => kinds(tab), name).toEqual(becomes)
    expect(wasm().some((url) => /engine/.test(url)), name).toBe(becomes[0]![1] === 'engine')
    // The framework has it, too.
    await tab.getByRole('button').last().click()
    await expect(tab.getByRole('button').last()).toHaveText('later 1')
    expect(wrong, name).toEqual([])
    host.close()
  }
  for (const [name, [, becomes]] of Object.entries(pages)) await open(`${root}dist`, name, becomes)
  // Where one page turns into another, all have the same player.
  const router = `import { ClientRouter } from 'astro:transitions'`
  const { root: moving } = await built('plain-router', { only: page(`${router}\n${only}`, '<Later client:only="react" />', '<ClientRouter />'), live: page(`${router}\n${live[0]}`, live[1]!, '<ClientRouter />') }, {}, plain)
  await open(`${moving}dist`, 'only', [['later', 'engine']])
})

test('where a server makes pages, islands whose imports do not say what plays them get the engine', async ({ page: tab }) => {
  const { root } = await built('plain-server', { index: page(`import Later from '../Later.jsx'`, '<Later client:load />') }, { output: 'server', adapter: node({ mode: 'standalone' }) }, { 'src/Later.jsx': component('line', 'later', '') })
  await running(root, async (url) => {
    const { wrong } = watch(tab)
    await tab.goto(url)
    await expect.poll(() => kinds(tab)).toEqual([['later', 'engine']])
    expect(wrong).toEqual([])
  })
})

test('a component gets all it needs from the player that a script brings', async ({ page: tab }) => {
  const script = `import { markup } from 'bloddie/markup'\nimport line from '../anim/line.json?bloddie&render=raster'\ndocument.querySelector('#here').innerHTML = markup(line, { id: 'line', autoplay: true, loop: true })`
  const { root } = await built('script', { index: page(`import blur from '../anim/blur.json?bloddie'`, `<Bloddie id="blur" src={blur} render="raster" ${play} /><div id="here" style="width:200px"></div><script>${script}</script>`) })
  const host = await serve(`${root}dist`)
  const { wrong, wasm } = watch(tab)
  await tab.goto(host.url)
  await expect.poll(() => kinds(tab)).toEqual([['blur', 'compiled'], ['line', 'compiled']])
  expect(wasm().map((url) => url.replace(/.*\/|\..*/g, ''))).toEqual(['all'])
  expect(wrong).toEqual([])
  host.close()
})

test('in development the engine plays islands, too', async ({ page: tab }) => {
  const { config } = await make('react-dev', { index: withIslands }, {}, islands)
  const [server] = await listen(() => dev({ ...config, logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, vite: { server: { watch: { ignored: () => true }, hmr: false, ws: false } } }))
  const { wrong } = watch(tab)
  await tab.goto(`http://127.0.0.1:${(server.address as AddressInfo).port}/`)
  await expect.poll(() => kinds(tab), { timeout: 20_000 }).toEqual([['line', 'engine'], ['hero', 'engine'], ['later', 'engine']])
  expect(wrong).toEqual([])
  await server.stop()
})

test('a page whose component needs the engine and whose island does not is not built', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'needs no browser')
  const { config } = await make('react-both', { index: withIslands.replace('id="line"', 'id="line" theme="dark"') }, {}, islands)
  await expect(listen(() => build(config))).rejects.toThrow(/A page can only have one player\. .*with "render=raster", but the animations in the HTML .*: it has no theme "dark"/)
})

test('a page made on demand that changes colors gets a player for it', async ({ page: tab }) => {
  const { root } = await built('server-colors', {
    index: page(`import inked from '../anim/inked.json?bloddie&render=raster'\nexport const prerender = false`, `<Bloddie id="inked" src={inked} ${play} /><script is:inline>document.addEventListener('ready', ({ target }) => target.player.setSlot('ink', { k: [0, 0.5, 0.2] }), true)</script>`),
  }, { output: 'server', adapter: node({ mode: 'standalone' }) })
  await running(root, async (url) => {
    const { wrong, wasm } = watch(tab)
    await tab.goto(url)
    await expect.poll(() => kinds(tab)).toEqual([['inked', 'compiled']])
    expect(wasm().join()).toMatch(/lines-slots/)
    await expect.poll(() => middle(tab, '#inked')).toEqual([0, 128, 51])
    expect(wrong).toEqual([])
  })
})

test('a page made on demand has the player, or CSS if the import asks for it', async ({ page: tab }) => {
  const front = `import line from '../anim/line.json?bloddie'\nimport css from '../anim/orbit.json?bloddie&render=css'\nimport orbit from '../anim/orbit.json?bloddie'\nexport const prerender = false\nconst id = Astro.url.searchParams.get('id')`
  const { root, said, files } = await built('server', {
    index: page(front, `<Bloddie id={id} src={line} priority ${play} /><Bloddie id="css" src={css} ${play} /><Bloddie id="orbit" src={orbit} ${play} />`),
    only: page(front, `<Bloddie id="css" src={css} ${play} />`),
    island: page(`import Later from '../Later.astro'`, `<Later server:defer />`),
    compiled: page(`import orbit from '../anim/orbit.json?bloddie&render=raster'\nexport const prerender = false`, `<Bloddie id="orbit" src={orbit} ${play} />`),
    // Nobody knows before what a server puts together.
    both: page(`import orbit from '../anim/orbit.json?bloddie&render=raster'\nimport line from '../anim/line.json?bloddie'\nexport const prerender = false`, `<Bloddie id="orbit" src={orbit} ${play} /><Bloddie id="line" src={line} ${play} />`),
    still: page(`import orbit from '../anim/orbit.json?bloddie'`, `<Bloddie id="orbit" src={orbit} ${play} />`),
  }, { output: 'server', adapter: node({ mode: 'standalone' }) }, { 'src/Later.astro': `---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import line from './anim/line.json?bloddie'
---
<Bloddie id="later" src={line} ${play} />` })
  expect(said).toMatch(/line.json: engine.*not CSS: no prerendered page uses it/)
  expect(files.filter((file) => /client.*engine/.test(file))).toHaveLength(1)
  await running(root, async (url) => {
    const { wrong, wasm } = watch(tab)
    await tab.goto(`${url}/only`)
    await expect.poll(() => kinds(tab)).toEqual([['css', 'css']])
    expect(wasm()).toEqual([])
    const html = await (await fetch(`${url}/?id=mine`)).text()
    expect(html).toContain('bloddieEarly={}')
    expect(html).not.toMatch(/data-bloddie|<!--/)
    await tab.goto(`${url}/?id=mine`)
    await expect.poll(() => kinds(tab)).toEqual([['mine', 'engine'], ['css', 'css'], ['orbit', 'engine']])
    expect(new Set(wasm()).size).toBe(1)
    const before = wasm().length
    await tab.goto(`${url}/compiled`)
    await expect.poll(() => kinds(tab)).toEqual([['orbit', 'compiled']])
    expect(wasm().slice(before).join()).toMatch(/^[^,]*drawings[^,]*$/)
    await tab.goto(`${url}/island`)
    await expect.poll(() => kinds(tab)).toEqual([['later', 'engine']])
    expect(wrong).toEqual([])
    // One of them has to stay a picture, and the console says why.
    await tab.goto(`${url}/both`)
    await expect.poll(async () => (await kinds(tab)).map(([, kind]) => kind).sort()).toEqual([expect.stringMatching(/compiled|engine/), 'nothing'])
    await expect.poll(() => wrong.join()).toContain('this one has compiled animations and others that need the engine')
    await expect.poll(() => tab.evaluate(() => [...document.querySelectorAll<HTMLElement>('bloddie-player>img')].map((it) => it.style.visibility).sort())).toEqual(['', 'hidden'])
  })
})

test('with a Content-Security-Policy of Astro everything plays, with a player', async ({ page: tab }) => {
  const { root, said } = await built('policy', { index: page(`import orbit from '../anim/orbit.json?bloddie'`, `<Bloddie id="orbit" src={orbit} priority autoplay loop width={200} height={200} />`) }, { security: { csp: { scriptDirective: { resources: ["'self'", "'wasm-unsafe-eval'"] } } } })
  expect(said).toContain('the Content-Security-Policy of Astro blocks their styles')
  const host = await serve(`${root}dist`)
  const { wrong } = watch(tab)
  await tab.goto(host.url)
  await expect.poll(() => kinds(tab)).toEqual([['orbit', 'compiled']])
  expect(wrong).toEqual([])
  host.close()
})

/** A page whose files come from somewhere else. The first has an image that is not there, so that it needs the engine. */
const LATE = `import { optimize } from 'bloddie/optimize'
import { readFileSync } from 'node:fs'
const how = { autoplay: true, loop: true }
const source = readFileSync(process.env.LATE_FILE!)
const lacking = JSON.parse(source.toString())
lacking.assets = [...(lacking.assets ?? []), { id: 'gone', w: 1, h: 1, u: '', p: 'gone.png' }]
lacking.layers.push({ ty: 2, refId: 'gone', ip: 0, op: 999, st: 0, ks: {} })
const engine = await optimize(Buffer.from(JSON.stringify(lacking)))
const compiled = await optimize(source)
const css = await optimize(source, { attributes: how })`
const LATE_BODY = `<Bloddie id="engine" src={engine} ${play} /><Bloddie id="compiled" src={compiled} ${play} /><Bloddie id="css" src={css} ${play} />`

test('what optimize() gives plays on pages made on demand and before, next to imports, with one player', async ({ page: tab }) => {
  process.env.LATE_FILE = join(import.meta.dirname, '../example/src/orbit.json')
  const imports = `import line from '../anim/line.json?bloddie'\nimport poster from '../anim/poster.json?bloddie&render=raster'\n`
  const others = `<Bloddie id="line" src={line} ${play} /><Bloddie id="poster" src={poster} ${play} />`
  const { root } = await built('optimized', {
    late: page(`export const prerender = false\n${LATE}`, LATE_BODY),
    // Those that a build knows come first, and bring their player first.
    mixed: page(`${imports}export const prerender = false\n${LATE}`, others + LATE_BODY),
    before: page(`${imports}${LATE}`, others + LATE_BODY),
    css: page(`export const prerender = false\n${LATE}`, `<Bloddie id="css" src={css} ${play} />`),
  }, { adapter: node({ mode: 'standalone' }) })
  await running(root, async (url) => {
    for (const [name, ids] of [['late', ['engine', 'compiled']], ['mixed', ['engine', 'compiled', 'line', 'poster']], ['before', ['engine', 'compiled', 'line', 'poster']], ['css', []]] as const) {
      const html = await (await fetch(`${url}/${name}`)).text()
      if (name === 'late') expect(html).toMatch(/<bloddie-player src="data:[^>]*id="compiled"[^>]*><style>[^<]*<\/style><img data-still/)
      const wrong: string[] = []
      const hear = (message: { type(): string; text(): string; location(): { url: string } }) => message.type() === 'error' && !/gone\.png|favicon/.test(message.location().url + message.text()) && wrong.push(message.text())
      tab.on('console', hear)
      await tab.goto(`${url}/${name}`)
      for (const id of ids) await tab.locator(`#${id}`).evaluate((it: any) => customElements.whenDefined('bloddie-player').then(() => new Promise((done) => { const seen = new Set(); it.scrollIntoView(); it.player.on('frame', (frame: number) => seen.add(frame).size > 3 && done(true)) })))
      if (name !== 'before') expect(await tab.locator('#css').evaluate((it) => it.getAnimations({ subtree: true }).length), name).toBeGreaterThan(0)
      expect(wrong, name).toEqual([])
      if (name === 'css') expect(await tab.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => /\.(js|wasm)$/.test(name)).length)).toBe(0)
      tab.off('console', hear)
    }
  })
})

test('results that were stored before play next to imports, when the page brings the player for both first', async ({ page: tab }) => {
  const { optimize } = await import('bloddie/optimize')
  const stored = await optimize(readFileSync(join(import.meta.dirname, '../example/src/orbit.json')))
  const { root } = await built('stored', {
    index: page(`import line from '../anim/line.json?bloddie'\nexport const prerender = false\nconst stored = ${JSON.stringify(stored)}`, `<script>import 'bloddie/optimized'</script><Bloddie id="line" src={line} ${play} /><Bloddie id="stored" src={stored} ${play} />`),
  }, { adapter: node({ mode: 'standalone' }) })
  await running(root, async (url) => {
    const wrong: string[] = []
    tab.on('console', (message) => message.type() === 'error' && !/favicon/.test(message.location().url) && wrong.push(message.text()))
    await tab.goto(url)
    for (const id of ['line', 'stored']) await tab.locator(`#${id}`).evaluate((it: any) => customElements.whenDefined('bloddie-player').then(() => new Promise((done) => { const seen = new Set(); it.scrollIntoView(); it.player.on('frame', (frame: number) => seen.add(frame).size > 3 && done(true)) })))
    expect(wrong).toEqual([])
  })
})
