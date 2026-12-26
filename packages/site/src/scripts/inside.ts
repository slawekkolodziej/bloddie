/**
 * Inside the drop. Everything that one sees and hears is in six Lottie files, and what happens there in their state machines.
 * This starts them, passes on what one of them tells to all others, keys and buttons to those they are for, and puts into
 * words what goes on. Its only knowledge of its own is what was tapped: looper.ts.
 */
import 'bloddie/element'
import type { Player } from 'bloddie'
import { wayFrom } from '../../animations/inside-way.ts'
import { property } from '../../animations/lottie.ts'
import { NEWS } from '../../animations/machine.ts'
import { Looper } from './looper.ts'
import type { Voice } from './voice.ts'

export interface Visit {
  /** `at` is the frame to begin with, as the name has shown what comes before it. */
  hold(on: boolean, at?: number): void
  /** The name is somewhere else now, or has another size. */
  moved(): void
  /** Before this page is thrown away, as its sounds would play on. */
  hush(): void
}
/** What the page around it wants to know. `burst` and `landing`: it looks like the drop in the name now, and takes its place or gives it back. */
export type Told = 'ready' | 'burst' | 'covered' | 'empty' | 'landing' | 'gone'
export interface Around {
  /** Middle and radius of the drop in the name. */
  place(): [x: number, y: number, r: number]
  /** Has the context for all sounds, and knows whether anybody wants to hear them. */
  voice: Voice
  told(what: Told, visit: Visit): void
}

type Element = HTMLElementTagNameMap['bloddie-player']
const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const { classList } = document.documentElement
const around = (parent as unknown as { around?: Around }).around
const alone = parent === window || !around
const door = by<Element>('door'), vessel = by<Element>('vessel'), four = [...document.querySelectorAll<Element>('.one')], all = [door, vessel, ...four]
const said = by('said').firstElementChild as HTMLElement, mute = by('mute'), clear = by('clear')
if (!alone) {
  // The player makes a context of its own, which only another tap would unlock. So it gets that of the page.
  const { voice } = around!, late = parent.performance.timeOrigin - performance.timeOrigin
  window.AudioContext = function () {
    const it = voice.audio()
    // It counts from when the page was opened, and not from when this one was.
    it.getOutputTimestamp = () => { const { contextTime, performanceTime = 0 } = Object.getPrototypeOf(it).getOutputTimestamp.call(it); return { contextTime, performanceTime: performanceTime + late } }
    // It may be running already, and the player waits to hear that.
    queueMicrotask(() => it.dispatchEvent(new Event('statechange')))
    return it
  } as unknown as typeof AudioContext
}
/** `begun` as it starts out empty, too. */
let held = false, begun = false, looper: Looper | undefined

const visit: Visit = {
  hold(on, at) {
    held = on
    begun ||= on
    if (at !== undefined) door.player?.stateMachineSetInput('at', Math.round(at))
    door.player?.stateMachineSetInput('hold', on)
    // In the page one sees by the name how it is going.
    if (alone && !classList.contains('in')) classList.toggle('on', on)
  },
  moved() {
    // The way back to the name is in the file. Where the name is, only the page knows.
    const [x, y, r] = around!.place(), one = Math.max(innerWidth, innerHeight) / 1600
    const way = wayFrom([800 + (x - innerWidth / 2) / one, 800 + (y - innerHeight / 2) / one], (r / one) * 2)
    door.player!.setSlot('place', property(way.at))
    door.player!.setSlot('size', property(way.size))
  },
  hush: () => hear(false),
}
const tell = (what: Told) => around?.told(what, visit)

