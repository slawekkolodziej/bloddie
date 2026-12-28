/** Shows what an optimized file has in it. For the format see docs/compiled-files.md. */
import { unpack } from '../../../tiny/src/draw.ts'
import { headOf, moreOf } from '../../../tiny/src/head.ts'

/** Either the page's own HTML and CSS, or a compiled file and which player it is for. */
export type Inside = { code: string } | { file: Blob; build: string }

type Box = [left: number, top: number, right: number, bottom: number]
type Span = [from: number, to: number]
interface Path { d: string; box: Box; points: number; times: number[] }
/** `changes`: at which moments, by what does. */
interface Row { kind: string; path?: Path; image?: number; paint?: string; pen?: number; spans: Span[]; changes: Map<string, number[]> }

/** Walks along the tape as packages/tiny/src/draw.ts does, but only takes the first of all numbers, and the moments. */
function read(bytes: Uint8Array<ArrayBuffer>) {
  const { first, last, streams } = headOf(bytes), tape = unpack(bytes, streams, streams[1]!), rows: Row[] = []
  let at = 6, keys = 0
  const what = () => tape[at++]!
  const many = <T>(n: number, f: () => T) => Array.from({ length: n }, f)
  const time = () => tape[6 + what()]! / 64
  const grid = () => { const code = what(); return code ? 2 ** (7 - code) : 1 / 255 }
  function track(step: number) {
    const d = what(), n = what(), times = n > 1 ? many(n, time) : []
    if (n > 1) at += n - 1
    keys += times.length
    const from = at
    at += n * d
    return { times, numbers: tape.slice(from, from + d).map((it) => it * step), all: () => tape.slice(from, from + n * d).map((it) => it * step) }
  }
  function value() {
    const n = what(), step = grid(), all = many(n, () => track(step))
    return { times: all.flatMap((it) => it.times), numbers: all.flatMap((it) => it.numbers) }
  }
  const links: number[][] = []
  at = tape[3]!
  while (at < tape[4]!) { const flags = what(); links.push([1, 2, 4, 8, 16].flatMap((bit) => flags & bit ? value().times : [])) }

  const paths: Path[] = []
  if (tape[4]! < tape[5]!) for (at = tape[tape[4]!]!; at < tape[5]!;) {
    const step = grid(), verbs: number[] = []
    for (let run; (run = what());) verbs.push(...Array<number>(run >> 2).fill(run & 3))
    const { times, all } = track(step), numbers = all(), size = verbs.reduce((sum, it) => sum + [2, 2, 6, 0][it]!, 0)
    // A shape may begin as nothing: its picture is from when it is largest.
    let best = 0, box: Box = [0, 0, 0, 0], most = -1
    for (let from = 0; from < numbers.length; from += size || 1) {
      const xs = numbers.slice(from, from + size).filter((_, i) => i % 2 === 0), ys = numbers.slice(from, from + size).filter((_, i) => i % 2)
      const it: Box = [xs, ys].map((all) => all.reduce((a, b) => Math.min(a, b), Infinity)).concat([xs, ys].map((all) => all.reduce((a, b) => Math.max(a, b), -Infinity))) as Box
      const large = it[2] - it[0] + it[3] - it[1]
      if (large > most) [best, box, most] = [from, it, large]
    }
    // Where it ends at its start, that is one point.
    let i = best, points = 0, began = ''
    const d = verbs.map((verb) => {
      const own = numbers.slice(i, i += [2, 2, 6, 0][verb]!).map((it) => Math.round(it * 100) / 100), to = own.slice(-2).join(' ')
      if (!verb) began = to
      if (verb < 3 && (!verb || to !== began)) points++
      return 'MLCZ'[verb]! + own.join(' ')
    }).join('')
    paths.push({ d, box, points, times })
  }

  interface Around { spans: Span[]; changes: Map<string, number[]>; mask: boolean }
  const add = (all: Map<string, number[]>, name: string, times: number[]) => times.length ? new Map(all).set(name, [...(all.get(name) ?? []), ...times]) : all
  function steps(all: Map<string, number[]>) {
    for (let code; (code = what());) if (code === 1) all = add(all, 'moves', links[what()]!); else at += code > 2 ? 6 : 2
    return all
  }
  function inside(end: number, around: Around) { while (at < end) node(what(), what(), around) }
  function node(kind: number, end: number, around: Around) {
    let { spans, changes, mask } = around
    if (kind === 1) {
      const turns = many(what(), time), own: Span[] = []
      for (let i = 0; i < turns.length; i += 2) own.push([turns[i]!, turns[i + 1] ?? last])
      spans = own.flatMap(([a, b]) => spans.map(([c, d]): Span => [Math.max(a, c), Math.min(b, d)])).filter(([a, b]) => a < b)
    } else if (kind === 2) changes = steps(changes)
    else if (kind === 3) {
      changes = add(changes, 'fades', value().times)
      const flags = what()
      what()
      for (let i = flags >> 1; i--;) { const shadow = what() % 3; for (let k = shadow ? 3 : 1; k--;) changes = add(changes, 'changes its effect', value().times) }
    } else if (kind < 6) {
      const own = steps(changes), path = paths[what()]!
      rows.push({ kind: 'mask', path, spans, changes: add(own, 'changes shape', path.times) })
    } else if (kind === 6) { what(); mask = true }
    else if (kind === 8) {
      changes = add(changes, 'fades', value().times)
      rows.push({ kind: 'image', image: what(), spans, changes })
      at = end
    } else {
      const flags = what(), path = paths[what()]!
      what()
      changes = add(changes, 'changes shape', path.times)
      if (flags & 2) changes = add(changes, 'fades', value().times)
      let pen: number | undefined
      if (flags & 16) {
        at += 2
        const width = value()
        pen = width.numbers[0]
        changes = add(changes, 'gets thicker or thinner', width.times)
        if (flags & 32) for (let k = 3; k--;) changes = add(changes, 'draws itself', value().times)
        if (flags & 64) for (let k = 2; k--;) changes = add(changes, 'moves its dashes', value().times)
      }
      const { times, numbers } = value(), i = flags & 4 ? Math.floor(numbers.length / 10) * 5 + 1 : 0
      changes = add(changes, 'changes color', times)
      if (flags & 4) for (let k = flags & 8 ? 2 : 1; k--;) changes = add(changes, 'moves its gradient', value().times)
      rows.push({ kind: mask ? 'mask' : pen === undefined ? 'shape' : 'line', path, pen, paint: `rgb(${numbers.slice(i, i + 3).map((it) => Math.round(it * 255)).join(' ')})`, spans, changes })
      at = end
    }
    inside(end, { spans, changes, mask })
  }
  at = tape[5]!
  inside(tape.length, { spans: [[first, last]], changes: new Map(), mask: false })
  return { first, last, rows, keys, paths: paths.length }
}

