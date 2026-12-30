import type { Page } from '@playwright/test'
import sharp from 'sharp'
import type {} from '../src/element.ts'
import { ALBUM } from './cases.ts'

/** What a page asks for and complains about. */
export function watch(page: Page) {
  const asked: string[] = []
  const wrong: string[] = []
  page.on('response', (response) => (asked.push(response.url()), response.status() >= 400 && !/favicon/.test(response.url()) && wrong.push(`${response.status()} ${response.url()}`)))
  // The development servers run without their hot reload, about which they complain. Firefox warns of a `var` that esbuild puts after a `return`.
  const say = (text: string) => !/favicon|404|unreachable code after return|performing full reload|WebSocket|ws:|Failed to send error to Vite/.test(text) && wrong.push(text)
  page.on('pageerror', (error) => say(error.message))
  page.on('console', (message) => message.type() === 'error' && say(message.text()))
  return { asked, wrong, wasm: () => asked.filter((url) => /\.wasm$/.test(url)) }
}

/** The color in the middle of an element, as red, green and blue. */
export const middle = (page: Page, what: string) => colorAt(page, what, 0.5)

/** The same so far from the left, from 0 to 1, and halfway down. */
export async function colorAt(page: Page, what: string, across: number) {
  const { data, info } = await sharp(await page.locator(what).screenshot()).raw().toBuffer({ resolveWithObject: true })
  const at = (Math.floor(info.height / 2) * info.width + Math.floor(info.width * across)) * info.channels
  return [...data.subarray(at, at + 3)]
}

/** What became of each animation. What imports bring keeps the name of its file, so there the player tells. */
export const kinds = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('bloddie-player')].map((it) => [it.id, it.hasAttribute('data-css') ? (it.getAnimations({ subtree: true }).length ? 'css' : 'still') : !it.player?.info ? 'nothing' : it.shadowRoot!.querySelector('div>div>div') ? 'css' : /\.rivb(?:[?#]|$)|^data:application\/x-rivb/.test(it.getAttribute('src')!) ? 'riv' : /\.bin(?:[?#]|$)|^data:application\/octet-stream/.test(it.getAttribute('src')!) || (customElements.get('bloddie-player') as { compiled?: unknown }).compiled === true ? 'compiled' : 'engine']))

/**
 * Which image of the album is on the canvas, again and again since the first one: `-1` for none, or for another. It is the
 * worker that tells, see `EYES` in serve.ts, as Firefox does not let the page read such a canvas.
 */
export async function look(page: Page) {
  await page.addInitScript((album) => {
    const seen: number[] = ((window as any).seen = [])
    new BroadcastChannel('seen').onmessage = ({ data: [r, g, b, a] }) => {
      if (a || seen.length) seen.push(album.findIndex((color) => a === 255 && [r, g, b].every((x, i) => Math.abs(x - color[i]!) < 50)))
    }
  }, ALBUM)
  return () => page.evaluate(() => (window as any).seen as number[])
}

/** Tells at which frame the first animation is. */
export async function follow(page: Page) {
  await page.evaluate(() => document.querySelector('bloddie-player')!.player!.on('frame', (frame) => ((window as any).frame = frame)))
  return () => page.evaluate(() => (window as any).frame ?? 0)
}
