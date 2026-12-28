/**
 * A picture of a state machine: states in rows by how many transitions they are away from the first, transitions as arrows. Each arrow that passes
 * other rows goes through a gap between their boxes.
 */
import type { Machine, Way } from './machine.ts'

const [HEIGHT, BETWEEN, EDGE] = [32, 46, 10]
const NS = 'http://www.w3.org/2000/svg'

function svg<K extends keyof SVGElementTagNameMap>(tag: K, props: Record<string, string | number> = {}, ...children: (Node | string)[]): SVGElementTagNameMap[K] {
  const it = document.createElementNS(NS, tag)
  for (const [name, value] of Object.entries(props)) it.setAttribute(name, `${value}`)
  it.append(...children)
  return it
}

interface Box {
  name: string
  row: number
  /** Its middle. */
  x: number
  top: number
}
/** All transitions from one state to another, as one arrow. */
interface Arrow {
  from: Box
  to: Box
  ways: Way[]
}

let ruler: CanvasRenderingContext2D | undefined
function shorten(text: string, width: number): string {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = '13px system-ui, sans-serif'
  if (ruler.measureText(text).width <= width) return text
  let end = text.length
  while (end > 1 && ruler.measureText(`${text.slice(0, end)}…`).width > width) end--
  return `${text.slice(0, end).trimEnd()}…`
}

export interface Does {
  /** Somebody has chosen a state. Without this, nobody can. */
  state?: (name: string) => void
  /** Somebody has chosen an arrow. */
  ways(ways: Way[]): void
  /** Somebody points at an arrow, or no longer does. */
  about(ways: Way[] | undefined): void
}

export class Chart {
  readonly root: SVGSVGElement
  #boxes = new Map<string, SVGGElement>()
  #places = new Map<string, Box>()
  #arrows = new Map<string, SVGGElement>()
  #now: string | undefined

  constructor(machine: Machine, width: number, does: Does) {
    const { boxes, arrows, wide, height } = layout(machine, width)
    this.root = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'chart', role: 'group', 'aria-label': 'States' })
    const lines = svg('g', { 'aria-hidden': 'true' })
    this.root.append(lines)
    for (const [i, { d, tip }] of routes(arrows, boxes, wide, width).entries()) {
      const { from, to, ways } = arrows[i]!
      const it = svg('g', { class: `arrow${ways[0]!.global ? ' global' : ''}` }, svg('path', { class: 'hit', d }), svg('path', { class: 'shaft', d }), svg('path', { class: 'tip', d: tip }))
      it.onclick = () => does.ways(ways)
      // The picture can also scroll below a pointer that rests.
      it.onpointermove = ({ movementX, movementY }) => (movementX || movementY) && does.about(ways)
      it.onpointerleave = () => does.about(undefined)
      this.#arrows.set(key(from.name, to.name), it)
      lines.append(it)
    }
    for (const box of boxes) {
      const { name, x, top } = box
      const state = machine.states.find((it) => it.name === name)!
      const it = svg('g', { class: `state${state.global ? ' global' : ''}`, transform: `translate(${x - wide / 2} ${top})` },
        svg('title', {}, state.global ? `${name}: its transitions count in any state` : name),
        svg('rect', { width: wide, height: HEIGHT, rx: 7 }),
        ...(state.final ? [svg('rect', { x: 3, y: 3, width: wide - 6, height: HEIGHT - 6, rx: 5, class: 'final' })] : []),
        ...(name === machine.initial ? [svg('circle', { cx: 0, cy: HEIGHT / 2, r: 4, class: 'first' })] : []),
        svg('text', { x: wide / 2, y: HEIGHT / 2 + 4.5, 'text-anchor': 'middle' }, shorten(state.global ? 'any state' : name, wide - 16)))
      const choose = does.state
      if (!state.global && choose) {
        for (const [attribute, value] of Object.entries({ role: 'button', tabindex: 0, 'aria-label': `Jump to ${name}` })) it.setAttribute(attribute, `${value}`)
        it.onclick = () => choose(name)
        it.onkeydown = (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          choose(name)
        }
      }
      this.#boxes.set(name, it)
      this.#places.set(name, box)
      this.root.append(it)
    }
  }

  /** Lights a state, and what leads on from it. */
  show(name: string | undefined, global: string | undefined) {
    const before = this.#now
    this.#now = name
    if (before !== undefined) this.#boxes.get(before)?.removeAttribute('aria-current')
    if (name !== undefined) this.#boxes.get(name)?.setAttribute('aria-current', 'true')
    for (const [id, it] of this.#arrows) {
      const [from] = JSON.parse(id)
      it.classList.toggle('open', from === name)
      if (from === name || from === global) it.dataset.now = ''
      else delete it.dataset.now
    }
  }

  /** Flashes the arrow that was just taken. */
  flash(from: string, to: string, global: string | undefined) {
    const it = this.#arrows.get(key(from, to)) ?? (global === undefined ? undefined : this.#arrows.get(key(global, to)))
    it?.animate([{ color: 'var(--accent)', strokeWidth: '3.5px' }, { color: 'var(--accent)', strokeWidth: '3.5px', offset: 0.6 }, {}], 900)
  }

  /** From where to where a state goes, in pixels from the top. */
  place(name: string): [top: number, bottom: number] | undefined {
    const it = this.#places.get(name)
    return it && [it.top, it.top + HEIGHT]
  }
}

