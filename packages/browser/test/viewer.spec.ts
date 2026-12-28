import { expect, type Page } from '@playwright/test'
import { done, filters, isWide, test } from './base.ts'

/** Open files of each kind. */
const KINDS = {
  json: 'real/icon/001kenji-Salescoach-AI-videoIcon.json',
  lottie: 'real/dotlottie/5even7-dlc-ui-1fadb.lottie',
  folder: 'real/illustration-app/Nexters-mytine-android-data02/data.json',
  tgs: 'android/Tests/winners.tgs',
}
/** One that plays by frames, one with a state machine, one whose machine has inputs, and one that Bloddie refuses. */
const RIVE = { frames: 'rive/Amiventra-Apps-juice.riv', machine: 'rive/Amiventra-Apps-click_event.riv', inputs: 'rive/aalishan808-flutter_teddy_bear_animation_login-animated_login_character_.riv', scripts: 'rive/Amiventra-Apps-animascript.riv' }
/** Firefox has no WebGL2 without a screen. */
const rivePlayers = (browser: string) => ['engine', 'build', 'rive-canvas', ...(browser === 'firefox' ? [] : ['rive-webgl2'])]
const PLAYERS = ['engine', 'build', 'css', 'raster', 'canvas', 'lottie-svg', 'lottie-canvas', 'thorvg', 'skottie']

const cells = (page: Page) => page.locator('#grid li')
const ready = (page: Page) => expect.poll(() => page.locator('#grid .host > :is(canvas, iframe)').count()).toBeGreaterThan(5)
/** Every cell on the screen has a player in it that has loaded, or a problem. */
const settled = (page: Page) => expect.poll(() => page.evaluate(() => {
  const here = [...document.querySelectorAll('#grid li')].filter((it) => it.getBoundingClientRect().top < innerHeight && it.getBoundingClientRect().bottom > 0)
  return here.length - here.filter((it) => it.querySelector('.stage:not(.busy) > :is(.host:not(:empty), .problem)')).length
}), { timeout: 80_000 }).toBe(0)
/** What moves, without a copy of any canvas: the pictures that the worker has drawn, or what is in the frames. */
const moves = async (page: Page) => {
  if (/[1-9]\d* pictures\/s/.test((await page.locator('#status').textContent()) ?? '')) return true
  const look = () => Promise.all(page.frames().slice(1).map((it) => it.evaluate(() => document.body.innerHTML).catch(() => '')))
  const before = (await look()).join()
  await page.waitForTimeout(300)
  return before !== (await look()).join()
}
test('scrolls through thousands of files with only those on the screen in the page', async ({ page }) => {
  await page.goto('/')
  await ready(page)
  const seen = await page.evaluate(async () => {
    const all = new Set<string>()
    const gaps: number[] = []
    let most = 0
    const late = (some: number[]) => some.sort((a, b) => a - b)[Math.floor(some.length * 0.95)]!
    let last = await new Promise(requestAnimationFrame)
    // Other work on the machine slows this as much.
    const calm: number[] = []
    for (let i = 0; i < 120; i++) {
      const now = await new Promise(requestAnimationFrame)
      calm.push(now - last)
      last = now
    }
    const cell = document.querySelector('#grid li')!.getBoundingClientRect().height
    // About a screen in ten frames, for several thousand files.
    for (let i = 0; i < 900; i++) {
      scrollBy(0, cell * 1.6)
      const now = await new Promise(requestAnimationFrame)
      gaps.push(now - last)
      last = now
      const here = document.querySelectorAll<HTMLElement>('#grid li')
      most = Math.max(most, here.length)
      for (const li of here) all.add(li.dataset.index!)
    }
    return { all: all.size, most, gap: late(gaps), calm: late(calm) }
  })
  console.log(`${seen.all} files, at most ${seen.most} in the page, 95% of frames within ${seen.gap.toFixed(0)} ms, and ${seen.calm.toFixed(0)} ms without scrolling`)
  expect(seen.all).toBeGreaterThan(2500)
  expect(seen.most).toBeLessThan(120)
  expect(seen.gap).toBeLessThan(Math.max(60, 2 * seen.calm))
  await ready(page)
  await expect.poll(() => new URL(page.url()).searchParams.get('at')).toMatch(/^\d{4}$/)
  // A link to there leads there.
  const first = await page.evaluate(() => [...document.querySelectorAll('#grid li')].find((it) => it.getBoundingClientRect().top >= 0)!.textContent)
  await page.reload()
  await expect(page.getByText(first!.slice(0, 12)).first()).toBeAttached()
})

