import { expect, type Page } from '@playwright/test'
import { done, filters, test } from './base.ts'

const ROBOT = 'real/dotlottie/billye220670-newSquare-AI-robo.lottie'
const RUNNER = 'real/dotlottie/Milka-Borja-Fitness-Tracker-Remix-of-Untitled-file.lottie'
const GUESTS = 'suites/LottieFiles-dotlottie-ios-adding-guests.lottie'
const TWO = 'suites/LottieFiles-dotlottie-rs-elapsed_time.lottie'
const LARGE = 'real/dotlottie/mkanada-verovio_lottie-Grieg_Butterfly_Op43_No1.lottie'
const OLD = 'suites/LottieFiles-dotlottie-web-toggle.lottie'
const LINK = 'real/dotlottie/HarrisonCN-Motionary-motionary-states.lottie'

const open = (page: Page, file: string, more = '') => page.goto(`/?file=${file}${more}`)
const now = (page: Page, player = 0) => page.locator('.now dd').nth(player)
const message = (page: Page) => page.locator('.message')
const log = (page: Page) => page.locator('.log')
const way = (page: Page, from: string, to: string) => page.locator('.source', { has: page.locator('h3', { hasText: from }) }).locator('.way', { hasText: `→ ${to}` })
const param = (page: Page, name: string) => new URL(page.url()).searchParams.get(name)

test('a file with one state machine is played by it, and shows where it is', async ({ page }) => {
  await open(page, ROBOT)
  await expect(now(page)).toHaveText('idle')
  await expect(page.getByRole('switch', { name: 'State machine' })).toBeChecked()
  await expect(page.locator('.chart [aria-current]')).toHaveAccessibleName('Jump to idle')
  // It has the say about the frames, and the page about how to get them back.
  await expect(page.getByRole('slider')).toBeDisabled()
  await page.getByRole('button', { name: 'Turn it off' }).click()
  await expect(page).toHaveURL(/machine=off/)
  await expect(page.getByRole('slider')).toBeEnabled()
  await expect(page.locator('.chart')).toBeHidden()
  await page.reload()
  await expect(page.getByRole('switch', { name: 'State machine' })).not.toBeChecked()
  await page.locator('h1').click()
  await page.keyboard.press('m')
  await expect(now(page)).toHaveText('idle')
})

test('makes transitions happen, by the picture and by the list', async ({ page }) => {
  await open(page, ROBOT)
  await expect(now(page)).toHaveText('idle')
  await way(page, 'From any state', 'yes').click()
  await expect(message(page)).toContainText('Fired “yesClick”: ')
  await expect(log(page)).toContainText('idle → yes')
  // Of its own it goes back.
  await expect(now(page)).toHaveText('idle', { timeout: 15_000 })
  await expect(log(page)).toContainText('yes → idle')
  // An arrow has a wide invisible one around it.
  await page.locator('.arrow.global .hit').first().dispatchEvent('click')
  await expect(message(page)).toContainText('Fired')
  // From where it is not, it has to jump first, and says so.
  await way(page, 'From thinking', 'idle').click()
  await expect(message(page)).toContainText('Jumped to “thinking” first. Fired “thinkingComplete”')
  await expect(now(page)).toHaveText('idle')
})

test('a jump is not a transition, and a link to there leads there', async ({ page }) => {
  await open(page, ROBOT)
  await expect(now(page)).toHaveText('idle')
  await page.getByRole('button', { name: 'Jump to thinking', exact: true }).first().click()
  await expect(now(page)).toHaveText('thinking')
  await expect(message(page)).toContainText('That is no transition')
  await expect(log(page)).not.toContainText('idle → thinking')
  await expect.poll(() => param(page, 'state')).toBe('thinking')
  const link = page.url()
  await page.goto('/')
  await page.goto(link)
  await expect(log(page)).toContainText('entered thinking')
  await expect(message(page)).toContainText('as the link says')
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(now(page)).toHaveText('idle')
  await expect.poll(() => param(page, 'state')).toBe(null)
})

test('inputs can be set, are kept over a jump, and are in the link', async ({ page }) => {
  await open(page, RUNNER)
  await expect(now(page)).toHaveText('Idle', { timeout: 20_000 })
  await expect(page.locator('.source[data-now]')).toContainText('From Idle')
  await page.getByRole('switch', { name: 'isRunning' }).click()
  await expect(now(page)).toHaveText('Run')
  await expect(log(page)).toContainText('isRunning: false → true')
  await expect.poll(() => param(page, 'inputs')).toBe('isRunning:true')
  await page.reload()
  await expect(now(page)).toHaveText('Run')
  await expect(page.getByRole('switch', { name: 'isRunning' })).toBeChecked()
  // The guards lead on at once, and it is Run again.
  await page.getByRole('button', { name: 'Jump to Walk', exact: true }).first().click()
  await expect(log(page)).toContainText('Walk → Run')
  await way(page, 'From Run', 'Fall').click()
  await expect(now(page)).toHaveText('Fall')
  await expect(page.getByRole('switch', { name: 'isFallen' })).toBeChecked()
})

