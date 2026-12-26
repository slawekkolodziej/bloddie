/**
 * Inside the drop. What happens there, and what one hears, is in the state machine of inside.lottie. This starts it, says
 * whether the drop is held, and puts it where the page around it, if there is one, has its own.
 */
import 'bloddie/element'

export interface Visit {
  hold(on: boolean): void
  /** After a click or a tap out there, which counts for the sound in here only this way. */
  touched(): void
}
/** What the page around it wants to know. `ready`: it looks like the drop in the page now, and can take its place. */
export type Told = 'ready' | 'burst' | 'empty' | 'gone'
export interface Around {
  /** Middle and radius of the drop there. */
  place: [x: number, y: number, r: number]
  told(what: Told, visit: Visit): void
}

const vessel = document.querySelector<HTMLElementTagNameMap['bloddie-player']>('#vessel')!
const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const { classList, style } = document.documentElement
const around = (parent as unknown as { around?: Around }).around
const alone = parent === window || !around
const said = by('said').firstElementChild as HTMLElement, mute = by('mute')
/** `begun` as it starts out empty, too. */
let held = false, begun = false

const visit: Visit = {
  hold(on) {
    held = on
    begun ||= on
    vessel.player?.stateMachineSetInput('hold', on)
    if (classList.contains('in')) return
    // It has to have been where it begins, or there is no way from there.
    if (on) by('stage').getBoundingClientRect()
    classList.add('held')
    classList.toggle('on', on)
  },
  touched: () => dispatchEvent(new Event('pointerup')),
}
const tell = (what: Told) => around?.told(what, visit)

let last = 'none'
const says: Record<string, string> = {
  charge: 'keep holding. or let go, and nothing has happened.',
  burst: 'oh.',
  inside: 'poke somebody.',
  red: 'a drum with feelings.',
  white: 'your name? it is not on the list.',
  germ: 'it does this every time.',
  drop: 'on holiday. do not mention the hospital.',
  dance: 'now you have met them all.',
  sleep: 'shh.',
}
vessel.addEventListener('stateMachineStateEntered', (event) => {
  const { state } = (event as CustomEvent<{ state: string }>).detail
  const poked = document.querySelector(`#poke [value=${last}]`)
  if (state in says) said.textContent = state === 'inside' && poked ? 'anybody else?' : says[state]!
  last = state
  if (state !== 'leave') return
  classList.remove('in')
  // The red has to close before the picture may get smaller than the window.
  setTimeout(() => classList.add('back'), 780)
})
vessel.addEventListener('stateMachineCustomEvent', (event) => {
  const { eventName } = (event as CustomEvent<{ eventName: string }>).detail
  if (eventName === 'burst') {
    classList.add('on', 'in')
    // The frame first, then what is in it.
    tell('burst')
    by('out').focus({ preventScroll: true })
  } else if (eventName === 'gone') {
    if (alone) location.assign('./')
    tell('gone')
  } else if (eventName === 'empty' && begun && !held) tell('empty')
})
vessel.addEventListener('ready', () => {
  // Its first frame is there a moment later.
  requestAnimationFrame(() => requestAnimationFrame(() => tell('ready')))
}, { once: true })

const leave = () => vessel.player?.stateMachineFireEvent('leave')
by('out').onclick = leave
addEventListener('keydown', (event) => { if (event.key === 'Escape') leave() })
mute.onclick = () => {
  const silent = mute.getAttribute('aria-pressed') !== 'true'
  mute.setAttribute('aria-pressed', `${silent}`)
  vessel.toggleAttribute('sound', !silent)
}
by('poke').addEventListener('click', ({ target }) => {
  const who = (target as HTMLElement).closest('button')?.value
  if (who) vessel.player?.stateMachineFireEvent(who)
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
  const [x, y, r] = around!.place, { innerWidth: w, innerHeight: h } = window
  style.setProperty('--x', `${x}px`)
  style.setProperty('--y', `${y}px`)
  style.setProperty('--from', `translate(${x - w / 2}px, ${y - h / 2}px) scale(${r / ((50 * Math.max(w, h)) / 1600)})`)
}