for (const player of [...PLAYERS, 'rive-canvas', 'rive-webgl2']) {
  test(`the grid plays with ${player}`, async ({ page, browserName }) => {
    test.skip(player === 'rive-webgl2' && browserName === 'firefox', 'It has no WebGL2 without a screen')
    test.slow()
    const rive = player.startsWith('rive-')
    await page.goto(rive ? '/?q=rive/w&to=51200' : '/?q=real/icon&to=51200')
    await ready(page)
    await page.locator('#player').selectOption(player)
    await expect(page).toHaveURL(player === 'engine' ? /q=/ : new RegExp(`player=${player}`))
    // A player of one format brings the filter along.
    await expect(page.locator('#format')).toHaveValue(['engine', 'build'].includes(player) ? '' : rive ? 'rive' : 'lottie')
    await settled(page)
    expect(await page.locator('#grid .problem').allTextContents()).toEqual([])
    // Something moves in it. A copy of a canvas that a worker draws to, as in a screenshot, stops the whole page in Firefox for 10 seconds
    // or many times that. So there it is asked, and of those that draw to a canvas in the page only that they have loaded.
    if (browserName === 'firefox') {
      if (!/^(lottie-canvas|thorvg|skottie|rive-canvas)$/.test(player)) await expect.poll(() => moves(page), { timeout: 30_000 }).toBe(true)
      return
    }
    const { width, height } = page.viewportSize()!
    const { x, y } = (await page.locator('#grid').boundingBox())!
    const shot = () => page.screenshot({ clip: { x, y, width: width - x, height: height - y } })
    const before = await shot()
    await expect.poll(async () => before.equals(await shot())).toBe(false)
  })
}

for (const [kind, path] of Object.entries(KINDS)) {
  test(`opens a ${kind} in every player`, async ({ page }) => {
    for (const some of [PLAYERS.slice(0, 4), PLAYERS.slice(4, 8), PLAYERS.slice(8)]) {
      await page.goto(`/?file=${path}&players=${some.join()}`)
      await expect.poll(() => page.locator('.panel .busy').count(), { timeout: 60_000 }).toBe(0)
      expect(await page.locator('.problem').allTextContents()).toEqual([])
      await expect(page.locator('.panel .host > *')).toHaveCount(some.length)
      // It moves, and stops at the same frame everywhere.
      const slider = page.getByRole('slider')
      const before = await slider.inputValue()
      await expect.poll(() => slider.inputValue()).not.toBe(before)
      await page.getByRole('button', { name: 'Pause' }).click()
      await expect(page).toHaveURL(/frame=\d+/)
    }
  })
}

test('opens a Rive file in every player, at the same frame', async ({ page, browserName }) => {
  const players = rivePlayers(browserName)
  await page.goto(`/?file=${RIVE.frames}&players=${players.join()}`)
  await expect.poll(() => page.locator('.panel .busy').count(), { timeout: 60_000 }).toBe(0)
  expect(await page.locator('.problem').allTextContents()).toEqual([])
  await expect(page.locator('.panel .host > *')).toHaveCount(players.length)
  const slider = page.getByRole('slider')
  const before = await slider.inputValue()
  await expect.poll(() => slider.inputValue()).not.toBe(before)
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page).toHaveURL(/frame=\d+/)
})