const key = (from: string, to: string) => JSON.stringify([from, to])

function layout({ states, ways, initial }: Machine, width: number) {
  const names = [...new Set(states.map(({ name }) => name))]
  const global = states.find((it) => it.global)?.name
  const first = names.includes(initial) ? initial : names[0]!
  const targets = new Map<string, string[]>()
  for (const { from, to } of ways) if (names.includes(to) && from !== to) targets.set(from, [...(targets.get(from) ?? []), to])
  const rank = new Map<string, number>()
  const walk = (start: string, at: number) => {
    if (rank.has(start)) return
    rank.set(start, at)
    const queue = [start]
    for (const name of queue) {
      for (const to of targets.get(name) ?? []) {
        if (rank.has(to)) continue
        rank.set(to, rank.get(name)! + 1)
        queue.push(to)
      }
    }
  }
  if (global !== undefined && global !== first) rank.set(global, 0)
  walk(first, rank.size)
  // What only the global one leads to, and what nothing does.
  for (const to of targets.get(global ?? '') ?? []) walk(to, 2)
  for (const name of names) walk(name, Math.max(...rank.values()) + 1)

  const per = width >= 400 ? 3 : 2
  const gap = per === 3 ? 34 : 44
  const inner = width - 2 * EDGE
  const wide = Math.min(132, Math.floor((inner - (per - 1) * gap) / per))
  const boxes: Box[] = []
  const found = new Map<string, Box>()
  let row = 0
  for (const level of [...new Set(rank.values())].sort((a, b) => a - b)) {
    const middle = (name: string) => {
      const above = ways.filter(({ from, to }) => to === name && found.has(from)).map(({ from }) => found.get(from)!.x)
      return above.length ? above.reduce((sum, x) => sum + x, 0) / above.length : width / 2
    }
    const own = names.filter((name) => rank.get(name) === level).map((name) => [name, middle(name)] as const).sort((a, b) => a[1] - b[1])
    // Rows as even as they can be.
    const rows = Math.ceil(own.length / per)
    for (let i = 0; i < rows; i++) {
      const some = own.slice(Math.round((i * own.length) / rows), Math.round(((i + 1) * own.length) / rows))
      const start = width / 2 - ((some.length - 1) * (wide + gap)) / 2
      some.forEach(([name], at) => {
        const box = { name, row, x: start + at * (wide + gap), top: EDGE + row * (HEIGHT + BETWEEN) }
        boxes.push(box)
        found.set(name, box)
      })
      row++
    }
  }
  const arrows = new Map<string, Arrow>()
  for (const way of ways) {
    const [from, to] = [found.get(way.from), found.get(way.to)]
    if (!from || !to) continue
    const id = key(way.from, way.to)
    const known = arrows.get(id)
    if (known) known.ways.push(way)
    else arrows.set(id, { from, to, ways: [way] })
  }
  return { boxes, arrows: [...arrows.values()], wide, height: 2 * EDGE + row * HEIGHT + (row - 1) * BETWEEN + 6 }
}

