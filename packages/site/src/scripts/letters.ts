/**
 * Letters that the shark bites out of the page and spits out again. The text stays what it is, for reading aloud, selecting and
 * searching: single letters are wrapped only while they are gone, and keep their place. What flies is a copy that nobody reads.
 */
export type Spot = { x: number; y: number }
interface Letter extends Spot { node: Text; at: number }

/** Every letter that one sees in `texts`, with its middle in the window. */
function read(texts: Element[]) {
  const all: Letter[] = [], range = document.createRange()
  for (const text of texts) {
    const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) for (let at = 0; at < node.length; at++) {
      if (!node.data[at]!.trim()) continue
      range.setStart(node, at)
      range.setEnd(node, at + 1)
      const { left, top, width, height } = range.getBoundingClientRect()
      if (width) all.push({ node, at, x: left + width / 2, y: top + height / 2 })
    }
  }
  return all
}
/** The mouth is wider than high. Below 1 a letter is in it. */
const away = ({ x, y }: Spot, mouth: Spot, unit: number) => Math.hypot((x - mouth.x) / 46, (y - mouth.y) / 33) / unit

/** So many letters make a hole that looks bitten. */
const MOST = 14
/** Where a shark has to bite that wants letters: at the best place around the finger, or else around the nearest letter that is not above `highest`. */
export function nearest(texts: Element[], here: Spot, unit: number, highest: number): Spot | undefined {
  const all = read(texts).filter(({ y }) => y > highest)
  // To jump up is more fun than to come out of the water below, so that may be a bit further.
  const far = (it: Spot) => Math.hypot(it.x - here.x, (it.y - here.y) * (it.y < here.y ? 0.6 : 1))
  const first = all.reduce<Letter | undefined>((best, it) => (best && far(best) <= far(it) ? best : it), undefined)
  if (!first) return
  const near = all.some((it) => away(it, here, unit) < 1) ? here : first
  let best: Spot = first, most = 0
  for (const x of [0, -14, 14, -28, 28]) for (const y of [0, -9, 9, -18, 18, -27, 27]) {
    const spot = { x: near.x + x * unit, y: Math.max(highest, near.y + y * unit) }, many = Math.min(MOST, all.filter((it) => away(it, spot, unit) < 1).length) - Math.hypot(x, y) / 20
    if (many > most) { best = spot; most = many }
  }
  return best
}