test('a state machine of a Rive file goes by itself in every player', async ({ page, browserName }) => {
  const players = rivePlayers(browserName)
  const last = page.locator('.panel .line').last()
  // Lottie players in a link are for another file.
  await page.goto(`/?file=${RIVE.machine}&players=${players.join()},skottie`)
  await expect.poll(() => page.locator('.panel .busy').count(), { timeout: 60_000 }).toBe(0)
  expect(await page.locator('.problem').allTextContents()).toEqual([])
  await expect(page.locator('.panel')).toHaveCount(players.length)
  await expect(page.getByRole('slider')).toBeHidden()
  await expect(page.getByText('A state machine plays this file')).toBeVisible()
  await expect(last).toHaveText(/fps/)
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(last).not.toHaveText(/fps/)
  await page.getByRole('heading', { level: 1 }).focus()
  // What the pointer does in one of them happens in all.
  await page.locator('.panel canvas').last().evaluate((it) => it.addEventListener('mousedown', () => (document.title = 'pressed')))
  await page.locator('.panel').first().locator('canvas').click()
  await expect(page).toHaveTitle('pressed')
  await page.keyboard.press('r')
  await expect(last).toHaveText(/fps/)
})

test('shows the state machine of a Rive file, and sets its inputs in every player', async ({ page, browserName }) => {
  const players = rivePlayers(browserName)
  await page.goto(`/?file=${RIVE.inputs}&players=${players.join()}`)
  await expect.poll(() => page.locator('.panel .busy').count(), { timeout: 60_000 }).toBe(0)
  const now = page.locator('.now dd')
  const all = (state: string) => expect(now).toHaveText(players.map(() => state), { timeout: 15_000 })
  await all('idle')
  await expect(page.getByRole('slider')).toBeHidden()
  const hands = page.locator('.inputs label', { hasText: 'isHandsUp' }).getByRole('switch')
  await hands.check()
  await all('picking')
  await expect(page).toHaveURL(/inputs=isHandsUp:true/)
  await expect(page.locator('.log')).toContainText('isHandsUp: false → true')
  // Nothing can jump there.
  await page.getByRole('button', { name: '→ fail' }).click()
  await expect(page.locator('.message')).toContainText('This one starts in “idle”, and it is in “picking” now')
  await hands.uncheck()
  await all('idle')
  // It takes nothing while it still blends.
  await expect(async () => {
    await page.getByRole('button', { name: '→ fail' }).click()
    await expect(page.locator('.message')).toHaveText('Fired “trigFail”: “idle” → “fail”.', { timeout: 1000 })
  }).toPass()
  await page.getByLabel('Layer', { exact: true }).selectOption('Type')
  await all('look_idle')
  await expect(page.locator('.log')).not.toContainText('Different')
})

test('a link to a Rive file has its inputs', async ({ page }) => {
  await page.goto(`/?file=${RIVE.inputs}&players=rive-canvas&inputs=isHandsUp:true`)
  await expect(page.locator('.now dd')).toHaveText('picking', { timeout: 30_000 })
  await expect(page.locator('.inputs label', { hasText: 'isHandsUp' }).getByRole('switch')).toBeChecked()
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(page.locator('.now dd')).toHaveText('idle')
})

test('says why Bloddie does not play a Rive file, and Rive does', async ({ page }) => {
  await page.goto(`/?file=${RIVE.scripts}&players=engine,build,rive-canvas`)
  await expect(page.locator('.panel .problem')).toHaveCount(2, { timeout: 60_000 })
  await expect(page.locator('.panel .problem').first()).toContainText('scripts')
  await expect(page.locator('.info')).toContainText('does not play: it has scripts')
  await expect(page.locator('.panel').last().locator('canvas')).toBeVisible()
})

test('shows one format, with the players for it', async ({ page }) => {
  await page.goto('/?player=skottie')
  await expect(page.locator('#format')).toHaveValue('lottie')
  await page.locator('#format').selectOption('rive')
  await expect(page.locator('#player')).toHaveValue('engine')
  await expect(page).toHaveURL(/^[^?]*\?format=rive$/)
  await ready(page)
  for (const name of await cells(page).locator('a').allTextContents()) expect(name).toContain('.riv')
})