const element = <K extends keyof HTMLElementTagNameMap>(name: K, className = '', ...inside: (string | Node)[]) => {
  const it = document.createElement(name)
  it.className = className
  it.append(...inside)
  return it
}
function svg(name: string, attributes: Record<string, string | number>, ...inside: Node[]) {
  const it = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) it.setAttribute(key, `${value}`)
  it.append(...inside)
  return it
}
const kb = (n: number) => n < 1000 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`
const count = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`

function parts(all: [name: string, bytes: number][], packed: number) {
  const whole = all.reduce((sum, [, bytes]) => sum + bytes, 0), table = element('table', 'sizes')
  for (const [name, bytes] of all) if (bytes) {
    const bar = element('i')
    bar.style.width = `${(bytes / whole) * 100}%`
    table.append(element('tr', '', element('th', '', name, bar), element('td', '', kb(bytes))))
  }
  table.append(element('tr', 'total', element('th', '', 'unpacked'), element('td', '', kb(whole))), element('tr', '', element('th', '', 'as it is sent'), element('td', '', kb(packed))))
  return table
}

/** More than these nobody looks at. */
const MOST = 300

function drawing({ kind, path, image, paint, pen, spans, changes }: Row, first: number, last: number, pictures: Map<number, Promise<ImageBitmap>>) {
  const line = element('li')
  if (path) {
    const { box: [x, y, right, bottom], d } = path, edge = pen ?? 0, size = Math.max(right - x, bottom - y) + edge || 1
    line.append(svg('svg', { viewBox: `${x - edge / 2} ${y - edge / 2} ${right - x + edge || 1} ${bottom - y + edge || 1}`, 'aria-hidden': 'true' }, svg('path', kind === 'mask' ? { d, fill: 'none', stroke: '#f4ece3', 'stroke-width': size / 24, 'stroke-dasharray': size / 12 } : pen === undefined ? { d, fill: paint! } : { d, fill: 'none', stroke: paint!, 'stroke-width': Math.max(pen, size / 40) })))
  } else {
    // Not an <img>: the page allows none from a blob.
    const canvas = Object.assign(element('canvas'), { width: 96, height: 80 })
    pictures.get(image!)?.then((it) => {
      const scale = Math.min(96 / it.width, 80 / it.height), [w, h] = [it.width * scale, it.height * scale]
      canvas.getContext('2d')!.drawImage(it, (96 - w) / 2, (80 - h) / 2, w, h)
    }, () => {})
    line.append(canvas)
  }
  line.append(element('p', '', element('b', '', path ? `${kind}, ${count(path.points, 'point')}` : kind), element('small', '', [...changes.keys()].join(', ') || 'stays as it is')))
  const place = (t: number) => Math.round(Math.min(1, Math.max(0, (t - first) / (last - first || 1))) * 1e4) / 10
  const marks = [...new Set([...changes.values()].flat().filter((t) => t >= first && t <= last && spans.some(([a, b]) => t >= a && t <= b)).map(place))]
  line.append(svg('svg', { class: 'time', viewBox: '0 0 1000 1', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('path', { class: 'there', d: spans.map(([a, b]) => `M${place(a)} 0H${place(b)}V1H${place(a)}Z`).join('') }),
    svg('path', { class: 'marks', d: marks.map((x) => `M${x} 0V1`).join('') })))
  return line
}

/** Fills `into`. Answers what has to be done when that goes away. */
export async function xray(inside: Inside, into: HTMLElement, position: HTMLInputElement) {
  if ('code' in inside) {
    // Without what is the same for all files.
    const lines = inside.code.replace(/(?<=\})(?=[^}\s])|(?<=>)(?=<)|(?<=<style>)/g, '\n').split('\n').filter((line) => !/bloddie-player(\[|:not)|bloddie-seen/.test(line)).join('\n'), short = lines.slice(0, 6000)
    into.replaceChildren(element('div', '', element('p', '', 'The browser can play this animation without any player. So your file has become HTML for the shapes, and CSS for how they move.')),
      Object.assign(element('pre', '', short, short.length < lines.length ? '\n…' : ''), { tabIndex: 0 }))
    return () => {}
  }
  const bytes = new Uint8Array(await new Response(inside.file.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
  const { streams, words } = headOf(bytes), end = streams[4]!, start = words[0] && words[10] ? end + words[10] : bytes.length
  const sizes = [1, 2, 3, 4].map((i) => streams[i]! - streams[i - 1]!), images: [string, number] = ['images', bytes.length - start]
  if (/^(acts|reel)/.test(inside.build)) {
    // How fine its points are comes first, and then how many steps there are. Both are numbers of 7 bits per byte.
    let at = streams[0]!, steps = 0, k = 1
    while (bytes[at++]! > 127);
    do { steps += (bytes[at]! & 127) * k; k *= 128 } while (bytes[at++]! > 127)
    into.replaceChildren(element('div', '',
      element('p', '', 'A Rive file can react to the pointer and to your code, so nobody can know all its frames in advance. It has become a small program instead: a list of sums, and of shapes to draw with their results.'),
      element('p', '', `This one has ${count(steps, 'step')}. For each frame, the player goes through them from top to bottom.`)),
    parts([['which numbers each step takes', sizes[0]!], ['the numbers', sizes[1]!], ['points of the shapes', sizes[2]!], ['what each step does', sizes[3]!], ['the state machine', words[0]! * 4], ['names and settings', 40 + start - end], images], inside.file.size))
    return () => {}
  }
  const { first, last, rows, keys, paths } = read(bytes), pictures = new Map<number, Promise<ImageBitmap>>()
  let at = start
  for (const [index, , size] of (moreOf(bytes.subarray(end, start)).images ?? []) as [number, number, number][]) {
    pictures.set(index, createImageBitmap(new Blob([bytes.subarray(at, at + size)])))
    at += size
  }
  const now = element('i', 'now'), list = element('ol', '', ...rows.slice(0, MOST).map((it) => drawing(it, first, last, pictures)))
  list.prepend(now)
  into.replaceChildren(element('div', '',
    element('p', '', 'Your file describes layers and effects, and a player has to work out the picture from them in each frame. The build has done that already. What is left is a list: what to draw, from back to front, and when it changes.'),
    element('p', '', `This one draws ${count(rows.length, 'thing')} with ${count(paths, 'shape')} and ${count(keys, 'keyframe')}.`),
    parts([['what to draw', sizes[0]!], ['when it changes', sizes[1]!], ['places, colors and sizes', sizes[2]!], ['points of the shapes', sizes[3]!], ['size, length and settings', streams[0]! + start - end], images], inside.file.size)),
  element('div', '', Object.assign(element('div', 'drawings', list), { tabIndex: 0, role: 'region', ariaLabel: 'What the file draws' }), element('p', 'fine', `The dark bar is as long as something is there. Each red mark is a moment at which it changes.${rows.length > MOST ? ` These are the first ${MOST}.` : ''}`)))
  let next = 0
  const follow = () => { now.style.setProperty('--at', position.value); next = requestAnimationFrame(follow) }
  follow()
  return () => cancelAnimationFrame(next)
}
