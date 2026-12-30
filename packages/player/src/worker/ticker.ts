/**
 * Lightweight rAF wrapper for the worker. Most browsers follow the display natively, so the WebKit
 * display-lock calibration (`clock.ts`) is only loaded on demand if `requestAnimationFrame` behaves
 * like a plain timer.
 */
import type { Clock as WebKitClock } from './clock.ts'

const VOTES = 8
const MANY = 21
const script = (url: URL) => import(url.href)

export class Clock {
  refresh = 1000 / 60
  #ask: (calls: number) => void
  #votes = 0
  #own: number[] = []
  #webkit: WebKitClock | undefined
  #loading = false

  constructor(ask: (calls: number) => void) {
    this.#ask = ask
  }

  request(callback: (refresh: number) => void, previous: number, cost: number) {
    if (this.#webkit) {
      this.refresh = this.#webkit.refresh
      return this.#webkit.request(callback, previous, cost)
    }
    if (this.#votes > VOTES && !this.#loading) {
      this.#loading = true
      ;(script(new URL('./clock.js', import.meta.url)) as Promise<typeof import('./clock.ts')>).then(({ Clock }) => {
        this.#webkit = new Clock(this.#ask, this.#own, this.#votes, this.refresh)
      }, () => {})
    }
    requestAnimationFrame((time) => {
      this.#votes += Math.abs(performance.now() - time) < 0.05 ? 1 : -1
      if (this.#own.push(time) > MANY) this.#own.shift()
      callback(time)
    })
  }

  passed(passed: number) {
    if (this.#webkit) {
      this.#webkit.passed(passed)
      this.refresh = this.#webkit.refresh
    } else {
      this.refresh += (passed - this.refresh) * (passed < this.refresh ? 0.1 : 0.02)
    }
  }

  heard(times: number[], busy: number) {
    if (!this.#webkit) return
    this.#webkit.heard(times, busy)
    this.refresh = this.#webkit.refresh
  }
}
