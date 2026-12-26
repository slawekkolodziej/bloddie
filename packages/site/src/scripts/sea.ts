/**
 * What a page does for the sea, which is a .riv file: its state machine knows where the pointer is, and a shark eats that. The page
 * tells it what happens on the text over the water, hides the real pointer once the shark has it, and draws how it flies back.
 */
type Spot = { x: number; y: number }
type What = 'pointermove' | 'pointerdown' | 'pointerup' | 'pointerleave'
/** What plays the file. */
export interface Water {
  canvas(): HTMLCanvasElement
  /** Hands something on to the canvas, at a place in the window. */
  tell(what: What, at: Spot): void
  /** Sets an input of the file. `finger`: who has no pointer to lose gets one that somebody else has lost. `lost`: it has not caught anything. */
  set(input: 'finger' | 'lost', yes: boolean): void
}

/** From `animations/sea.ts`: the height of the picture, how high the shark gets, how wide its mouth is to each side, between where it comes through the water, and where the mouth is when it spits. */
const HIGH = 650, REACH = 215, WIDE = 40, SURFACE = [470, 604] as const, MOUTH = { x: 30, y: -108 }
/** The same pointer as in the file, with its tip at 0 0. */
const POINTER = 'M0 0V19.5L4.7 15.2L7.9 22.6L11.4 21.1L8.3 13.9H14.6Z'
/** If the shark never spits it out, the pointer is back after so many ms. */
const LONGEST = 5000

/** Begins to look after the sea in `shore`. The result wants to hear every event of the file by its name. */
export function haunt(shore: HTMLElement, { canvas, tell, set }: Water) {
  const passive = { passive: true }, root = document.documentElement
  const inWater = (event: Event) => event.composedPath().includes(shore), onCanvas = (event: Event) => event.composedPath().includes(canvas())
  const spot = ({ clientX, clientY }: { clientX: number; clientY: number }): Spot => ({ x: clientX, y: clientY })

  let touched = false, pressed: Spot | undefined
  /** Where the real pointer is, and whether it is still over the water. */
  let real: Spot = { x: 0, y: 0 }, inside = false
  const hand = ({ pointerType }: PointerEvent) => set('finger', (touched = pointerType !== 'mouse'))
  // Events from scripts are ours.
  const on = (what: What, listen: (event: PointerEvent) => void, capture = false) =>
    shore.addEventListener(what, (event) => { if (event.isTrusted) listen(event) }, { ...passive, capture })
  on('pointermove', (event) => {
    if ((event.pointerType !== 'mouse') !== touched) hand(event)
    real = spot(event)
    // Where the text needs more room than the picture has, there is no sea below it for a shark to come from.
    const was = inside
    inside = touched || onCanvas(event) || real.y < canvas().getBoundingClientRect().bottom
    if (!onCanvas(event) && (inside || was)) tell(inside ? 'pointermove' : 'pointerleave', real)
  })
  // Before the canvas hears of it, as the sea has to know whose it is. On the text, a click counts when it is over: until
  // then somebody may be selecting it. And links are links.
  on('pointerdown', (event) => {
    hand(event)
    pressed = onCanvas(event) || event.button || (event.target as HTMLElement).closest('a') ? undefined : spot(event)
  }, true)
  on('pointerup', (event) => {
    const at = spot(event)
    if (pressed && (touched || inside) && Math.hypot(at.x - pressed.x, at.y - pressed.y) < 6) { tell('pointerdown', at); tell('pointerup', at) }
    pressed = undefined
  })
  on('pointerleave', (event) => { inside = false; tell('pointerleave', spot(event)) })
  // A finger goes on scrolling, and browsers only say that here.
  shore.addEventListener('touchmove', ({ changedTouches }) => tell('pointermove', spot(changedTouches[0]!)), passive)
  shore.addEventListener('touchend', ({ changedTouches }) => tell('pointerleave', spot(changedTouches[0]!)), passive)

  /** While the shark has the pointer, or it is in the air. To abort it ends all of it and leaves nothing behind. */
  let trip: AbortController | undefined
  const back = () => trip?.abort()
  /** Where in the picture it bites, and how the window goes on from there. */
  let bites: Spot = { x: 0, y: 0 }
  const seen = () => { const { left, top, width, height } = canvas().getBoundingClientRect(); return { middle: left + width / 2, top, unit: height / HIGH } }

  /** It aims at what it has heard last, and that can be old: it hears nothing while it is up, and a pointer that stands still again says nothing. */
  const aims = () => { if (inside && !touched) tell('pointermove', real) }
  function comes() {
    const { middle, top, unit } = seen()
    bites = { x: (real.x - middle) / unit, y: Math.max(REACH, (real.y - top) / unit) }
  }
  function caught() {
    if (trip || touched || document.hidden) return
    const { middle, top, unit } = seen()
    // The file knows that, too, but not yet if the pointer has moved in this very moment, or the page below it.
    if (!inside || Math.abs((real.x - middle) / unit - bites.x) > WIDE || Math.abs((real.y - top) / unit - bites.y) > WIDE) return set('lost', true)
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
      tell(inside ? 'pointermove' : 'pointerleave', real)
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

  /** While it flies. */
  let flies: true | undefined
  /** Out of its mouth in a bow, turning, to where the real one is by then. `way` is the side to which it looks: -1 or 1. */
  function spat(way: number) {
    if (!trip || flies) return
    flies = true
    const { signal } = trip, { middle, top, unit } = seen()
    const from = { x: middle + (bites.x + way * MOUTH.x) * unit, y: top + (Math.min(SURFACE[1], Math.max(SURFACE[0], bites.y + 105)) + MOUTH.y) * unit }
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
    back,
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
  const { heard, back } = haunt(sea.closest('footer')!, {
    canvas,
    tell(what, { x, y }) {
      const { left, top, height } = canvas().getBoundingClientRect(), down = Math.min(y - top, height - 2)
      const event = new PointerEvent(what, { clientX: x, clientY: top + down })
      // In events from scripts, WebKit forgets how far the page is scrolled.
      Object.defineProperties(event, { offsetX: { value: x - left }, offsetY: { value: down } })
      canvas().dispatchEvent(event)
    },
    set: (input, yes) => sea.player?.stateMachineSetInput(input, yes),
  })
  sea.addEventListener('stateMachineCustomEvent', (event) => heard((event as CustomEvent<{ eventName: string }>).detail.eventName))
  sea.addEventListener('error', back)
}
