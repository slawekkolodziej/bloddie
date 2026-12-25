import { test as base, expect, type Page } from '@playwright/test'
import type { Player, PlayerOptions, Stats } from '../src/index.ts'
import type { Trouble } from './fake-engine.ts'

export { expect }

declare global {
  interface Window {
    bloddie: typeof import('../src/index.ts')
    players: Player[]
    events: [index: number, type: string, detail?: unknown][]
    pixels(canvas: HTMLCanvasElement): Promise<ImageData>
    /** Starts to note every color that the middle of a canvas has. The answer tells those until it is called. */
    middles(canvas: HTMLCanvasElement): () => Promise<string[]>
    trouble(): Promise<unknown>
  }
}

/** A Lottie file for the fake engine: 60 fps, 100x100, 60 frames unless told otherwise. */
export function file(changes: Record<string, unknown> & { fake?: Trouble } = {}) {
  return { v: '5.7.0', w: 100, h: 100, ip: 0, op: 60, fr: 60, layers: [], ...changes }
}

/**
 * Installs `pixels` and `middles`, which answer what a canvas shows. Not in Firefox: about every second page that copies a
 * canvas while a worker draws to it freezes for exactly 10 seconds, both threads, with a few lines of plain
 * code, too. There the worker is asked for its side of the canvas; server.ts teaches it to answer.
 */
function installPixels() {
  const firefox = navigator.userAgent.includes('Firefox')
  const keys = new WeakMap<HTMLCanvasElement, number>()
  let last = 0
  const { transferControlToOffscreen } = HTMLCanvasElement.prototype
  // The player numbers the canvases it hands over, too.
  HTMLCanvasElement.prototype.transferControlToOffscreen = function () {
    const half = transferControlToOffscreen.call(this)
    keys.set(this, ++last)
    return half
  }
  window.middles = (canvas) => {
    if (firefox) {
      const channel = new BroadcastChannel('middles')
      channel.postMessage([keys.get(canvas)])
      return () =>
        new Promise((resolve) => {
          channel.onmessage = ({ data }) => resolve(data)
          channel.postMessage([keys.get(canvas), true])
        })
    }
    const seen = new Set<string>()
    const copy = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
    const look = () => {
      copy.clearRect(0, 0, 1, 1)
      copy.drawImage(canvas, 0, 0, 1, 1)
      seen.add(copy.getImageData(0, 0, 1, 1).data.join())
      requestAnimationFrame(look)
    }
    look()
    return async () => [...seen]
  }
  window.pixels = async (canvas) => {
    if (firefox && keys.has(canvas)) {
      return new Promise((resolve) => {
        const channel = new BroadcastChannel('pixels')
        const ask = setInterval(() => channel.postMessage(keys.get(canvas)), 20)
        channel.onmessage = ({ data }) => {
          // Late answers can be for a canvas that was asked for before.
          if (data[0] !== keys.get(canvas)) return
          clearInterval(ask)
          channel.close()
          resolve(data[1])
        }
      })
    }
    const began = performance.now()
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')!
    copy.drawImage(canvas, 0, 0)
    const image = copy.getImageData(0, 0, canvas.width, canvas.height)
    const took = performance.now() - began
    if (took > slowest.took) slowest = { at: Math.round(began), took: Math.round(took) }
    return image
  }

  let slowest = { at: 0, took: 0 }
  let stall = { at: 0, took: 0 }
  let beat = performance.now()
  setInterval(() => {
    const now = performance.now()
    if (now - beat > stall.took) stall = { at: Math.round(beat), took: Math.round(now - beat) }
    beat = now
  }, 100)
  /** What to know when a test timed out: who stood still, when, and what the worker has done. */
  window.trouble = async () => ({
    now: Math.round(performance.now()),
    page: { visibility: document.visibilityState, focused: document.hasFocus(), longestStall: stall, slowestCopy: slowest },
    canvases: window.players?.map(({ canvas }) => {
      const { top, width, height } = canvas.getBoundingClientRect()
      return { top, width, height, pixels: [canvas.width, canvas.height] }
    }),
    events: window.events?.map(([index, type]) => `${index} ${type}`),
    worker: await Promise.race([window.bloddie?.stats(), new Promise((done) => setTimeout(done, 1000, 'silent for a second'))]),
  })
}

