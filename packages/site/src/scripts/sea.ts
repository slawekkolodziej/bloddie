/**
 * The sea at the end of the page. It is a .riv file, and its state machine knows where the pointer is: a shark eats that,
 * and spits out a new one. This file brings a player of its own, so the page loads it only when the sea is near.
 */
import { markup } from 'bloddie/markup'
import type { Player } from 'bloddie'
import file from '../anim/sea.riv?bloddie'

const footer = document.querySelector('footer')!, water = footer.querySelector('.water')!
const box = document.createElement('div')
box.innerHTML = markup(file, { autoplay: true, fit: 'cover', align: '0.5 1' })
const sea = box.firstElementChild as HTMLElement & { player?: Player }
// The picture that is there already moves in, so nothing flashes. The player looks for it once it is in the page.
sea.querySelector('img')!.replaceWith(water.querySelector('img')!)
water.append(sea)

/** Events that come from here, not from the visitor. */
const ours = new WeakSet<Event>()
const passive = { passive: true }
const canvas = () => sea.shadowRoot!.querySelector('canvas')!
const onCanvas = (event: Event) => event.composedPath().includes(canvas())

/** Tells the sea about something that happens on the text over it, or while the page scrolls. */
function tell(type: string, { clientX, clientY }: { clientX: number; clientY: number }) {
  const { left, top, height } = canvas().getBoundingClientRect(), x = clientX - left, y = Math.min(clientY - top, height - 2)
  const event = new PointerEvent(type, { clientX, clientY: top + y })
  // In events from scripts, WebKit forgets how far the page is scrolled.
  Object.defineProperties(event, { offsetX: { value: x }, offsetY: { value: y } })
  ours.add(event)
  canvas().dispatchEvent(event)
}

/** Who has no pointer to lose gets one that somebody else has lost. */
let finger = false
const hand = ({ pointerType }: PointerEvent) => {
  finger = pointerType !== 'mouse'
  sea.player?.stateMachineSetInput('finger', finger)
}

let inside = false, pressed: PointerEvent | undefined
const on = (type: string, listen: (event: PointerEvent) => void, capture = false) =>
  footer.addEventListener(type, (event) => { if (!ours.has(event)) listen(event as PointerEvent) }, { passive: true, capture })
on('pointermove', (event) => {
  inside = event.pointerType === 'mouse'
  if (inside === finger) hand(event)
  if (!onCanvas(event)) tell('pointermove', event)
})
// Before the canvas hears of it, as the sea has to know whose it is. On the text, a click counts when it is over: until
// then somebody may be selecting it. And links are links.
on('pointerdown', (event) => {
  hand(event)
  pressed = onCanvas(event) || event.button || (event.target as HTMLElement).closest('a') ? undefined : event
}, true)
on('pointerup', (event) => {
  if (pressed && Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) < 6) { tell('pointerdown', event); tell('pointerup', event) }
  pressed = undefined
})
on('pointerleave', (event) => { inside = false; back(); tell('pointerleave', event) })
// A finger goes on scrolling, and browsers only say that here.
footer.addEventListener('touchmove', ({ changedTouches }) => tell('pointermove', changedTouches[0]!), passive)
footer.addEventListener('touchend', ({ changedTouches }) => tell('pointerleave', changedTouches[0]!), passive)

/** The real pointer is gone while the shark has it. It is back with whatever comes first, and after `LONGEST` ms in any case. */
const LONGEST = 2800
let timer = 0
function back() {
  clearTimeout(timer)
  footer.classList.remove('eaten')
}
sea.addEventListener('stateMachineCustomEvent', (event) => {
  const { eventName } = (event as CustomEvent<{ eventName: string }>).detail
  if (eventName === 'landed') back()
  if (eventName !== 'caught' || !inside || document.hidden) return
  back()
  footer.classList.add('eaten')
  timer = window.setTimeout(back, LONGEST)
})
for (const type of ['keydown', 'blur', 'visibilitychange']) addEventListener(type, back)
sea.addEventListener('error', back)
