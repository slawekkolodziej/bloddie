/** The stage of Try and of the benchmark: Bloddie, another player, or both at the same place with a line between them. */
import type { Contest, Film, Steer } from './contestants.ts'
import type { Player } from './players.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const bed = by('bed'), frame = by<HTMLInputElement>('frame'), toggle = by('toggle'), paper = by('paper'), split = by('split')
const built = by<HTMLInputElement>('built'), rival = by<HTMLSelectElement>('rival')
const tabs = { ours: by('ours'), other: by('other'), compare: by('compare') }
const labels = [by('left'), by('right')]
type View = keyof typeof tabs

/** All of it since the start. The stage shows what a second adds. */
export interface Reading {
  /** Frames that all animations together have drawn. */
  frames: number
  /** How many animations draw now. */
  many: number
  /** Times that the display called the page. Who draws on the page shows nothing new without a call. */
  calls?: number
  /** Milliseconds that the player has worked. */
  busy?: number
}
/** Something that plays on the bed. `part` is 0 at the first frame and 1 at the last. */
export interface Side extends Steer {
  node: HTMLElement
  ready: Promise<unknown>
  read(): Promise<Reading | undefined>
}
export interface Show {
  /** A worker owns its canvas for life, so each call makes a new one. One of the two is always there. */
  original?: () => Side
  optimized?: () => Side
  /** For a visitor who asks for an optimized version that nobody makes yet. */
  prepare?: () => void
  /** What each of the other players gets, and how many they play at once. */
  films: (player: Player) => Film[]
  many: number
  /** Those that can play these files. */
  rivals: Player[]
  /** A state machine decides for itself what comes next, so nobody can seek in it. */
  free?: boolean
}

export const nameOf = ({ title, note }: Player) => `${title} (${note})`
type Name = 'original' | 'optimized' | 'other'
let show: Show | undefined
let view: View = 'ours'
let sides: Partial<Record<Name, Side>> = {}
let playing = true
let clock = 0
/** Each arrangement has a number, so that one which waited knows if it is still wanted. */
let turns = 0
/** The visitor has turned the optimized version off. Files that have both versions from the start, as in the benchmark, begin with the original then. */
let off = false
/** Called when the visitor has chosen another player. */
let chose = () => {}
export const onRival = (call: () => void) => (chose = call)
export const rivals = () => show?.rivals ?? []
export const chosen = () => rivals().find((it) => it.name === rival.value)

/** Another player, in a page of its own. Nothing of it is loaded before. */
export function framed(player: Player, films: Film[], many: number): Side {
  const node = document.createElement('iframe')
  let contest: Contest | undefined, steer: ReturnType<Contest['steer']> | undefined
  node.title = nameOf(player)
  node.src = '/bench/frame'
  // Two of them draw in a worker, which doesn't wait for the page.
  const waits = !(player.ours || player.name.endsWith('worker'))
  return {
    node,
    ready: new Promise((done) => (node.onload = done)).then(async () => {
      // The bed shows through, in black or white.
      node.contentDocument!.documentElement.style.background = 'none'
      contest = (node.contentWindow as unknown as { contest: Contest }).contest
      await contest.start(player.name, films, many)
      steer = contest.steer()
      if (node.style.visibility) steer.run?.(false)
    }),
    read: async () => steer && { frames: await steer.drawn(), many: await steer.among?.() ?? many, ...(waits && { calls: contest!.ticks() }) },
    get run() { return steer?.run },
    get seek() { return steer?.seek },
    get at() { return steer?.at },
    get set() { return steer?.set },
  }
}