/** Takes the letters at `mouth` away. They come back with `restore`, or fly there one after the other. */
export function bite(texts: Element[], mouth: Spot, unit: number) {
  // What somebody has selected stays as it is.
  const eaten = read(getSelection()?.isCollapsed === false ? [] : texts).map((it) => ({ ...it, away: away(it, mouth, unit) })).filter((it) => it.away < 1).sort((a, b) => a.away - b.away).slice(0, MOST)
  // From the last one on, so that the places of the others stay right.
  const holes = [...eaten].sort((a, b) => b.at - a.at).map(({ node, at, x, y }) => {
    const hole = document.createElement('span')
    hole.className = 'hole'
    const letter = node.splitText(at)
    letter.splitText(1)
    letter.replaceWith(hole)
    hole.append(letter)
    return { hole, x, y }
  }).sort((a, b) => b.x - a.x)
  let air: HTMLElement | undefined

  return {
    count: holes.length,
    restore() {
      air?.remove()
      for (const { hole } of holes) {
        const parent = hole.parentNode
        hole.replaceWith(...hole.childNodes)
        parent?.normalize()
      }
    },
    /** Out of `mouth`, over `sea`, which cuts off what gets out of it, so that nothing makes the page wider. Tells `watch` where the last one is. */
    async spit(sea: HTMLElement, mouth: Spot, unit: number, watch: (at: Spot) => void) {
      const { left, top } = sea.getBoundingClientRect()
      air = document.createElement('div')
      air.className = 'air'
      air.setAttribute('aria-hidden', 'true')
      const copies = holes.map(({ hole }) => {
        const copy = document.createElement('span'), { fontSize, fontWeight, letterSpacing, textTransform } = getComputedStyle(hole), size = parseFloat(fontSize)
        copy.textContent = hole.textContent
        // Twice as large, and half of that when it lies in its place: letters that grow while they fly would get blurred.
        Object.assign(copy.style, { fontSize: `${size * 2}px`, fontWeight, textTransform, letterSpacing: letterSpacing === 'normal' ? '' : `${parseFloat(letterSpacing) * 2}px` })
        air!.append(copy)
        return copy
      })
      sea.append(air)
      // All of it is measured before anything moves.
      const flights = holes.map(({ hole }, i) => {
        const range = document.createRange(), middle = ({ left: l, top: t, width, height }: DOMRect) => ({ x: l - left + width / 2, y: t - top + height / 2 })
        const home = middle(hole.getBoundingClientRect()), copy = copies[i]!, box = middle(copy.getBoundingClientRect())
        range.selectNodeContents(copy)
        const glyph = middle(range.getBoundingClientRect()), off = { x: (glyph.x - box.x) / 2, y: (glyph.y - box.y) / 2 }
        return { hole, copy, box, to: { x: home.x - off.x, y: home.y - off.y } }
      })
      const from = { x: mouth.x - left, y: mouth.y - top }, gap = Math.min(110, 640 / flights.length)
      const all = flights.map(({ hole, copy, box, to }, i) => {
        const far = Math.hypot(to.x - from.x, to.y - from.y), long = 560 + Math.min(260, far * 0.8) + Math.random() * 120, land = 260
        const high = (60 + Math.random() * 90 + far * 0.12) * Math.max(0.8, unit), turns = (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.5 ? 360 : 720)
        // To both sides in turn, so that one sees single letters and no heap.
        const side = (i % 2 ? 1 : -1) * (15 + Math.random() * 45)
        const at = (t: number): Spot => ({ x: from.x + (to.x - from.x) * t + side * Math.sin(Math.PI * t), y: from.y + (to.y - from.y) * t - high * 4 * t * (1 - t) })
        const frames: Keyframe[] = [], put = ({ x, y }: Spot, turn: number, sx: number, sy: number) => frames.push({ transform: `translate(${x - box.x}px,${y - box.y}px) rotate(${turn}deg) scale(${sx / 2},${sy / 2})` })
        for (let k = 0; k <= 24; k++) { const t = k / 24, size = 0.5 + 0.5 * t + 1.5 * Math.sin(Math.PI * t); put(at(t), turns * (1 - t), size, size) }
        // It lands on its feet, and hops once more.
        const steps = Math.round((24 * land) / long)
        for (let k = 1; k <= steps; k++) { const t = k / steps, flat = Math.max(0, 1 - t * 3); put({ x: to.x, y: to.y - 7 * Math.sin(Math.PI * t) + flat * 2 }, 0, 1 + 0.35 * flat, 1 - 0.35 * flat) }
        // One got stuck, and comes when nobody expects it any more.
        const wait = i * gap + (i && i === flights.length - 1 ? 420 : 0), motion = copy.animate(frames, { delay: wait, duration: long + land, fill: 'both' })
        copy.style.visibility = 'hidden'
        return { wait, long, at, done: (async () => {
          setTimeout(() => (copy.style.visibility = ''), wait)
          // It has the color of its place once it is there.
          setTimeout(() => Object.assign(copy.style, { color: getComputedStyle(hole.parentElement!).color, textShadow: 'none' }), wait + long)
          await motion.finished
          hole.className = ''
          copy.remove()
        })() }
      })
      const start = performance.now(), look = () => {
        const now = performance.now() - start, last = all.findLast(({ wait }) => wait <= now)!
        if (!air!.isConnected || now > last.wait + last.long) return
        const { x, y } = last.at(Math.min(1, (now - last.wait) / last.long)), it = sea.getBoundingClientRect()
        watch({ x: x + it.left, y: y + it.top })
        requestAnimationFrame(look)
      }
      look()
      await Promise.all(all.map(({ done }) => done))
    },
  }
}
