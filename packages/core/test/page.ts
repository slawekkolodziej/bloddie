import type { Page } from '@playwright/test'
import sharp from 'sharp'
import type {} from '../src/element.ts'

/** What a page asks for and complains about. */
export function watch(page: Page) {
  const asked: string[] = []
  const wrong: string[] = []
  page.on('response', (response) => (asked.push(response.url()), response.status() >= 400 && !/favicon/.test(response.url()) && wrong.push(`${response.status()} ${response.url()}`)))
  // The development servers run without their hot reload, about which they complain.
  const say = (text: string) => !/favicon|404|performing full reload|WebSocket|ws:|Failed to send error to Vite/.test(text) && wrong.push(text)
  page.on('pageerror', (error) => say(error.message))
  page.on('console', (message) => message.type() === 'error' && say(message.text()))
  return { asked, wrong, wasm: () => asked.filter((url) => /\.wasm$/.test(url)) }
}

/** The color in the middle of an element, as red, green and blue. */
export async function middle(page: Page, what: string) {
  const { data, info } = await sharp(await page.locator(what).screenshot()).raw().toBuffer({ resolveWithObject: true })
  const at = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels
  return [...data.subarray(at, at + 3)]
}

/** What became of each animation. */
export const kinds = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('bloddie-player')].map((it) => [it.id, it.hasAttribute('data-css') ? (it.getAnimations({ subtree: true }).length ? 'css' : 'still') : !it.player?.info ? 'nothing' : /\.bin$|^data:/.test(it.getAttribute('src')!) ? 'compiled' : 'engine']))
