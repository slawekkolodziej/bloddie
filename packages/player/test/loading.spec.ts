import { expect, file, test } from './helpers.ts'

const heart = '/corpus/lottiefiles/shapes/ellipse.json'

test('nothing is requested until the canvas comes near the viewport', async ({ stand, page }) => {
  await stand.open({ real: true })
  const before = stand.requests.length
  await stand.add({ src: heart, autoplay: true }, { top: 5000 })
  await page.waitForTimeout(1500)
  expect(stand.requests.slice(before)).toEqual([])
  expect(page.workers()).toHaveLength(0)
  expect(await stand.stats()).toBeUndefined()

  // 200px below the fold is inside the default margin of 300px.
  const height = page.viewportSize()!.height
  await stand.scroll(5000 - height - 200)
  await expect.poll(() => stand.requests.slice(before)).toEqual(expect.arrayContaining(['/dist/worker.js', heart, '/dist/engine.wasm']))
})

test('a preloaded animation has its first frame ready but does not play', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true }, { top: page.viewportSize()!.height + 100 })
  await stand.waitFor('ready')
  await expect.poll(async () => (await stand.stats()).renders).toBe(1)
  expect(await stand.during(300)).toEqual({ wakeups: 0, renders: 0 })
  expect(await stand.pixel()).toEqual([0, 100, 200, 255])
})

test('the same file on many canvases is downloaded once', async ({ stand }) => {
  await stand.open()
  for (let i = 0; i < 5; i++) await stand.add({ src: '/corpus/lottiefiles/shapes/ellipse.json' }, { top: i * 100 })
  for (let i = 0; i < 5; i++) await stand.waitFor('ready', i)
  expect(stand.requests.filter((path) => path.endsWith('ellipse.json'))).toHaveLength(1)
})

test('takes JSON text, objects and bytes', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ w: 1 }) })
  await stand.add({ src: ` ${JSON.stringify(file({ w: 2 }))}` })
  await page.evaluate((json) => {
    const bytes = new TextEncoder().encode(json)
    for (const src of [bytes, bytes.buffer]) {
      const canvas = document.body.appendChild(document.createElement('canvas'))
      const player = new window.bloddie.Player(canvas, { src })
      const index = window.players.push(player) - 1
      player.on('ready', (info) => window.events.push([index, 'ready', info]))
    }
  }, JSON.stringify(file({ w: 3 })))
  expect((await stand.waitFor('ready', 0)).width).toBe(1)
  expect((await stand.waitFor('ready', 1)).width).toBe(2)
  // The same buffer twice: it is copied, not taken away from the caller.
  expect((await stand.waitFor('ready', 2)).width).toBe(3)
  expect((await stand.waitFor('ready', 3)).width).toBe(3)
})

test('decodes images, also embedded ones, and skips broken ones', async ({ stand, page }) => {
  await stand.open()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 400
    const context = canvas.getContext('2d')!
    context.fillStyle = 'rgb(9,8,7)'
    context.fillRect(0, 0, 400, 400)
    return canvas.toDataURL()
  })
  await stand.add({ src: file({ assets: [{ w: 100, h: 100, u: '', p: png }, { w: 1, h: 1, u: 'images/', p: 'missing.png' }] }) })
  const info = await stand.waitFor('ready')
  expect(info.warnings).toEqual([expect.stringContaining('Image 1 was skipped')])
  await expect.poll(() => stand.pixel()).toEqual([0, 8, 7, 255])
})

test('large images are made smaller when they would fill the memory together', async ({ stand, page }) => {
  await stand.open({ real: true })
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4000
    const context = canvas.getContext('2d')!
    context.fillStyle = 'rgb(9,8,7)'
    context.fillRect(0, 0, 4000, 4000)
    return canvas.toDataURL()
  })
  const assets = Array.from({ length: 4 }, (_, i) => ({ id: `${i}`, w: 4000, h: 4000, u: '', p: png, e: 1 }))
  const still = (k: unknown) => ({ a: 0, k })
  const ks = { o: still(100), r: still(0), p: still([0, 0, 0]), a: still([0, 0, 0]), s: still([2.5, 2.5, 100]) }
  await stand.add({ src: file({ assets, layers: [{ ty: 2, refId: '3', ip: 0, op: 100, st: 0, ks }] }) })
  expect((await stand.waitFor('ready')).warnings).toEqual([])
  // Shown as large as before: it fills the canvas up to its corners.
  await expect.poll(() => stand.pixel(0, 0.98, 0.98)).toEqual([9, 8, 7, 255])
  // 244 MB of pixels.
  expect((await stand.stats()).memory).toBeLessThan(150e6)
})