test('says how to get the files when there are none', async ({ page }) => {
  await page.route('**/api/list', async (route) => {
    const list = await (await route.fetch()).json()
    await route.fulfill({ json: { ...list, rows: list.rows.filter(([path]: [string]) => path.startsWith('made/')) } })
  })
  await page.goto('/')
  await expect(page.getByText('scripts/fetch-corpus.sh --sample 200')).toBeVisible()
  await expect(cells(page).first()).toBeVisible()
})

test('the buttons stay in their place while players load and count', async ({ page }) => {
  const top = () => page.locator('.transport').evaluate((it) => Math.round(it.getBoundingClientRect().top + scrollY))
  for (const players of ['engine', 'build', 'canvas,lottie-svg,lottie-canvas,thorvg', 'engine,build,css,raster']) {
    await page.goto(`/?file=${KINDS.json}&players=${players}`)
    await expect(page.locator('.panel')).toHaveCount(players.split(',').length)
    const before = await top()
    await expect(page.locator('.panel .line').first()).toHaveText(/fps/, { timeout: 30_000 })
    await page.waitForTimeout(1200)
    expect(await top()).toBe(before)
  }
})

test('a broken file says so in its place, and the others play', async ({ page }) => {
  const [broken] = Object.values(KINDS)
  for (const what of ['files', 'flat']) await page.route(`**/${what}/${broken}`, (route) => route.fulfill({ body: '{"v":"5.0.0","layers":[' }))
  for (const player of ['engine', 'lottie-svg', 'thorvg', 'skottie']) {
    await page.goto(`/?q=real/icon/0&player=${player}`)
    await page.goto(`/?q=real/icon&player=${player}`)
    await expect(page.locator('#grid .problem')).toHaveCount(1, { timeout: 30_000 })
    await expect(page.locator('li', { has: page.locator('.problem') })).toContainText('001kenji')
    await ready(page)
    await page.goto(`/?file=${broken}&players=${player},engine`)
    await expect(page.locator('.panel .problem').first()).not.toBeEmpty()
  }
})

test('filters, and all of it is in the URL', async ({ page }) => {
  await page.goto('/')
  await page.locator('#q').fill('github.com weather')
  await expect(page).toHaveURL(/q=github.com%20weather/)
  await filters(page)
  await page.getByRole('checkbox', { name: /^expressions/ }).check()
  await page.locator('#from').selectOption('10240')
  const count = await page.locator('#count').textContent()
  expect(parseInt(count!)).toBeGreaterThan(0)
  expect(parseInt(count!)).toBeLessThan(100)
  await expect(page).toHaveURL(/from=10240&has=expressions/)
  await page.reload()
  await expect(page.locator('#count')).toHaveText(count!)
  await filters(page)
  await page.locator('#reset').click()
  await done(page)
  await expect(page.locator('#count')).toHaveText(/^1\d,\d{3} files$/)
})

test('works with the keyboard', async ({ page }) => {
  await page.goto('/?format=lottie')
  await ready(page)
  const at = () => page.evaluate(() => Number(document.activeElement?.closest('li')?.dataset.index))
  await cells(page).first().locator('a').focus()
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown')
  const index = await at()
  expect(index).toBeGreaterThan(20)
  await page.keyboard.press('ArrowRight')
  expect(await at()).toBe(index + 1)
  await expect(page.locator(`li[data-index="${index + 1}"]`)).toBeInViewport({ ratio: 0.9 })
  await page.keyboard.press('Enter')
  const name = page.getByRole('heading', { level: 1 })
  await expect(name).toBeVisible()
  const first = await name.textContent()
  await page.keyboard.press('ArrowRight')
  await expect(name).not.toHaveText(first!)
  await page.keyboard.press(' ')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  const frame = Number(await page.getByRole('slider').inputValue())
  await page.keyboard.press('.')
  expect(Number(await page.getByRole('slider').inputValue())).toBeGreaterThanOrEqual(frame)
  await page.keyboard.press('Escape')
  await expect(name).toBeHidden()
  expect(await at()).toBe(index + 2)
  // And back with the browser.
  await page.keyboard.press('Enter')
  await expect(name).toBeVisible()
  await page.goBack()
  await expect(name).toBeHidden()
})

