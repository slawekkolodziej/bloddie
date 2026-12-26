/**
 * Says when to draw the next frame. Browsers should call a worker once per refresh of the display, but WebKit has a
 * plain timer of 15 ms there, which drifts through the refreshes and misses some. There the page says when it is
 * called, now and then, and a timer of our own follows that.
 */

/** After so many frames more that look like a plain timer than like the display, the page is asked. */
const VOTES = 8
/** So many the other way round when it says that it was the display after all. */
const TRUST = -2000
/**
 * Calls of the page to note at first, or when they come faster or slower than before. The first of them does not count:
 * a page that did nothing is called at once, wherever the display is.
 */
const MANY = 21
const FEW = 4
/** Milliseconds between two looks at a page once its refreshes are known well. */
const SELDOM = 2000
/** After so many without the page being called when it should be, the display is looked for again. */
const STUBBORN = SELDOM + 4000

/** Milliseconds between two refreshes of the slowest display, and those that a page has to be busy to miss one. */
const LONGEST = 17.5
const BUSY = 12

/** Milliseconds between two frames as long as nobody knows anything better. */
const GUESS = 16

export class Clock {
  /** Milliseconds between two refreshes. */
  refresh = 1000 / 60
  #ask: (calls: number) => void
  #votes = 0
  /** When the worker was called lately. */
  #own: number[] = []
  /** When the page is called on time, any one of them. */
  #beat = 0
  /** When that was last found to be so. */
  #sure = 0
  /** When to ask the page again, and for how many calls. */
  #again = 0
  #calls = MANY
  #pause = 0
  /** Looks at a page that had time and was called more slowly than the display goes, or half of them after one at a busy page. */
  #slow = 0

  constructor(ask: (calls: number) => void) {
    this.#ask = ask
  }

  /** Calls back for the refresh after the one at `previous`. `cost`: how long the work will take. */
  request(callback: (refresh: number) => void, previous: number, cost: number) {
    const now = performance.now()
    if (this.#votes > VOTES && now > this.#again) {
      this.#again = Infinity
      this.#ask(this.#calls)
    }
    if (this.#beat) {
      const [refresh, wait] = this.next(now, previous, cost)
      setTimeout(() => callback(refresh), wait)
      return
    }
    requestAnimationFrame((time) => {
      // A frame of the display begins a little before its callbacks run. The timer passes the current time.
      // Where clocks have whole milliseconds, both can look the same.
      this.#votes += Math.abs(performance.now() - time) < 0.05 ? 1 : -1
      if (this.#own.push(time) > MANY) this.#own.shift()
      callback(time)
    })
  }

  /**
   * The next refresh to work for and how long to wait. The display takes what there is shortly before the page is
   * called. So work ends in the middle between two calls, as far from both as can be.
   */
  next(now: number, previous: number, cost: number): [refresh: number, wait: number] {
    const { refresh } = this
    const work = Math.min(cost, refresh * 0.75)
    // Frames that wait already go early, so that one that is still being drawn then does not come too late.
    const start = this.#beat + refresh * 0.45 - Math.max(work, refresh * 0.15)
    // The one after the last, or else the first that is not much too late.
    const n = Math.max(Math.round((previous - this.#beat) / refresh) + 1, Math.ceil((now + work - this.#beat) / refresh - 0.75))
    // Timers are up to 2 ms late.
    return [this.#beat + n * refresh, start + n * refresh - now - 1]
  }

  /** Learns from a frame that came `passed` after the last one, without much work in between. */
  passed(passed: number) {
    // Those that were missed must not count much.
    if (!this.#beat) this.refresh += (passed - this.refresh) * (passed < this.refresh ? 0.1 : 0.02)
  }

  /**
   * Takes the times at which the page was called, and after how long it had time for something else, at worst. A busy page
   * is called late, and never early.
   */
  heard([, ...times]: number[], busy: number) {
    const now = performance.now()
    const a = times[0]!
    const space = (times[times.length - 1]! - a) / (times.length - 1)
    const first = times.length >= FEW
    // The page's own work keeps other things waiting, too, or comes unevenly. A system that calls it less often does
    // neither, as in Low Power Mode, and does it 30 times a second.
    const held =
      busy > BUSY ||
      (space > LONGEST && Math.abs(space - 33) > 2) ||
      times.some((time, i) => i && Math.abs(time - times[i - 1]! - space) > space / 5)
    const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!
    /** How long after a refresh the calls came, if there is one at `beat` and one every `refresh`. */
    const lates = (beat: number, refresh: number) => times.map((time) => time - beat - Math.round((time - beat) / refresh) * refresh)
    if (first || (this.refresh === GUESS && !held)) {
      // A busy page does not show how fast the display is: it is called in pairs, or with any gap at all. With 60 a second at
      // a moment nobody knows, all frames could be late. With a few more, some are in time, until the page has time.
      if (!this.#beat || Math.abs(this.refresh - GUESS) < 1) this.refresh = held ? GUESS : 1000 / 60
      this.#beat = a
      this.#pause = 125
    }
    // Each display has at least 60 refreshes a second. With fewer calls it is not the display that shows.
    if (first && !held && space < LONGEST) {
      let least = Infinity
      for (let refresh = space * 0.92; refresh < space * 1.08; refresh += space / 1000) {
        // With the right one, most calls are about as early as the earliest.
        const late = lates(a, refresh)
        const spread = middle(late) - Math.min(...late)
        if (spread < least) {
          least = spread
          this.refresh = refresh
        }
      }
      // A timer drifts through the refreshes. If the worker was always called at the same moment, it is by the display.
      const own = this.#own.map((time) => {
        const turns = (time - this.#own[0]!) / this.refresh
        return Math.abs(turns - Math.round(turns))
      })
      this.#own = []
      if (own.length > VOTES && middle(own) < 0.12) {
        this.#votes = TRUST
        this.#beat = this.#again = 0
        return
      }
    }
    let each = Math.round(space / this.refresh) || 1
    if (held) {
      if ((this.#slow /= 2) < 1) this.refresh /= Math.ceil(this.refresh / LONGEST)
      if (!first) return void (this.#again = now + 300)
    } else {
      this.#slow = each > 1 || space > LONGEST ? this.#slow + 1 : 0
      // Several in a row: Low Power Mode, or a slower display. Otherwise the page misses refreshes, and the worker need not.
      if (this.#slow > 3) {
        this.refresh *= each
        each = 1
      }
    }
    const { refresh } = this
    const count = Math.round((a - this.#beat) / refresh)
    const late = Math.min(...lates(this.#beat, refresh))
    // Clocks of ordinary sites are off by up to 1 ms.
    const agrees = first || Math.abs(late) < Math.max(refresh * 0.12, 1.5)
    if (agrees) {
      // The better it is known, the longer it can be left alone.
      this.#pause = Math.min(SELDOM, this.#pause * 2)
      this.#sure = now
      this.#beat += count * refresh + late
      if (count) this.refresh += late / count / 2
    }
    // Another display, or so long ago that nobody knows any more which refresh is which. Otherwise the
    // display goes on as it did, and it is the page that is called at another time: once its layers were late for a
    // refresh, that can last for seconds. What is not known well yet gets no such trust.
    const lost =
      !first &&
      (Math.abs(space / refresh - each) > 0.08 ||
        count > 500 ||
        (!agrees && (this.#pause < SELDOM || now - this.#sure > STUBBORN)))
    this.#calls = lost ? MANY : FEW
    this.#again = now + (!lost && agrees && each < 2 ? this.#pause : 100)
  }
}
