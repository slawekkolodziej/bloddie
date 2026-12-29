/**
 * What a page does for the sea, which is a .riv file: its state machine knows where the pointer is, and a shark eats that. The page
 * tells it what happens over the water, hides the real pointer once the shark has it, and draws how it flies back. Who has no
 * pointer loses letters of the page instead: the shark keeps those until nobody has fed it for a while, and then it is sick.
 */
import { BITE, letters, type Spot } from './letters.ts'

type What = 'pointermove' | 'pointerdown' | 'pointerup' | 'pointerleave'
/** What plays the file. */
export interface Water {
  canvas(): HTMLCanvasElement
  /** Hands something on to the canvas, at a place in the window. It hears nothing by itself, as there is text over it. */
  tell(what: What, at: Spot): void
  /**
   * Sets an input of the file. `finger`: it may jump higher, and is quickly there again. `lost`: it has not caught anything. `full`: there is nothing left to eat.
   * `sick`: all of it wants out, and `gushes` as long as that takes. `belly`: how much of all it has, up to 1.
   */
  set(input: 'finger' | 'lost' | 'full' | 'sick' | 'gushes' | 'belly', to: boolean | number): void
}

/** From `animations/sea.ts`: the height of the picture, how much of that is sky for jumps only, how high the shark gets for a pointer and for letters, how wide its mouth is to each side, between where it comes through the water, and where the mouth is when it spits. */
const HIGH = 960, SKY = 140, REACH = 355, LETTERS = 140, WIDE = 40, SURFACE = [610, 744] as const, MOUTH = { x: 30, y: -108 }
/** The same pointer as in the browser, with its tip at 0 0. */
const POINTER = 'M0 0V19.5L4.7 15.2L7.9 22.6L11.4 21.1L8.3 13.9H14.6Z'
/** If the shark never spits it out, the pointer is back after so many ms. */
const LONGEST = 5000
/** So long after the last bite it is sick, and so long after that all letters are back, whatever the shark does. */
const DIGESTS = 10_000, LATEST = 7000