export class Stand {
  readonly requests: string[] = []
  constructor(readonly page: Page) {
    page.context().on('request', (request) => this.requests.push(new URL(request.url()).pathname))
  }

  /** Opens an empty page with the library imported. `real` uses the shipped worker instead of the fake engine. */
  async open({ real = false, path = '/page' } = {}) {
    await this.page.goto(path)
    await this.page.evaluate(async (real) => {
      const url = '/dist/index.js'
      window.bloddie = await import(url)
      window.players = []
      window.events = []
      if (!real) window.bloddie.configure({ workerUrl: '/fake/worker.js' })
    }, real)
  }

  /** Adds a canvas with a player; `top` pushes it down the page. Answers its index. */
  add(options: PlayerOptions, { top = 0, size = 100, css = '' } = {}): Promise<number> {
    return this.page.evaluate(
      ({ options, top, size, css }) => {
        const canvas = document.createElement('canvas')
        canvas.style.cssText = `position:absolute;left:0;top:${top}px;width:${size}px;height:${size}px;${css}`
        document.body.append(canvas)
        const player = new window.bloddie.Player(canvas, options)
        const index = window.players.push(player) - 1
        for (const type of ['ready', 'complete', 'error'] as const) {
          player.on(type, (detail) => window.events.push([index, type, detail instanceof Error ? detail.message : detail]))
        }
        return index
      },
      { options, top, size, css },
    )
  }

  async waitFor(type: string, index = 0) {
    await this.page.waitForFunction(([type, index]) => window.events.some((e) => e[0] === index && e[1] === type), [type, index])
    return this.page.evaluate(
      ([type, index]) => window.events.find((e) => e[0] === index && e[1] === type)![2] as any,
      [type, index] as const,
    )
  }

  events(type: string) {
    return this.page.evaluate((type) => window.events.filter((e) => e[1] === type), type)
  }

  stats(): Promise<Stats> {
    return this.page.evaluate(async () => (await window.bloddie.stats())!)
  }

  /** What changed in the counters over a while. */
  async during(ms: number) {
    const before = await this.stats()
    await this.page.waitForTimeout(ms)
    const after = await this.stats()
    return { wakeups: after.wakeups - before.wakeups, renders: after.renders - before.renders }
  }

  /** The color in the middle of a canvas, or at a part of its size. With the fake engine, red is the frame number. */
  pixel(index = 0, x = 0.5, y = 0.5): Promise<number[]> {
    return this.page.evaluate(
      async ([index, x, y]) => {
        const { width, height, data } = await window.pixels(window.players[index]!.canvas)
        const at = (Math.floor(height * y) * width + Math.floor(width * x)) * 4
        return [...data.slice(at, at + 4)]
      },
      [index, x, y] as const,
    )
  }

  async frame(index = 0) {
    return (await this.pixel(index))[0]!
  }

  /** Pretends the browser tab is hidden, which Playwright cannot do for real. */
  hide(hidden: boolean) {
    return this.page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  }

  scroll(y: number) {
    return this.page.evaluate((y) => window.scrollTo(0, y), y)
  }
}

export const test = base.extend<{ stand: Stand }>({
  page: async ({ page }, use, info) => {
    await page.addInitScript(installPixels)
    await use(page)
    if (info.status === info.expectedStatus || page.isClosed()) return
    const trouble = await page.evaluate(() => window.trouble()).catch((error: Error) => error.message)
    console.log(`${info.title}: ${JSON.stringify(trouble, null, 1)}`)
  },
  stand: async ({ page }, use) => use(new Stand(page)),
})