test('keeps a mark with a note', async ({ page }, { project }) => {
  // Each browser has its own, as they run side by side.
  const path = `real/loader/`
  await page.goto(`/?q=${path}&sort=shuffle&seed=${project.name.length * 7 + project.name.charCodeAt(0)}`)
  await cells(page).nth(1).locator('a').click()
  // One may be left from a run that failed.
  await page.getByRole('button', { name: 'Nice' }).click()
  await page.getByRole('button', { name: 'Wrong' }).click()
  await expect(page.getByText('Saved')).toBeVisible()
  await page.getByRole('textbox', { name: 'Note' }).fill(`Seen in ${project.name}`)
  await expect(page.getByText('Saved')).toBeVisible()
  await page.getByRole('button', { name: 'All files' }).click()
  await expect(page.locator('.mark.wrong').first()).toHaveText('wrong')
  await page.goto('/?mark=wrong')
  await expect(page.locator('#count')).toHaveText(/^\d+ files?$/)
  const marks = await page.evaluate(() => fetch('/api/marks').then((it) => it.json()))
  const [file] = Object.entries<any>(marks).find(([, { note }]) => note === `Seen in ${project.name}`)!
  await page.goto(`/?file=${file}`)
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue(`Seen in ${project.name}`)
  await page.getByRole('button', { name: 'Wrong' }).click()
  await page.getByRole('textbox', { name: 'Note' }).fill('')
  await expect(page.getByText('No mark')).toBeVisible()
})

test('gives no hold-out file to programs', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#version')).toContainText('Bloddie')
  await expect(page.getByText('Show hold-out files')).toHaveCount(0)
  // Neither the list nor the file itself, whose name stays between the server and this test.
  const status = await page.evaluate(async () => {
    const { rows } = await (await fetch('/exam/api/list')).json()
    const open = await (await fetch('/api/list')).json()
    const known = new Set(open.rows.map(([path]: [string]) => path))
    const [path] = rows[0]
    const at = path.split('/').map(encodeURIComponent).join('/')
    return { shared: rows.filter(([path]: [string]) => known.has(path)).length, all: await Promise.all(['files', 'flat', 'build/raster', 'api/file'].map((what) => fetch(`/${what}/${at}`).then((it) => it.status))) }
  })
  expect(status).toEqual({ shared: 0, all: [403, 403, 403, 403] })
})

test('lottie-web reaches nothing outside of its frame', async ({ page }) => {
  const [path] = Object.values(KINDS)
  // An expression is a script, and tries what one could.
  const lottie = {
    v: '5.7.0', fr: 30, ip: 0, op: 60, w: 100, h: 100, assets: [],
    layers: [{ ty: 1, ind: 1, nm: 'a', sr: 1, ip: 0, op: 60, st: 0, sw: 50, sh: 50, sc: '#ff0000', ks: { o: { a: 0, k: 100, x: "var $bm_rt; try { parent.document.title = 'taken' } catch (e) {} fetch('/api/marks', { method: 'PUT', body: '{}' }).catch(function () {}); try { localStorage.x = 1 } catch (e) {} $bm_rt = 100;" }, r: { a: 0, k: 0 }, p: { a: 0, k: [50, 50, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } } }],
  }
  await page.route(`**/flat/${path}`, (route) => route.fulfill({ json: lottie }))
  const asked: string[] = []
  page.on('request', (request) => request.method() === 'PUT' && asked.push(request.url()))
  await page.goto(`/?file=${path}&player=lottie-svg`)
  await expect(page.locator('.panel iframe')).toBeVisible()
  await expect(page.locator('.busy')).toHaveCount(0)
  await page.waitForTimeout(500)
  await expect(page).not.toHaveTitle('taken')
  expect(asked).toEqual([])
})