/** Begins to look after the sea in `shore`, and after the text `above` it. The result wants to hear every event of the file by its name. */
export function haunt(shore: HTMLElement, above: HTMLElement, { canvas, tell, set }: Water) {
  const passive = { passive: true }, root = document.documentElement
  const inWater = (event: Event) => event.composedPath().includes(shore)
  const spot = ({ clientX, clientY }: { clientX: number; clientY: number }): Spot => ({ x: clientX, y: clientY })
  const seen = () => { const { left, top, width, height } = canvas().getBoundingClientRect(); return { middle: left + width / 2, top, unit: height / HIGH } }

  const inWindow = ({ x, y }: Spot): Spot => { const { middle, top, unit } = seen(); return { x: middle + x * unit, y: top + y * unit } }

  let touched = false, pressed: (Spot & { when: number }) | undefined
  /** Where the real pointer is, and whether it is still over the water. */
  let real: Spot = { x: 0, y: 0 }, inside = false
  /** Where the shark aims, in the picture: what it has heard last. */
  let heard: Spot = { x: 0, y: 0 }
  function say(what: What, at: Spot) {
    const { middle, top, unit } = seen()
    heard = { x: (at.x - middle) / unit, y: Math.min(HIGH - 2, (at.y - top) / unit) }
    tell(what, at)
  }
  const hand = ({ pointerType }: PointerEvent) => set('finger', (touched = pointerType !== 'mouse'))
  // Events from scripts are ours.
  const on = (where: HTMLElement, what: What | 'pointercancel', listen: (event: PointerEvent) => void) =>
    where.addEventListener(what, (event) => { if (event.isTrusted) listen(event) }, passive)
  on(shore, 'pointermove', (event) => {
    if (event.pointerType !== 'mouse') return
    if (touched) hand(event)
    real = spot(event)
    const { top, bottom } = canvas().getBoundingClientRect(), was = inside
    // Above there is only what it needs for jumps, and where the text needs more room than the picture has, there is no sea for a shark to come from.
    inside = real.y > top + SKY * seen().unit && real.y < bottom
    if (flies === 'letters') return
    if (inside) say('pointermove', real)
    else if (was) tell('pointerleave', real)
  })
  on(shore, 'pointerleave', (event) => { inside = false; if (event.pointerType === 'mouse') tell('pointerleave', spot(event)) })
  // A click counts when it is over: until then somebody may be selecting text, or scroll. And links are links.
  for (const where of [shore, above]) {
    on(where, 'pointerdown', (event) => {
      hand(event)
      pressed = event.button || (event.target as HTMLElement).closest('a') ? undefined : { ...spot(event), when: event.timeStamp }
    })
    on(where, 'pointercancel', () => (pressed = undefined))
    on(where, 'pointerup', (event) => {
      const at = spot(event), was = pressed
      pressed = undefined
      if (!was || Math.hypot(at.x - was.x, at.y - was.y) > (touched ? 10 : 6)) return
      if (!touched) { if (inside) click(real) } else if (event.timeStamp - was.when < 500) tap(at)
    })
  }
  // The drop looks at a finger, also while that scrolls, and browsers only say so here. Not while the shark is after letters: it would go to the finger.
  const looks = () => !trip && !hunts && !sick
  shore.addEventListener('touchmove', ({ changedTouches }) => { if (looks()) say('pointermove', spot(changedTouches[0]!)) }, passive)
  shore.addEventListener('touchend', ({ changedTouches }) => { if (looks()) tell('pointerleave', spot(changedTouches[0]!)) }, passive)
  const click = (at: Spot) => { say('pointerdown', at); say('pointerup', at) }

  const eaten = letters([above, shore])
  /** From a tap until the shark has something, or should have: a timer. */
  let hunts = 0
  /** A tap that has come meanwhile. */
  let next: Spot | undefined
  /** A finger is where letters are, or they are where the shark goes instead. */
  function tap(at: Spot) {
    if (sick) return
    if (hunts) return void (next = at)
    const { top, unit } = seen(), letters = eaten.nearest(at, unit, top + LETTERS * unit)
    if (letters) {
      hunts = window.setTimeout(rests, 3000)
      click(letters)
    } else if (eaten.count) {
      say('pointermove', at)
      set('full', true)
    }
  }
  function rests() {
    clearTimeout(hunts)
    hunts = 0
    next = undefined
    root.classList.remove('leaps')
    tell('pointerleave', real)
  }

  /** As long as letters are gone. To abort it brings back all of them, without a show. */
  let meal: AbortController | undefined
  /** Until it is sick, and then until all is back: a timer. */
  let digests = 0, sick = false
  function fed() {
    set('belly', eaten.share())
    clearTimeout(digests)
    digests = window.setTimeout(sickens, DIGESTS)
    if (meal) return
    const { signal } = (meal = new AbortController()), wide = innerWidth, over = () => meal?.abort()
    const gone = new IntersectionObserver((all) => { if (!all.at(-1)!.isIntersecting) over() })
    gone.observe(canvas())
    signal.addEventListener('abort', () => {
      gone.disconnect()
      clearTimeout(digests)
      if (flies === 'letters') flies = undefined
      pours = false
      meal = undefined
      sick = false
      eaten.restore()
      for (const it of ['sick', 'gushes', 'full'] as const) set(it, false)
      set('belly', 0)
      rests()
      if (inside && !touched) say('pointermove', real)
    })
    for (const what of ['keydown', 'visibilitychange']) addEventListener(what, over, { signal })
    // A phone also says so when its bars go away, and that moves no letter.
    addEventListener('resize', () => { if (innerWidth !== wide) over() }, { signal })
  }
  function sickens() {
    // It may still get a bite.
    if (hunts) return void (digests = window.setTimeout(sickens, 300))
    sick = true
    set('gushes', eaten.count > BITE)
    set('sick', true)
    digests = window.setTimeout(() => meal?.abort(), LATEST)
  }

  /** All letters out of its mouth. `watch` hears where the last one is. */
  let pours = false
  function pour(from: Spot, watch: (at: Spot) => void) {
    const mine = meal, all = eaten.share()
    let steps = 4
    pours = true
    clearTimeout(digests)
    digests = window.setTimeout(() => mine?.abort(), LATEST)
    void eaten.spit(shore, from, seen().unit, watch, (left) => {
      if (!left) set('gushes', false)
      while (left * 4 < steps) set('belly', (all * --steps) / 4)
    }).then(() => mine?.abort())
  }

  /** While the shark has the pointer, or that is in the air. To abort it ends all of it and leaves nothing behind. */
  let trip: AbortController | undefined
  const back = () => trip?.abort()
  /** What is in the air. */
  let flies: 'pointer' | 'letters' | undefined
  /** Where in the picture it bites, and how the window goes on from there. */
  let bites: Spot = { x: 0, y: 0 }

  /** It aims at what it has heard last, and that can be old: it hears nothing while it is up, and a pointer that stands still again says nothing. */
  const aims = () => {
    if (inside && !touched) say('pointermove', real)
    else if (touched || sick) say('pointermove', inWindow(heard))
  }
  function comes() {
    const { middle, top, unit } = seen(), at = inside && !touched ? { x: (real.x - middle) / unit, y: (real.y - top) / unit } : heard
    bites = { x: at.x, y: Math.max(touched ? LETTERS : REACH, at.y) }
    // In front of the text above. What is written on the water stays on top of that.
    if (hunts) root.classList.add('leaps')
  }
  let dives = 0
  function caught() {
    if (document.hidden) return
    const { middle, top, unit } = seen(), mouth = inWindow(bites)
    if (hunts) {
      if (!eaten.bite(mouth, unit)) return set('lost', true)
      const at = next
      clearTimeout(hunts)
      hunts = 0
      next = undefined
      fed()
      clearTimeout(dives)
      dives = window.setTimeout(() => { if (!hunts) rests() }, 1100)
      if (at) tap(at)
      return
    }
    if (trip) return
    // The file knows that, too, but not yet if the pointer has moved in this very moment, or the page below it.
    if (touched || !inside || Math.abs((real.x - middle) / unit - bites.x) > WIDE || Math.abs((real.y - top) / unit - bites.y) > WIDE) return set('lost', true)
    // While letters are on their way home, it only gets the pointer.
    if (!pours && eaten.bite(mouth, unit)) fed()
    const { signal } = (trip = new AbortController())
    root.classList.add('eaten')
    const timer = setTimeout(back, LONGEST)
    // Nobody sees it, so it stands still and never spits.
    const gone = new IntersectionObserver((all) => { if (!all.at(-1)!.isIntersecting && !flies) back() })
    gone.observe(canvas())
    signal.addEventListener('abort', () => {
      root.classList.remove('eaten')
      clearTimeout(timer)
      gone.disconnect()
      flies = trip = undefined
      if (inside) say('pointermove', real)
      else tell('pointerleave', real)
    })
    for (const what of ['keydown', 'blur', 'visibilitychange']) addEventListener(what, back, { signal })
    // The pointer can be anywhere by now, and the shark still knows on which side of it.
    addEventListener('pointermove', (event) => {
      real = spot(event)
      if (!flies && !inWater(event)) tell('pointermove', real)
    }, { ...passive, signal })
    root.addEventListener('pointerleave', (event) => {
      // It flies after it, over the edge that is nearest.
      const { x, y } = spot(event), { innerWidth: right, innerHeight: bottom } = window, OUT = 60
      const [, over] = ([[y, { x, y: -OUT }], [x, { x: -OUT, y }], [right - x, { x: right + OUT, y }], [bottom - y, { x, y: bottom + OUT }]] as [number, Spot][]).sort(([a], [b]) => a - b)[0]!
      real = over
    }, { signal })
  }

  /** Out of its mouth. `way` is the side to which it looks: -1 or 1. */
  function spat(way: number) {
    if (flies || !(trip || sick)) return
    const { middle, top, unit } = seen()
    const from = { x: middle + (bites.x + way * MOUTH.x) * unit, y: top + (Math.min(SURFACE[1], Math.max(SURFACE[0], bites.y + 105)) + MOUTH.y) * unit }
    if (trip) {
      throwsBack(trip.signal, from, way)
      // What it has bitten off with the pointer comes out with it. The drop looks at the pointer.
      if (meal && !pours) pour(from, () => {})
      return
    }
    flies = 'letters'
    if (!pours) pour(from, (at) => tell('pointermove', at))
  }
  /** The pointer, in a bow, turning, to where the real one is by then. */
  function throwsBack(signal: AbortSignal, from: Spot, way: number) {
    flies = 'pointer'
    const far = Math.hypot(real.x - from.x, real.y - from.y), long = 600 + Math.min(300, far / 3)
    // The bow is to the upper side, and on the way straight up to that where there is more room.
    const along = { x: (real.x - from.x) / (far || 1), y: (real.y - from.y) / (far || 1) }
    const side = Math.abs(along.x) > 0.35 ? Math.sign(along.x) : Math.sign(innerWidth / 2 - from.x || 1) * Math.sign(along.y || -1)
    const high = Math.min(170, 90 + far / 5), bow = { x: along.y * side * high, y: -along.x * side * high }

    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    arrow.setAttribute('class', 'spat')
    arrow.setAttribute('aria-hidden', 'true')
    arrow.innerHTML = `<path d="${POINTER}"/>`
    signal.addEventListener('abort', () => { cancelAnimationFrame(next); arrow.remove() })
    let start = 0, next = 0
    const fly = (now: number) => {
      const t = (now - (start ||= now)) / long
      if (t >= 1) return back()
      const there = 1 - (1 - t) ** 1.7, up = Math.sin(Math.PI * there)
      const at = { x: from.x + (real.x - from.x) * there + bow.x * up, y: from.y + (real.y - from.y) * there + bow.y * up }
      const size = 1 + 1.1 * Math.sin(Math.PI * t) - 0.4 * (1 - t) ** 4
      arrow.style.transform = `translate(${at.x}px,${at.y}px) rotate(${way * 720 * (there - 1)}deg) scale(${size})`
      if (!arrow.isConnected) document.body.append(arrow)
      // The drop looks after it.
      tell('pointermove', at)
      next = requestAnimationFrame(fly)
    }
    next = requestAnimationFrame(fly)
  }

  return {
    /** All of it is back at once. */
    back() { back(); meal?.abort() },
    heard(name: string) {
      if (name === 'aims') aims()
      else if (name === 'comes') comes()
      else if (name === 'caught') caught()
      else if (name === 'spat left') spat(-1)
      else if (name === 'spat right') spat(1)
    },
  }
}

/** The sea on this page. */
export function begin(sea: HTMLElement & { player?: import('bloddie').Player }) {
  const canvas = () => sea.shadowRoot!.querySelector('canvas')!
  const { heard, back } = haunt(sea.closest('footer')!, document.querySelector('section.more')!, {
    canvas,
    tell(what, { x, y }) {
      const { left, top, height } = canvas().getBoundingClientRect(), down = Math.min(y - top, height - 2)
      const event = new PointerEvent(what, { clientX: x, clientY: top + down })
      // In events from scripts, WebKit forgets how far the page is scrolled.
      Object.defineProperties(event, { offsetX: { value: x - left }, offsetY: { value: down } })
      canvas().dispatchEvent(event)
    },
    set: (input, to) => sea.player?.stateMachineSetInput(input, to),
  })
  sea.addEventListener('stateMachineCustomEvent', (event) => heard((event as CustomEvent<{ eventName: string }>).detail.eventName))
  sea.addEventListener('error', back)
}