test('the pointer works on the picture, in both players alike', async ({ page }) => {
  await open(page, GUESTS, '&players=engine,thorvg')
  await expect(now(page)).not.toHaveText('…')
  await expect(now(page, 1)).not.toHaveText('…')
  await expect(page.locator('.reacts')).toContainText('“Add button”')
  const box = (await page.locator('.panel canvas').first().boundingBox())!
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.45)
  await expect(log(page).locator('li', { hasText: 'Bloddie engine' }).filter({ hasText: 'counter: 0 → 1' })).toHaveCount(1)
  await expect(log(page).locator('li', { hasText: 'dotlottie-web' }).filter({ hasText: 'counter: 0 → 1' })).toHaveCount(1)
  await expect(page.getByRole('spinbutton', { name: 'counter' })).toHaveValue('1')
  await expect(now(page)).toHaveText((await now(page, 1).textContent())!)
})

test('opens no page for a machine, but tells of it', async ({ page, context }) => {
  await open(page, LINK, '&players=engine,thorvg')
  await expect(now(page, 1)).not.toHaveText('…')
  await expect(page.locator('.reacts')).toContainText('example.com')
  const canvas = page.locator('.panel canvas').first()
  const box = (await canvas.boundingBox())!
  for (let i = 0; i < 3; i++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(log(page)).toContainText('clicks: 2 → 3')
  expect(context.pages()).toHaveLength(1)
})

test('nothing moves while a machine runs', async ({ page }) => {
  await open(page, ROBOT, '&players=engine,thorvg')
  await expect(now(page, 1)).toHaveText('idle')
  const places = () => page.locator('.machine h2, .machine .top button, .way, .inputs button, .log, .reacts li, aside dl:not(details *) dt').evaluateAll((all) => {
    // The list follows the state, so it scrolls. All else stays.
    document.querySelector('.ways')!.scrollTop = 0
    const { x, y } = document.querySelector('.machine .top')!.getBoundingClientRect()
    return all.map((it) => it.getBoundingClientRect()).map((it) => [it.x - x, it.y - y, it.width, it.height].map(Math.round).join())
  })
  await page.locator('.log').hover()
  const stages = () => page.locator('.panel .stage').evaluateAll((all) => all.map((it) => [it.clientWidth, it.clientHeight].join()).join(' '))
  const top = async () => {
    await page.locator('.machine .top').scrollIntoViewIfNeeded()
    await page.locator('.machine').evaluate((it) => (it.scrollTop = 0))
  }
  await top()
  const before = await places()
  const large = await stages()
  for (const name of ['yesClick', 'noClick', 'jumpClick']) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(log(page)).toContainText(`→ ${name.replace('Click', '')}`)
    await top()
    await expect.poll(places).toEqual(before)
    expect(await stages()).toBe(large)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('a large machine is a list to search in', async ({ page }) => {
  await open(page, LARGE, '&machine=sm_highlight')
  await expect(now(page)).toHaveText('idle')
  await expect(page.locator('.chart')).toBeHidden()
  await page.getByRole('searchbox', { name: 'Find a state' }).fill('hl77')
  await expect(page.locator('.source:not([hidden]) .way:not([hidden])').first()).toContainText('hl77')
  await page.getByRole('button', { name: 'Jump to hl77', exact: true }).click()
  await expect(now(page)).toHaveText('hl77')
})

test('one can choose between two machines', async ({ page }) => {
  await open(page, TWO)
  const which = page.getByRole('combobox', { name: 'Which state machine' })
  await expect(page.getByRole('switch', { name: 'State machine' })).not.toBeChecked()
  await which.selectOption('long_press')
  await expect(now(page)).toHaveText('idle')
  await expect.poll(() => param(page, 'machine')).toBe('long_press')
  await page.getByRole('spinbutton', { name: 'initialPressDelay' }).fill('1')
  await page.getByRole('spinbutton', { name: 'initialPressDelay' }).press('Enter')
  await expect(log(page)).toContainText('initialPressDelay: 3 → 1')
})

test('says that machines of version 1 are not supported', async ({ page }) => {
  await open(page, OLD)
  await expect(page.locator('.machine .note')).toContainText('version 1')
  await expect(page.getByRole('switch', { name: 'State machine' })).toBeDisabled()
  await expect(page.getByRole('slider')).toBeEnabled()
})

test('files with a machine are easy to find', async ({ page }) => {
  await page.goto('/?format=lottie')
  await expect(page.locator('#count')).toContainText(',')
  await filters(page)
  await page.getByLabel('Has a state machine').check()
  await done(page)
  await expect(page.locator('#count')).toHaveText('41 files')
  await expect(page).toHaveURL(/has=state-machine/)
})