test('commands given before loading are not lost', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file() }, { top: 3000 })
  await page.evaluate(() => window.players[0]!.seek(42))
  await stand.scroll(3000)
  await expect.poll(() => stand.frame()).toBe(42)
})

test('options that are left out come from the file', async ({ stand }) => {
  await stand.open()
  const src = file({ op: 30, fake: { settings: [1, 0, -2, 1] } })
  await stand.add({ src })
  await stand.add({ src, autoplay: false, loop: false, speed: 1 })
  const { settings } = await stand.waitFor('ready')
  expect(settings).toEqual({ autoplay: true, loop: true, speed: 2, direction: -1, bounce: true, stateMachine: false })
  await stand.waitFor('ready', 1)
  await expect.poll(() => stand.stats()).toMatchObject({ loaded: 2, playing: 1 })
})

test('importing on a server does nothing and does not fail', async () => {
  const [index, element] = ['../dist/index.js', '../dist/element.js']
  expect(Object.keys(await import(index)).sort()).toEqual(['Player', 'configure', 'stats'])
  expect(Object.keys(await import(element))).toEqual(['BloddiePlayer'])
})

test('works under a strict Content-Security-Policy', async ({ stand, page }) => {
  const violations: string[] = []
  page.on('console', (message) => /Content.Security.Policy/i.test(message.text()) && violations.push(message.text()))
  await page.goto('/page?strict')
  // page.evaluate is exempt from the policy, what it starts is not.
  await page.evaluate(async () => {
    const url = '/dist/index.js'
    window.bloddie = await import(url)
    window.players = []
    window.events = []
    window.bloddie.configure({ workerUrl: '/fake/worker.js?strict' })
  })
  await stand.add({ src: file(), autoplay: true })
  await stand.waitFor('ready')
  expect(violations).toEqual([])
})

test('works when the library comes from another origin', async ({ stand, page }) => {
  await page.goto('/page')
  await page.evaluate(async () => {
    const url = `http://127.0.0.1:${location.port}/dist/index.js`
    window.bloddie = await import(url)
    window.players = []
    window.events = []
  })
  await stand.add({ src: heart })
  await expect.poll(() => stand.requests).toEqual(expect.arrayContaining(['/dist/worker.js', '/dist/engine.wasm']))
})

/** A page with the recipe in docs/architecture.md. */
const hero = (folder: string, head: boolean, attributes: string, src = heart) => `<!doctype html><head><meta charset="utf-8">${head ? `<script>
  bloddieEarly = { worker: fetch('${folder}/worker.js').then((response) => response.arrayBuffer()) }
  for (const url of ['${folder}/engine.wasm', '${src}'])
    bloddieEarly[new URL(url, document.baseURI)] = fetch(url)
</script>` : ''}<script type="module">
  import '${folder}/element.js'
  for (const type of ['ready', 'error']) document.querySelector('bloddie-player').addEventListener(type, () => (document.title = type))
</script></head><body><bloddie-player ${attributes} src="${src}" autoplay loop style="width:100px"></bloddie-player></body>`

