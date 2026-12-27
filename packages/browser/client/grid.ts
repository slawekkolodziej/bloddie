/** Thousands of files, of which only those on the screen are in the page, and play. */
import { kb, type Entry, type Mark } from './data.ts'
import { el } from './dom.ts'
import { Again, open, type PlayerName, type Playing } from './players.ts'
import type { State } from './state.ts'

const CAPTION = 42
const GAP = 8
const WIDTHS = { s: 116, m: 190, l: 330 }
/** On the narrowest phone. */
const FEWEST = { s: 3, m: 2, l: 1 }
/** Rows above and below the screen that are in the page already. */
const AHEAD = 2
/** Who scrolls past does not want to see it. */
const PAUSE_MS = 120

class Cell {
  readonly li: HTMLLIElement
  readonly link: HTMLAnchorElement
  #stage = el('div', { className: 'stage' })
  #mark = el('span', { className: 'mark' })
  #timer = 0
  #stop: AbortController | undefined
  #playing: Playing | undefined
  #visible = false
  #still = false
  readonly entry: Entry
  readonly index: number

  constructor(entry: Entry, index: number, total: number, href: string, mark: Mark | undefined) {
    this.entry = entry
    this.index = index
    this.link = el('a', { href, title: entry.path }, this.#stage, el('span', { className: 'name' }, el('b', { textContent: entry.name }), el('small', { textContent: [kb(entry.bytes), entry.site].filter(Boolean).join(' · ') })), this.#mark)
    this.li = el('li', { aria: { posinset: `${index + 1}`, setsize: `${total}` } }, this.link)
    this.#stage.ariaHidden = 'true'
    this.mark(mark)
  }

  mark(mark: Mark | undefined) {
    this.#mark.className = `mark ${mark?.verdict ?? (mark ? 'note' : '')}`
    this.#mark.textContent = mark ? (mark.verdict ?? 'note') : ''
    this.#mark.title = mark?.note ?? ''
  }

  /** `near`: worth loading. `visible`: worth playing. */
  show(near: boolean, visible: boolean, player: PlayerName, still: boolean) {
    if (this.#visible !== visible || this.#still !== still) {
      this.#visible = visible
      this.#still = still
      this.#run()
    }
    if (near && !this.#timer) this.#timer = window.setTimeout(() => void this.#open(player), PAUSE_MS)
    if (!near && this.#timer) this.close()
  }

  #run() {
    if (this.#visible && !this.#still) this.#playing?.play(1)
    else this.#playing?.pause()
  }

  async #open(player: PlayerName, again = true) {
    const stop = (this.#stop = new AbortController())
    const { signal } = stop
    const failed = (error: Error) => {
      if (signal.aborted) return
      stop.abort()
      this.#playing?.destroy()
      this.#playing = undefined
      if (error instanceof Again && again) return void this.#open(player, false)
      this.#stage.replaceChildren(el('p', { className: 'problem', textContent: error.message, title: error.message }))
    }
    this.#stage.replaceChildren()
    this.#stage.classList.add('busy')
    try {
      const { entry } = this
      const host = el('div', { className: 'host', style: `--w:${entry.width || 1};--h:${entry.height || 1}` })
      this.#stage.append(host)
      const playing = await open(player, { host, entry, signal, failed })
      if (signal.aborted) return playing.destroy()
      this.#playing = playing
      const { made } = playing
      if (made) this.#stage.append(el('span', { className: 'kind', textContent: made.as ?? made.kind, title: made.report.join('\n') }))
      this.#run()
    } catch (error) {
      failed(error as Error)
    } finally {
      if (this.#stop === stop) this.#stage.classList.remove('busy')
    }
  }

  close() {
    clearTimeout(this.#timer)
    this.#timer = 0
    this.#stop?.abort()
    this.#playing?.destroy()
    this.#playing = undefined
    this.#stage.replaceChildren()
  }
}

export class Grid {
  #list: HTMLUListElement
  #files: Entry[] = []
  #marks: Record<string, Mark> = {}
  #state!: State
  #cells = new Map<number, Cell>()
  #columns = 1
  #row = 1
  #cell = 1
  #asked = 0
  #href: (it: Entry) => string
  /** Told where the screen is once it stands still. */
  #moved: (at: number) => void
  #settled = 0
  closed = true
  /** As wide as the list. Its height is none of the observer's business, since this sets it. */
  #ruler = el('div')
  #resized = new ResizeObserver(() => requestAnimationFrame(() => {
    if (this.closed) return
    const at = this.at
    if (this.#measure()) this.scrollTo(at)
    else this.#draw()
  }))

  constructor(list: HTMLUListElement, href: (it: Entry) => string, moved: (at: number) => void) {
    this.#list = list
    this.#href = href
    this.#moved = moved
    addEventListener('scroll', () => this.#ask(), { passive: true })
    list.before(this.#ruler)
    list.addEventListener('keydown', (event) => this.#key(event))
  }

  /** The files, in the order to show them. */
  set(files: Entry[], state: State, marks: Record<string, Mark>) {
    const same = !this.closed && files.length === this.#files.length && files.every((it, i) => it === this.#files[i]) && state.player === this.#state?.player && state.cell === this.#state?.cell
    this.#files = files
    this.#marks = marks
    this.#state = state
    if (this.closed) this.#resized.observe(this.#ruler)
    this.closed = false
    if (!same) this.#clear()
    this.#measure()
    this.#draw()
  }

  close() {
    this.closed = true
    this.#resized.disconnect()
    this.#clear()
  }

  #clear() {
    for (const cell of this.#cells.values()) {
      cell.close()
      cell.li.remove()
    }
    this.#cells.clear()
  }

  get playing() {
    return this.#cells.size
  }

  get at() {
    return Math.max(0, Math.floor((scrollY - this.#top() + this.#row / 3) / this.#row)) * this.#columns
  }

  /** What is above it on the page sticks to the top, and covers what comes under it. */
  #top = () => this.#list.offsetTop - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop || '0')

  scrollTo(index: number, focus = false) {
    const row = Math.floor(index / this.#columns)
    scrollTo({ top: index < this.#columns ? 0 : this.#top() + row * this.#row, behavior: 'instant' })
    this.#draw()
    if (focus) this.#cells.get(index)?.link.focus({ preventScroll: true })
  }

  /** Whether the number of columns has changed, and with it where everything is. */
  #measure(): boolean {
    const width = this.#list.clientWidth
    const { cell } = this.#state
    const columns = Math.max(FEWEST[cell], Math.floor((width + GAP) / (WIDTHS[cell] + GAP)))
    const changed = columns !== this.#columns
    this.#columns = columns
    this.#cell = (width - GAP * (columns - 1)) / columns
    this.#row = Math.round(this.#cell * 0.8) + CAPTION + GAP
    this.#list.style.height = `${Math.ceil(this.#files.length / columns) * this.#row}px`
    this.#list.style.setProperty('--stage', `${this.#row - CAPTION - GAP}px`)
    for (const cell of this.#cells.values()) this.#place(cell)
    return changed
  }

  #place({ li, index }: Cell) {
    const column = index % this.#columns
    li.style.cssText = `width:${this.#cell}px;height:${this.#row - GAP}px;transform:translate(${column * (this.#cell + GAP)}px,${Math.floor(index / this.#columns) * this.#row}px)`
  }

  #ask() {
    if (!this.closed) this.#asked ||= requestAnimationFrame(() => this.#draw())
  }

  #draw() {
    cancelAnimationFrame(this.#asked)
    this.#asked = 0
    if (this.closed) return
    const top = scrollY - this.#list.offsetTop
    const first = Math.floor(top / this.#row)
    const last = Math.floor((top + innerHeight) / this.#row)
    const from = Math.max(0, (first - AHEAD) * this.#columns)
    const to = Math.min(this.#files.length, (last + AHEAD + 1) * this.#columns)
    for (const [index, cell] of this.#cells) {
      // Who is there with the keyboard would be thrown out of the list.
      if ((index >= from && index < to) || cell.li.contains(document.activeElement)) continue
      cell.close()
      cell.li.remove()
      this.#cells.delete(index)
    }
    // In order, for the keyboard and for who hears the page.
    let next = this.#list.firstElementChild
    for (let index = from; index < to; index++) {
      let cell = this.#cells.get(index)
      if (!cell) {
        const entry = this.#files[index]!
        cell = new Cell(entry, index, this.#files.length, this.#href(entry), this.#marks[entry.path])
        this.#cells.set(index, cell)
        this.#place(cell)
        while (next && Number((next as HTMLElement).dataset.index) < index) next = next.nextElementSibling
        cell.li.dataset.index = `${index}`
        this.#list.insertBefore(cell.li, next)
      }
      const row = Math.floor(index / this.#columns)
      cell.show(row >= first - 1 && row <= last + 1, row >= first && row <= last, this.#state.player, this.#state.still)
    }
    clearTimeout(this.#settled)
    this.#settled = window.setTimeout(() => this.closed || this.#moved(this.at), 300)
  }

  refresh() {
    for (const { link, entry } of this.#cells.values()) link.href = this.#href(entry)
  }

  #key(event: KeyboardEvent) {
    const index = Number((event.target as HTMLElement).closest('li')?.dataset.index ?? -1)
    if (index < 0 || event.ctrlKey || event.metaKey || event.altKey) return
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.#columns, ArrowDown: this.#columns, Home: -index, End: this.#files.length - 1 - index }[event.key]
    if (step === undefined) return
    event.preventDefault()
    const to = index + step
    if (to < 0 || to >= this.#files.length) return
    const y = Math.floor(to / this.#columns) * this.#row + this.#list.offsetTop
    const above = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop || '0')
    if (y < scrollY + above) scrollTo({ top: y - above, behavior: 'instant' })
    else if (y + this.#row > scrollY + innerHeight) scrollTo({ top: y + this.#row - innerHeight, behavior: 'instant' })
    this.#draw()
    this.#cells.get(to)?.link.focus({ preventScroll: true })
  }
}
