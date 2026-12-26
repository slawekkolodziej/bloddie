/** The inside of the drop in the name, for who holds that long enough to have asked for this. It is there when the drop bursts. */
import { from } from '../../animations/inside-times.ts'
import type { Around, Visit } from './inside.ts'
import type { Name } from './mark.ts'
import type { Voice } from './voice.ts'

const root = document.documentElement
/** Of the sound of holding it, so much is left at least, however late it is there. */
const LAST = 66, HELD = from.burst - from.charge
let frame: HTMLIFrameElement | undefined, visit: Visit | undefined
let held = false, inside = false, focused: HTMLElement | null

const begin = (it: Visit, name: Name, voice: Voice) => {
  it.hold(true, from.charge + Math.min(name.held(), HELD - LAST))
  voice.stop(0.4)
}

/** `mark` is where the drop is, `name` what it does, and `voice` how that sounds. */
export function hold(mark: HTMLElement, name: Name, voice: Voice, src: string) {
  held = true
  if (frame) return visit && !inside && begin(visit, name, voice)
  focused = document.activeElement as HTMLElement
  const place: Around['place'] = () => { const { left, top, width } = mark.getBoundingClientRect(), one = width / 700; return [left + 239 * one, top + 340 * one, 50 * one] }
  const moved = () => {
    const [x, y] = place()
    root.style.setProperty('--x', `${x}px`)
    root.style.setProperty('--y', `${y}px`)
    visit?.moved()
  }
  moved()
  addEventListener('scroll', moved)
  root.classList.add('holding')
  const close = () => {
    root.classList.remove('holding')
    removeEventListener('scroll', moved)
    visit?.hush()
    voice.inside = false
    frame?.remove()
    frame = visit = undefined
    held = false
    delete (window as { around?: Around }).around
  }
  voice.inside = true
  const around: Around = {
    place,
    voice,
    told(what, it) {
      visit = it
      if (what === 'ready') {
        if (held) begin(it, name, voice)
        else close()
      } else if (what === 'empty') close()
      else if (what === 'burst') {
        inside = true
        frame!.classList.add('open')
        name.burst()
        for (const other of document.body.children) (other as HTMLElement).inert = other !== frame
        frame!.focus()
        for (const hint of document.querySelectorAll('.egg')) hint.textContent = 'You have been inside. We do not talk about it.'
      } else if (what === 'covered') root.classList.remove('holding')
      else if (what === 'landing') {
        name.land()
        frame!.classList.add('done')
        for (const it of document.body.children) (it as HTMLElement).inert = false
        focused?.focus({ preventScroll: true })
      } else {
        inside = false
        close()
      }
    },
  }
  ;(window as { around?: Around }).around = around
  frame = document.createElement('iframe')
  Object.assign(frame, { src, title: 'Inside the drop', className: 'visit' })
  frame.onerror = close
  document.body.append(frame)
}

export function release() {
  if (!held) return
  held = false
  if (inside) return
  root.classList.remove('holding')
  visit?.hold(false)
}