const mine = (): Name => built.checked && show?.optimized ? 'optimized' : 'original'
const seen = (): Name[] => view === 'compare' ? [mine(), 'other'] : [view === 'ours' ? mine() : 'other']
/** What the visitor has set in the state machine. Who plays later hears of it, too. */
const told = new Map<string, boolean | number | string>()
export function tell(name: string, value?: boolean | number | string) {
  if (value !== undefined) told.set(name, value)
  for (const it of seen()) sides[it]?.set?.(name, value)
}
function make(name: Name) {
  const side = name === 'other' ? framed(chosen()!, show!.films(chosen()!), show!.many) : show![name]!()
  void side.ready.then(() => told.forEach((value, input) => side.set?.(input, value)), () => {})
  return side
}
function seat(name: Name) {
  const side = sides[name] ??= make(name)
  side.node.classList.toggle('theirs', name === 'other')
  if (side.node.parentNode !== bed) bed.append(side.node)
  return side
}
function unseat(name: Name) {
  sides[name]?.node.remove()
  delete sides[name]
}

function play(on: boolean) {
  playing = on
  toggle.textContent = on ? 'pause' : 'play'
  cancelAnimationFrame(clock)
  const all = seen().map((name) => sides[name]), first = all[0]
  for (const side of all) side?.run?.(on)
  const tick = () => {
    if (first?.at) frame.value = `${first.at()}`
    clock = requestAnimationFrame(tick)
  }
  if (on) tick()
}

/** Shows what the chosen tab is about, at the moment where the last one was. */
async function arrange() {
  const turn = ++turns, at = Number(frame.value)
  cancelAnimationFrame(clock)
  for (const [name, tab] of Object.entries(tabs)) tab.ariaPressed = `${name === view}`
  bed.classList.toggle('compare', view === 'compare')
  split.hidden = labels[1]!.hidden = view !== 'compare'
  built.parentElement!.hidden = view === 'other'
  rival.hidden = view === 'ours'
  if (!show) return
  const names = seen()
  // Two state machines are only the same if they start together.
  if (view === 'compare' && show.free) names.forEach(unseat)
  const all = names.map(seat)
  for (const side of Object.values(sides)) {
    side.node.style.visibility = all.includes(side) ? '' : 'hidden'
    side.run?.(false)
  }
  before = []
  names.forEach((name, i) => say(i, name === 'other' ? nameOf(chosen()!) : `Bloddie, ${name}`, '–'))
  measure()
  const went = await Promise.allSettled(all.map(({ ready }) => ready))
  if (turn !== turns) return
  // Not every browser has what every player needs, and not every player reads every file.
  went.forEach((it, i) => { if (it.status === 'rejected') say(i, undefined, `It doesn't play here${(it.reason as Error | undefined)?.message ? `: ${(it.reason as Error).message}` : '.'}`) })
  frame.disabled = !!show.free || all.some((it) => !it.seek)
  for (const side of all) side.run?.(false)
  if (!frame.disabled) for (const side of all) side.seek!(at)
  play(playing)
}

function say(i: number, name: string | undefined, rate: string, cost = '') {
  const [who, fps, ms] = labels[i]!.children
  if (name) who!.textContent = name
  fps!.textContent = rate
  ms!.textContent = cost
}

function wait(busy: boolean) {
  // Without two versions there is nothing to choose.
  built.disabled = busy || !(show?.optimized ? show.original : show?.prepare)
  by('state').textContent = busy ? 'preparing' : 'optimized'
  built.parentElement!.ariaBusy = `${busy}`
}

/** Bloddie's tags don't load what is out of view, and whoever waits for all of them would wait until somebody scrolls. */
export const inView = () => bed.scrollIntoView({ block: 'nearest', behavior: 'instant' })

/** Another file, or other players. The chosen tab stays. `busy`: somebody makes the optimized version already. */
export function load(next: Show, busy = false) {
  clear()
  show = next
  built.checked = !!next.optimized && !(off && next.original)
  wait(busy)
  const last = rival.value
  rival.replaceChildren(...next.rivals.map((it) => new Option(nameOf(it), it.name, false, it.name === last)))
  frame.value = '0'
  told.clear()
  void arrange()
}
/** The optimized version is there, and plays by itself. Without one, there will be none. */
export function ready(optimized?: () => Side) {
  if (!show) return
  Object.assign(show, { optimized, prepare: undefined })
  unseat('optimized')
  built.checked = !!optimized
  wait(false)
  if (view !== 'other') void arrange()
}
/** The player that fits the file, as long as the visitor has not seen another one. */
export function suggest(name: string) {
  if (sides.other || rival.value === name) return
  rival.value = name
  chose()
}
export function clear() {
  turns++
  cancelAnimationFrame(clock)
  for (const name of Object.keys(sides) as Name[]) unseat(name)
  show = undefined
  for (const i of [0, 1]) say(i, ' ', '–')
}

