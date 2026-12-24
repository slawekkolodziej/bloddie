import { test as base, expect, type Page } from '@playwright/test'
import type { Player, PlayerOptions, Stats } from '../src/index.ts'
import type { Trouble } from './fake-engine.ts'

export { expect }

declare global {
  interface Window {
    bloddie: typeof import('../src/index.ts')
    players: Player[]
    events: [index: number, type: string, detail?: unknown][]
  }
}

/** A Lottie file for the fake engine: 60 fps, 100x100, 60 frames unless told otherwise. */
export function file(changes: Record<string, unknown> & { fake?: Trouble } = {}) {
  return { v: '5.7.0', w: 100, h: 100, ip: 0, op: 60, fr: 60, layers: [], ...changes }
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

  /** The color in the middle of a canvas. With the fake engine, red is the frame number. */
  pixel(index = 0): Promise<number[]> {
    return this.page.evaluate((index) => {
      const { canvas } = window.players[index]!
      const copy = new OffscreenCanvas(1, 1).getContext('2d')!
      copy.drawImage(canvas, canvas.width >> 1, canvas.height >> 1, 1, 1, 0, 0, 1, 1)
      return [...copy.getImageData(0, 0, 1, 1).data]
    }, index)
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
  stand: async ({ page }, use) => use(new Stand(page)),
})
