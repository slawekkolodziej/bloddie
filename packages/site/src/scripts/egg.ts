/** Opens the drop in the name, for who holds it long enough to have asked for this. */
import type { Around, Visit } from './inside.ts'

const root = document.documentElement
let frame: HTMLIFrameElement | undefined, visit: Visit | undefined
let held = false, inside = false, focused: HTMLElement | null

/** `mark` is the name, whose o is the drop. */
export function hold(mark: HTMLElement & { player?: { pause(): void; seek(frame: number): void; play(): void } }, src: string) {
  held = true
  if (frame) return visit?.hold(true)
  focused = document.activeElement as HTMLElement
  const { left, top, width } = mark.getBoundingClientRect(), one = width / 700
  const seen = top + 340 * one > 60 && top < innerHeight - 60
  // It is where the name begins and ends, so the two drops are one.
  mark.player?.seek(0)
  mark.player?.pause()
  const place: Around['place'] = seen ? [left + 239 * one, top + 260 * one, 50 * one] : [innerWidth / 2, innerHeight / 2, 0.5]
  root.style.setProperty('--x', `${place[0]}px`)
  root.style.setProperty('--y', `${place[1]}px`)
  root.classList.add('holding')
  const close = () => {
    root.classList.remove('holding')
    mark.classList.remove('away')
    for (const it of document.body.children) (it as HTMLElement).inert = false
    const old = frame
    frame = visit = undefined
    delete (window as { around?: Around }).around
    if (!old) return
    old.classList.remove('open')
    setTimeout(() => old.remove(), 200)
    mark.player?.play()
    if (inside) focused?.focus({ preventScroll: true })
    inside = false
  }
  const around: Around = {
    place,
    told(what, it) {
      visit = it
      if (what === 'ready') {
        if (!held) return close()
        frame!.classList.add('open')
        mark.classList.add('away')
        it.hold(true)
      } else if (what === 'burst') {
        inside = true
        frame!.classList.add('taken')
        // It covers everything now, and lets go of the page by itself.
        root.classList.remove('holding')
        for (const other of document.body.children) (other as HTMLElement).inert = other !== frame
        frame!.focus()
        for (const hint of document.querySelectorAll('.egg')) hint.textContent = 'You have been inside. We do not talk about it.'
      } else close()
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
  visit?.touched()
  if (inside) return
  if (visit) visit.hold(false)
  else root.classList.remove('holding')
}