let read = 0
const hide = () => by('said').classList.add('read')
/** Only for as long as it takes to read. It stays there for who asks a screen reader. */
const say = (text: string) => {
  said.textContent = text
  by('said').classList.remove('read')
  clearTimeout(read)
  read = setTimeout(hide, 2000 + text.length * 60) as unknown as number
}
/** Keys and screen readers go on from here. On a button Safari would draw a line around it, also for a finger. */
const rest = () => by('title').focus({ preventScroll: true })
const WHO = ['Boom.', 'Not on the list.', 'Came anyway.', 'On holiday.']
const known = new Set<number>()
/** What the page has to do with what the files tell. */
const does: Record<string, () => void> = {
  empty: () => begun && !held && tell('empty'),
  burst: () => tell('burst'),
  covered() {
    tell('covered')
    classList.add('on', 'in', 'deep')
    say('You are in.')
    rest()
  },
  inside: () => say('Go ahead, tap them. Rhythm is in their blood.'),
  sleep: () => say('Falling asleep.'),
  asleep: () => say('Shh. Tap softly.'),
  // One sees and hears that.
  awake: hide,
  leaving() { classList.remove('in'); classList.add('back') },
  landing: () => tell('landing'),
  gone() {
    if (alone) location.assign('./')
    tell('gone')
  },
}
for (const it of all) it.addEventListener('stateMachineCustomEvent', (event) => {
  const { eventName } = (event as CustomEvent<{ eventName: string }>).detail
  if ((NEWS as readonly string[]).includes(eventName)) for (const other of all) if (other !== it) other.player?.stateMachineFireEvent(eventName)
  does[eventName]?.()
})

/** When a finger or a key came down on whom. */
const when = four.map(() => 0)
four.forEach((it, who) => {
  it.addEventListener('pointerdown', ({ timeStamp }) => (when[who] = timeStamp), { capture: true })
  it.addEventListener('stateMachineCustomEvent', (event) => {
    if ((event as CustomEvent<{ eventName: string }>).detail.eventName !== 'tapped') return
    const now = performance.now()
    looper?.tapped(who, now - when[who]! < 200 ? when[who]! : now)
    if (known.has(who)) return
    known.add(who)
    say(WHO[who]!)
  })
})
const tap = (who: number, time: number) => { when[who] = time; four[who]!.player?.stateMachineFireEvent('tap') }

const loaded = (it: Element) => new Promise<void>((done) => (it.player?.info ? done() : it.addEventListener('ready', () => done(), { once: true })))
// Its picture is there with the second frame.
let shown = 0
const look = () => {
  if (++shown < 2) return
  door.removeEventListener('frame', look)
  requestAnimationFrame(() => tell('ready'))
}
door.addEventListener('frame', look)
Promise.all([vessel, ...four].map(loaded)).then(() => {
  looper = new Looper(vessel.player as Player, four.map((it) => it.player as Player))
  looper.changed = (count) => (clear.hidden = !count)
})

const leave = () => door.player?.stateMachineFireEvent('leave')
by('out').onclick = leave
clear.onclick = () => { looper?.clear(); rest(); say('Forgotten.') }
addEventListener('keydown', ({ key, repeat, timeStamp }) => {
  if (key === 'Escape') leave()
  if (!repeat && key >= '1' && key <= '4') tap(Number(key) - 1, timeStamp)
})
const hear = (is: boolean) => { for (const it of all) it.toggleAttribute('sound', is) }
const silence = (is: boolean) => {
  mute.setAttribute('aria-pressed', `${is}`)
  hear(!is)
}
if (around?.voice.quiet) silence(true)
mute.onclick = () => {
  const is = mute.getAttribute('aria-pressed') !== 'true'
  silence(is)
  // The drop in the name knows it from then on, and so does this page when somebody comes again.
  if (around) around.voice.quiet = is
}
by('tap').querySelectorAll('button').forEach((it, who) => {
  it.addEventListener('pointerdown', (event) => { if (!event.button) tap(who, event.timeStamp) })
  // Of a keyboard or a screen reader. A pointer has been there before.
  it.addEventListener('click', ({ detail, timeStamp }) => { if (!detail) tap(who, timeStamp) })
})
// Or the page behind would scroll.
for (const type of ['wheel', 'touchmove']) addEventListener(type, (event) => event.preventDefault(), { passive: false })
addEventListener('contextmenu', (event) => event.preventDefault())

if (alone) {
  classList.add('alone')
  addEventListener('pointerdown', () => visit.hold(true))
  addEventListener('keydown', ({ key, repeat }) => { if (key.toLowerCase() === 'b' && !repeat) visit.hold(true) })
  for (const type of ['pointerup', 'pointercancel', 'keyup', 'blur']) addEventListener(type, () => visit.hold(false))
} else {
  addEventListener('resize', visit.moved)
  if (door.player) visit.moved()
  else customElements.whenDefined('bloddie-player').then(visit.moved)
}