/** Lines for the arrows, in their order. */
function routes(arrows: Arrow[], boxes: Box[], wide: number, width: number) {
  // Where on its side of a box each end is, so that no two are at the same place.
  const sides = new Map<string, { arrow: Arrow; end: 'from' | 'to'; other: number }[]>()
  const sideOf = ({ from, to }: Arrow, end: 'from' | 'to') => {
    if (from.row === to.row) return from.x <= to.x ? 'bottom' : 'top'
    return to.row > from.row === (end === 'from') ? 'bottom' : 'top'
  }
  for (const arrow of arrows) {
    if (arrow.from === arrow.to) continue
    for (const end of ['from', 'to'] as const) {
      const id = key(arrow[end].name, sideOf(arrow, end))
      sides.set(id, [...(sides.get(id) ?? []), { arrow, end, other: arrow[end === 'from' ? 'to' : 'from'].x }])
    }
  }
  const ports = new Map<string, number>()
  const port = (arrow: Arrow, end: string) => `${key(arrow.from.name, arrow.to.name)}${end}`
  for (const some of sides.values()) {
    some.sort((a, b) => a.other - b.other || (a.end === 'from' ? -1 : 1))
    const step = Math.min(14, (wide - 20) / some.length)
    some.forEach(({ arrow, end }, i) => ports.set(port(arrow, end), arrow[end].x + (i - (some.length - 1) / 2) * step))
  }
  const passed = new Map<string, number>()
  return arrows.map((arrow) => {
    const { from, to } = arrow
    if (from === to) {
      const [x, y] = [from.x + wide / 2, from.top + HEIGHT / 2]
      return { d: `M${x} ${y - 8}c16 -10 16 26 0 16`, tip: tipAt(x, y + 8, -1, 0) }
    }
    const [x1, x2] = [ports.get(port(arrow, 'from'))!, ports.get(port(arrow, 'to'))!]
    const y = (box: Box, side: string) => (side === 'bottom' ? box.top + HEIGHT : box.top)
    const [y1, y2] = [y(from, sideOf(arrow, 'from')), y(to, sideOf(arrow, 'to'))]
    if (from.row === to.row) {
      const [way, bend] = [from.x <= to.x ? 1 : -1, 14 + Math.min(12, Math.abs(x2 - x1) / 24)]
      return { d: `M${x1} ${y1}C${x1} ${y1 + way * bend} ${x2} ${y2 + way * bend} ${x2} ${y2 + way * 5}`, tip: tipAt(x2, y2, 0, -way) }
    }
    const down = to.row > from.row ? 1 : -1
    const points: [number, number][] = [[x1, y1]]
    for (let row = from.row + down; row !== to.row; row += down) {
      const others = boxes.filter((it) => it.row === row).sort((a, b) => a.x - b.x)
      const straight = x1 + ((x2 - x1) * (row - from.row)) / (to.row - from.row)
      // The outer ones are as wide as there is room.
      const gaps = [others[0]!.x - wide / 2 - 14, ...others.slice(1).map(({ x }, i) => (x + others[i]!.x) / 2), others.at(-1)!.x + wide / 2 + 14]
        .map((x) => Math.min(width - 5, Math.max(5, x)))
      const x = gaps.sort((a, b) => Math.abs(a - straight) - Math.abs(b - straight))[0]!
      const id = `${row} ${x}`
      const lane = passed.get(id) ?? 0
      passed.set(id, lane + 1)
      // 0, 4, -4, 8, …
      const shifted = Math.min(width - 3, Math.max(3, x + (lane % 2 ? 1 : -1) * Math.ceil((lane % 6) / 2) * 4))
      const top = others[0]!.top
      points.push([shifted, down > 0 ? top : top + HEIGHT], [shifted, down > 0 ? top + HEIGHT : top])
    }
    points.push([x2, y2 - down * 5])
    const d = points.map(([x, y], i) => {
      if (!i) return `M${x} ${y}`
      const [px, py] = points[i - 1]!
      const half = (y + py) / 2
      return px === x ? `V${y}` : `C${px} ${half} ${x} ${half} ${x} ${y}`
    }).join('')
    return { d, tip: tipAt(x2, y2, 0, down) }
  })
}

/** An arrowhead that ends there and points along `dx`, `dy`. */
const tipAt = (x: number, y: number, dx: number, dy: number) => `M${x} ${y}L${x - 7 * dx - 3.5 * dy} ${y - 7 * dy - 3.5 * dx}L${x - 7 * dx + 3.5 * dy} ${y - 7 * dy + 3.5 * dx}Z`
