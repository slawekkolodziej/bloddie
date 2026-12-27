/**
 * Letters that the shark bites out of the page, keeps, and gives back all at once. The text stays what it is, for reading aloud, selecting
 * and searching: single letters are wrapped only while they are gone, and keep their place. What flies is a copy that nobody reads.
 */
export type Spot = { x: number; y: number }
interface Letter extends Spot { node: Text; at: number }

/** So many letters make a hole that looks bitten, and come out again one by one. For more than that it takes a fountain. */
export const BITE = 14
/** The one that got stuck comes so much later, when nobody expects it any more. */
const STUCK = 420

/** The mouth is wider than high. Below 1 a letter is in it. */
const away = ({ x, y }: Spot, mouth: Spot, unit: number) => Math.hypot((x - mouth.x) / 46, (y - mouth.y) / 33) / unit

export function letters(texts: Element[]) {
  let holes: HTMLElement[] = [], air: HTMLElement | undefined

  /** Every letter that is left, with its middle in the window. */
  function read() {
    const all: Letter[] = [], range = document.createRange()
    for (const text of texts) {
      const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
      for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
        if (node.parentElement!.className === 'hole') continue
        for (let at = 0; at < node.length; at++) {
          if (!node.data[at]!.trim()) continue
          range.setStart(node, at)
          range.setEnd(node, at + 1)
          const { left, top, width, height } = range.getBoundingClientRect()
          if (width) all.push({ node, at, x: left + width / 2, y: top + height / 2 })
        }
      }
    }
    return all
  }
  /** The text is one piece again, once nobody has selected any of it. */
  function mend() {
    if (holes.length || getSelection()?.isCollapsed === false) return
    document.removeEventListener('selectionchange', mend)
    for (const text of texts) {
      for (const it of text.querySelectorAll('.whole-again')) it.replaceWith(...it.childNodes)
      text.normalize()
    }
  }

  return {
    get count() { return holes.length },
    /** How much of all is gone, up to 1. */
    share: () => holes.length / (holes.length + read().length),

    /** Where a shark has to bite that wants letters: at the best place around the finger, or else around the nearest letter that is not above `highest`. */
    nearest(here: Spot, unit: number, highest: number): Spot | undefined {
      const all = read().filter(({ y }) => y > highest)
      // To jump up is more fun than to come out of the water below, so that may be a bit further.
      const far = (it: Spot) => Math.hypot(it.x - here.x, (it.y - here.y) * (it.y < here.y ? 0.6 : 1))
      const first = all.reduce<Letter | undefined>((best, it) => (best && far(best) <= far(it) ? best : it), undefined)
      if (!first) return
      const near = all.some((it) => away(it, here, unit) < 1) ? here : first
      let best: Spot = first, most = 0
      for (const x of [0, -14, 14, -28, 28]) for (const y of [0, -9, 9, -18, 18, -27, 27]) {
        const spot = { x: near.x + x * unit, y: Math.max(highest, near.y + y * unit) }, many = Math.min(BITE, all.filter((it) => away(it, spot, unit) < 1).length) - Math.hypot(x, y) / 20
        if (many > most) { best = spot; most = many }
      }
      return best
    },

    /** Takes the letters at `mouth` away, and says how many. */
    bite(mouth: Spot, unit: number) {
      // What somebody has selected stays as it is.
      if (getSelection()?.isCollapsed === false) return 0
      const eaten = read().map((it) => ({ ...it, away: away(it, mouth, unit) })).filter((it) => it.away < 1).sort((a, b) => a.away - b.away).slice(0, BITE)
      // From the last one on, so that the places of the others stay right.
      for (const { node, at } of eaten.sort((a, b) => b.at - a.at)) {
        const hole = document.createElement('span'), letter = node.splitText(at)
        hole.className = 'hole'
        letter.splitText(1)
        letter.replaceWith(hole)
        hole.append(letter)
        holes.push(hole)
      }
      return eaten.length
    },

    /** All of it is back, at once. */
    restore() {
      air?.remove()
      air = undefined
      for (const hole of holes) hole.className = 'whole-again'
      holes = []
      document.addEventListener('selectionchange', mend)
      mend()
    },

    /**
     * All of them fly home, out of `mouth` and over `sea`, which cuts off what gets out of it, so that nothing makes the page wider.
     * Tells `watch` where the last one is, and `left` how much of it is still to come, down to 0. It is over once the last one has landed.
     */
    async spit(sea: HTMLElement, mouth: Spot, unit: number, watch: (at: Spot) => void, left: (share: number) => void) {
      const { left: seaLeft, top: seaTop } = sea.getBoundingClientRect(), many = holes.length, few = many <= BITE
      const flock = holes.map((hole) => ({ hole, by: few ? -hole.getBoundingClientRect().x : Math.random() })).sort((a, b) => a.by - b.by)
      // What gets stuck is no dot.
      flock.push(...flock.splice(flock.findLastIndex(({ hole }) => /\w/.test(hole.textContent!)), 1))
      const mine = (air = document.createElement('div'))
      mine.className = 'air'
      mine.setAttribute('aria-hidden', 'true')
      const copies = flock.map(({ hole }) => {
        const copy = document.createElement('span'), { fontSize, fontWeight, letterSpacing, textTransform, color } = getComputedStyle(hole.parentElement!)
        copy.textContent = hole.textContent
        // Twice as large, and half of that when it lies in its place: letters that grow while they fly would get blurred.
        Object.assign(copy.style, { visibility: 'hidden', fontSize: `${parseFloat(fontSize) * 2}px`, fontWeight, textTransform, letterSpacing: letterSpacing === 'normal' ? '' : `${parseFloat(letterSpacing) * 2}px` })
        mine.append(copy)
        return { hole, copy, color }
      })
      sea.append(mine)
      // All of it is measured before anything moves.
      const range = document.createRange(), middle = ({ left, top, width, height }: DOMRect) => ({ x: left - seaLeft + width / 2, y: top - seaTop + height / 2 })
      const from = { x: mouth.x - seaLeft, y: mouth.y - seaTop }, gush = few ? Math.min(110, 640 / many) * (many - 1) : Math.min(2600, 640 + (many - BITE) * 9)
      const flights = copies.map((it, i) => {
        const home = middle(it.hole.getBoundingClientRect()), box = middle(it.copy.getBoundingClientRect())
        range.selectNodeContents(it.copy)
        const glyph = middle(range.getBoundingClientRect()), to = { x: home.x - (glyph.x - box.x) / 2, y: home.y - (glyph.y - box.y) / 2 }
        const far = Math.hypot(to.x - from.x, to.y - from.y), last = i > 0 && i === many - 1
        // To both sides in turn, so that one sees single letters and no heap. A fountain is higher and wider.
        const side = (i % 2 ? 1 : -1) * (15 + Math.random() * (few ? 45 : 110)), high = (60 + Math.random() * (few ? 90 : 190) + far * 0.12) * Math.max(0.8, unit)
        const at = (t: number): Spot => ({ x: from.x + (to.x - from.x) * t + side * Math.sin(Math.PI * t), y: from.y + (to.y - from.y) * t - high * 4 * t * (1 - t) })
        return { ...it, box, to, at, wait: (gush * (last ? i - 1 : i)) / Math.max(1, many - 1) + (last ? STUCK : 0), long: 560 + Math.min(260, far * 0.8) + Math.random() * 120, stage: 0 }
      })
      const LAND = 260, flight = ({ copy, box, to, at, long }: (typeof flights)[0]) => {
        const turns = (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.5 ? 360 : 720), steps = few ? 24 : 14, hops = Math.round((steps * LAND) / long)
        const frames: Keyframe[] = [], put = ({ x, y }: Spot, turn: number, sx: number, sy: number) => frames.push({ transform: `translate(${x - box.x}px,${y - box.y}px) rotate(${turn}deg) scale(${sx / 2},${sy / 2})` })
        for (let k = 0; k <= steps; k++) { const t = k / steps, size = 0.5 + 0.5 * t + 1.5 * Math.sin(Math.PI * t); put(at(t), turns * (1 - t), size, size) }
        // It lands on its feet, and hops once more.
        for (let k = 1; k <= hops; k++) { const t = k / hops, flat = Math.max(0, 1 - t * 3); put({ x: to.x, y: to.y - 7 * Math.sin(Math.PI * t) + flat * 2 }, 0, 1 + 0.35 * flat, 1 - 0.35 * flat) }
        copy.animate(frames, { duration: long + LAND, fill: 'both' })
        copy.style.visibility = ''
      }
      let start = 0, told = many
      await new Promise<void>((over) => {
        // Each one begins to move when it is its turn, so that never all of them have to be drawn.
        const tick = (time: number) => {
          if (!mine.isConnected) return over()
          const now = time - (start ||= time)
          let last: (typeof flights)[0] | undefined, landed = 0, waiting = 0
          for (const it of flights) {
            if (it.stage === 0 && now >= it.wait) { it.stage = 1; it.wait = now; flight(it) }
            // It has the color of its place once it is there.
            if (it.stage === 1 && now >= it.wait + it.long) { it.stage = 2; Object.assign(it.copy.style, { color: it.color, textShadow: 'none' }) }
            if (it.stage === 2 && now >= it.wait + it.long + LAND) { it.stage = 3; it.hole.className = 'whole-again'; it.copy.remove() }
            if (it.stage === 1) last = it
            if (it.stage === 3) landed++
            if (!it.stage) waiting++
          }
          if (last) { const { x, y } = last.at((now - last.wait) / last.long), it = sea.getBoundingClientRect(); watch({ x: x + it.left, y: y + it.top }) }
          // The one that is stuck does not count: it is a surprise.
          if (Math.max(0, waiting - 1) < told) left((told = Math.max(0, waiting - 1)) / many)
          if (landed === many) return over()
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
    },
  }
}