for (const how of ['by itself', 'with priority', 'by the head of the page']) {
  const start = [how.startsWith('by the'), how === 'with priority' ? 'priority' : ''] as const
  test(`everything is downloaded once, started ${how}`, async ({ playwright, browserName, baseURL }, info) => {
    const name = `${browserName}-${how.replaceAll(' ', '-')}-${info.retry}-${info.repeatEachIndex}`
    // A profile on disk, since without one WebKit keeps no scripts, as in its private windows.
    const context = await playwright[browserName].launchPersistentContext(info.outputPath('profile'), { baseURL: baseURL! })
    const page = await context.newPage()
    const said: string[] = []
    page.on('console', (message) => said.push(message.text()))
    let files = 0
    page.context().on('request', (request) => void (request.url().endsWith(heart) && files++))
    // Not with page.route, which turns the cache off.
    await page.goto(`/page?html=${encodeURIComponent(hero(`/once-${name}`, ...start))}`)
    await expect(page).toHaveTitle('ready')
    const sent: string[] = await (await page.request.get(`/sent-${name}`)).json()
    // A page with downloads in its head comes from a build, which knows the file. So nothing is asked for on a guess.
    const guessed = start[0] ? [] : ['drawings.wasm', 'lines.wasm']
    expect(sent.sort()).toEqual(['drawings.wasm', 'element.js', 'engine.wasm', 'index.js', 'lines.wasm', 'original.wasm', 'worker.js'].filter((f) => start[0] ? !['drawings.wasm', 'lines.wasm'].includes(f) : true))
    expect(files).toBe(1)
    expect(said).toEqual([])
    await context.close()
  })

  for (const file of ['worker.js', 'engine.wasm', 'ellipse.json']) {
    test(`${file} may break off or be refused, started ${how}`, async ({ page, browserName }, info) => {
      const ahead = file !== 'worker.js' || how !== 'by itself'
      // A worker does not say what went wrong with its script, so that is tried again in any case.
      const last = file === 'worker.js' ? 2 : 0
      for (const [fault, bad, title, asked] of [
        ['cut', 1, 'ready', 2],
        ['cut', 2, 'ready', 3],
        ['cut', 99, 'error', ahead ? 4 : 3],
        ['refused', 1, 'ready', 2],
        ['refused', 99, 'error', (ahead ? 2 : 1) + last],
      ] as const) {
        const name = `${browserName}-${how.replaceAll(' ', '-')}-${info.retry}-${info.repeatEachIndex}~${file}~${fault}~${bad}`
        await page.goto(`/page?html=${encodeURIComponent(hero(`/once-${name}`, ...start, `/once-${name}${heart}`))}`)
        await expect(page, `${fault} ${bad} times`).toHaveTitle(title)
        const sent: string[] = await (await page.request.get(`/sent-${name}`)).json()
        expect(sent.filter((it) => it.endsWith(file)), `${fault} ${bad} times`).toHaveLength(asked)
      }
    })
  }
}

for (const [attributes, urgent] of [['', false], ['priority="low"', false], ['priority', true], ['priority="high"', true]] as const) {
  test(`an animation with ${attributes || 'nothing said'} asks to come ${urgent ? 'first' : 'last'}`, async ({ page }) => {
    await page.addInitScript(() => {
      const [asked, real] = [{} as { [file: string]: string }, fetch]
      window.fetch = (what, init) => {
        asked[`${what}`.replace(/.*\//, '')] = init?.priority ?? 'auto'
        return real(what, init)
      }
      Object.assign(window, { asked, given: Worker })
    })
    await page.goto(`/page?html=${encodeURIComponent(hero('/dist', false, attributes))}`)
    await expect(page).toHaveTitle('ready')
    const [asked, same] = await page.evaluate(() => [(window as any).asked, (window as any).given === Worker])
    const file = heart.replace(/.*\//, '')
    expect(asked).toEqual(urgent ? { 'engine.wasm': 'high', 'original.wasm': 'high', 'lines.wasm': 'high', 'drawings.wasm': 'high', 'worker.js': 'auto', [file]: 'high' } : { 'engine.wasm': 'low', 'original.wasm': 'low', 'lines.wasm': 'low', 'drawings.wasm': 'low', [file]: 'low' })
    expect(same).toBe(true)
  })
}

for (const attributes of ['', 'priority']) {
  test(`plays with ${attributes || 'nothing said'} on a page that locks its globals`, async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'Worker', { value: Worker, writable: false, configurable: false }))
    await page.goto(`/page?html=${encodeURIComponent(hero('/dist', false, attributes))}`)
    await expect(page).toHaveTitle('ready')
  })
}

test('only an urgent animation touches the globals of the page', async ({ page }) => {
  await page.addInitScript(() => {
    const real = Worker
    Object.assign(window, { writes: 0 })
    Object.defineProperty(window, 'Worker', { get: () => real, set: () => void (window as any).writes++ })
  })
  await page.goto(`/page?html=${encodeURIComponent(hero('/dist', false, ''))}`)
  await expect(page).toHaveTitle('ready')
  expect(await page.evaluate(() => (window as any).writes)).toBe(0)
})

test('what the page could not download, the worker tries again', async ({ stand, page }) => {
  const tried: string[] = []
  await page.route(/engine\.wasm|ellipse\.json/, (route) => {
    const path = new URL(route.request().url()).pathname
    tried.push(path)
    return tried.filter((it) => it === path).length > 1 ? route.continue() : route.abort()
  })
  await stand.open({ real: true })
  await stand.add({ src: heart })
  await stand.waitFor('ready')
  expect(tried.sort()).toEqual([heart, heart, '/dist/engine.wasm', '/dist/engine.wasm'])
})