function go(to: View) {
  view = to
  inView()
  void arrange()
}
for (const [name, tab] of Object.entries(tabs)) tab.onclick = () => go(name as View)
built.onchange = () => {
  if (!show?.optimized) {
    built.checked = false
    wait(true)
    return show?.prepare?.()
  }
  off = !built.checked
  go(view)
}
rival.onchange = () => {
  unseat('other')
  chose()
  go(view)
}
toggle.onclick = () => play(!playing)
frame.oninput = () => {
  play(false)
  for (const name of seen()) sides[name]?.seek?.(Number(frame.value))
}
// It says what it would do.
paper.onclick = () => { paper.textContent = bed.classList.toggle('paper') ? 'on black' : 'on white' }

function cut(percent: number) {
  const at = Math.min(100, Math.max(0, percent))
  bed.style.setProperty('--at', `${at}%`)
  split.ariaValueNow = `${Math.round(at)}`
}
split.onpointerdown = (event) => { split.setPointerCapture(event.pointerId); event.preventDefault(); split.focus() }
split.onpointermove = (event) => {
  if (!split.hasPointerCapture(event.pointerId)) return
  const { left, width } = bed.getBoundingClientRect()
  cut(((event.clientX - left) / width) * 100)
}
split.onkeydown = ({ key }) => {
  const step = { ArrowLeft: -2, ArrowRight: 2, Home: -100, End: 100 }[key]
  if (step) cut(Number(split.ariaValueNow) + step)
}

/** Pictures a second that the display can show, once that is known. */
let hertz = 0
const USUAL = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240]
/**
 * Finds it from the time between two calls. A busy page misses some, and some clocks have whole milliseconds, so it is the mean of the
 * middle half. A page that loads a player finds too little, so the most counts.
 */
function measure() {
  const gaps: number[] = []
  let last = 0
  const call = (now: number) => {
    if (last) gaps.push(now - last)
    last = now
    if (gaps.length < 40) return void requestAnimationFrame(call)
    const middle = gaps.sort((a, b) => a - b).slice(10, 30), is = 1000 / (middle.reduce((sum, it) => sum + it, 0) / middle.length)
    const near = USUAL.reduce((a, b) => Math.abs(b - is) < Math.abs(a - is) ? b : a)
    hertz = Math.max(hertz, Math.abs(near - is) < near * 0.05 ? near : Math.round(is))
  }
  requestAnimationFrame(call)
}

let before: (readonly [Reading, number] | undefined)[] = []
setInterval(async () => {
  if (document.hidden || !show) return
  const turn = turns, now = await Promise.all(seen().map((name) => sides[name]?.read().catch(() => undefined))), time = performance.now()
  if (turn !== turns) return
  now.forEach((it, i) => {
    const last = before[i]
    if (!it || !last || it.frames <= last[0].frames) return
    const frames = (it.frames - last[0].frames) / (it.many || 1), shown = Math.min(frames, it.calls === undefined ? Infinity : it.calls - last[0].calls!)
    const rate = Math.round((shown * 1000) / (time - last[1]))
    say(i, undefined, rate < hertz ? `${rate} of ${hertz} fps` : `${hertz || rate} of ${hertz || rate} fps`, it.busy === undefined ? '' : `${((it.busy - last[0].busy!) / frames).toFixed(2)} ms/frame`)
  })
  before = now.map((it) => it && [it, time] as const)
}, 1000)
