/** What the page does itself: tabs, and the things that visitors can poke. All of it waits for them. */
import type { Player } from 'bloddie'
import { HELD } from '../../animations/mark-times.ts'
import { PULSE_LOOP, PULSE_STOPS } from '../../animations/pulse-times.ts'
import { name } from './mark.ts'
import type { Placebo } from './placebo.ts'
import { voice } from './voice.ts'

type Element = HTMLElement & { player?: Player; play(): void }
const by = <T extends HTMLElement = Element>(id: string) => document.getElementById(id) as T
const still = matchMedia('(prefers-reduced-motion: reduce)')

for (const tabs of document.querySelectorAll<HTMLElement>('[data-tabs]')) {
  const all = [...tabs.querySelectorAll<HTMLElement>('[role=tab]')], panels = [...tabs.querySelectorAll<HTMLElement>('[role=tabpanel]')]
  const show = (to: number) => all.forEach((tab, i) => {
    tab.setAttribute('aria-selected', `${i === to}`)
    tab.tabIndex = i === to ? 0 : -1
    panels[i]!.classList.toggle('on', i === to)
    panels[i]!.classList.toggle('off', i !== to)
  })
  tabs.addEventListener('click', ({ target }) => {
    const at = all.indexOf((target as HTMLElement).closest<HTMLElement>('[role=tab]')!)
    if (at >= 0) show(at)
  })
  tabs.addEventListener('keydown', (event) => {
    const at = all.indexOf(event.target as HTMLElement), last = all.length - 1
    const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at ? at - 1 : last, Home: 0, End: last }[event.key]
    if (at < 0 || to === undefined) return
    event.preventDefault()
    show(to)
    all[to]!.focus()
  })
}

// A file for Try, picked or dropped anywhere on the page. It is only carried there.
const lost = by('lost')
async function bring(file: File | undefined) {
  if (!file) return
  try {
    await (await import('./carry.ts')).give(file)
    location.href = `${by<HTMLElement>('slide').dataset.to}#mine`
  } catch {
    lost.textContent = 'Your browser can not carry the file over. Open the lab and pick it there.'
  }
}
const mine = by<HTMLInputElement>('mine')
mine.onchange = () => { void bring(mine.files?.[0]); mine.value = '' }
const over = (is: boolean) => document.documentElement.classList.toggle('over', is)
const files = (event: DragEvent) => event.dataTransfer?.types.includes('Files')
addEventListener('dragover', (event) => { if (files(event)) { event.preventDefault(); over(true) } })
addEventListener('dragleave', (event) => { if (!event.relatedTarget) over(false) })
addEventListener('drop', (event) => { if (files(event)) { event.preventDefault(); over(false); void bring(event.dataTransfer!.files[0]) } })

// On a phone there is one card at a time. The drops below say which, and bring the others.
for (const cards of document.querySelectorAll<HTMLElement>('.swipe')) {
  const beads = [...cards.nextElementSibling!.children] as HTMLElement[]
  const far = () => cards.scrollWidth - cards.clientWidth, last = beads.length - 1
  beads.forEach((it, i) => { it.onclick = () => cards.scrollTo({ left: (far() * i) / last }) })
  cards.addEventListener('scroll', () => {
    const at = Math.round((cards.scrollLeft / far()) * last)
    beads.forEach((bead, i) => bead.classList.toggle('on', i === at))
  }, { passive: true })
}

// The cell that sings hears a finger itself, but no keys. It nods to a beat until somebody looks away.
const singer = by('singer'), tell = (event: string) => by('red').player?.stateMachineFireEvent(event)
singer.onclick = ({ detail }) => { if (!detail) tell('tap') }

/** Only while it is on the screen, or little happens for nobody. */
const seen = (element: HTMLElement, is: (visible: boolean) => void) => new IntersectionObserver(([entry]) => is(entry!.isIntersecting)).observe(element)

let nods = 0
seen(singer, (is) => {
  clearInterval(nods)
  if (is && !still.matches) nods = setInterval(tell, 1000, 'beat') as unknown as number
})

// The heart: jogs along a 12-beat loop, speeds up on scroll, cools back down, and after a sprint stops at the nearest
// checkpoint (`384`, `768`, or `1152`) to play the matching panting rest with the exact same ECG line offset — zero cut.
const pulse = by('pulse')
const MAX_SPEED = 2.8, FATIGUE_LIMIT = 360, SCROLL_PAUSE_MS = 280, MAX_SCROLL_STEP = 350
type Stop = (typeof PULSE_STOPS)[number]
let visible = false, last = scrollY, speed = 1, fatigue = 0, calming = 0, pauseTimer = 0
let currentFrame = 0, pendingStop: Stop | undefined, restingStop: Stop | undefined
seen(pulse, (is) => {
  visible = is
  last = scrollY
  if (!is) {
    clearTimeout(pauseTimer)
    fatigue = 0
  }
})
const calm = () => {
  speed = speed < 1.03 ? 1 : 1 + (speed - 1) * 0.82
  if (!restingStop) pulse.player?.setSpeed(speed)
  if (speed === 1) {
    clearInterval(calming); calming = 0
    if (!pendingStop) fatigue = 0
  }
}
const scheduleStop = () => {
  if (pendingStop || restingStop || !visible || !pulse.player) return
  fatigue = 0
  // Pick the nearest checkpoint ahead; falling back to `1152` ensures `stop.at >= currentFrame` so `set` never rewinds.
  const stop = PULSE_STOPS.find(({ at }) => at > currentFrame + 12) ?? PULSE_STOPS.at(-1)!
  pendingStop = stop
  // Narrow the end of the segment to `stop.at` without seeking — `set_segment` preserves `currentFrame` seamlessly.
  pulse.player.set({ segment: [0, stop.at], loop: false })
}
let pulseWired = false
const wirePulse = () => {
  if (pulseWired) return
  pulseWired = true
  pulse.addEventListener('frame', (event) => {
    currentFrame = (event as CustomEvent<number>).detail
  })
  pulse.addEventListener('complete', () => {
    if (pendingStop && pulse.player) {
      const stop = pendingStop
      pendingStop = undefined
      restingStop = stop
      clearInterval(calming); calming = 0
      speed = 1
      // Pixel-for-pixel identical ECG line offset and stride phase to `stop.at`.
      pulse.player.set({ segment: [...stop.rest], loop: false, speed: 1 })
      pulse.player.seek(stop.rest[0])
      pulse.play()
    } else if (restingStop && pulse.player) {
      const resume = restingStop.resume
      restingStop = undefined
      // Pixel-for-pixel identical ECG line offset and stride phase to `stop.rest[1]`.
      pulse.player.set({ segment: [0, PULSE_LOOP], loop: true, speed: 1 })
      pulse.player.seek(resume)
      if (!still.matches) pulse.play()
    }
  })
}
// Don't touch `pulse`'s player listeners under `prefers-reduced-motion: reduce`, or it would wake the resting still.
if (!still.matches) wirePulse()
addEventListener('scroll', () => {
  const by = Math.abs(scrollY - last)
  last = scrollY
  // Ignore instant anchor or test jumps; only real scrolling tires the runner.
  if (!visible || still.matches || restingStop || by > MAX_SCROLL_STEP) return
  wirePulse()
  // If scrolling resumes before reaching the checkpoint, reopen the full 12-beat loop without cutting.
  if (pendingStop) {
    pendingStop = undefined
    pulse.player?.set({ segment: [0, PULSE_LOOP], loop: true })
  }
  speed = Math.min(MAX_SPEED, speed + by / 500)
  pulse.player?.setSpeed(speed)
  calming ||= setInterval(calm, 200) as unknown as number
  fatigue += by * Math.max(0, speed - 1.25)
  clearTimeout(pauseTimer)
  pauseTimer = setTimeout(() => {
    if (fatigue >= FATIGUE_LIMIT) scheduleStop()
  }, SCROLL_PAUSE_MS) as unknown as number
}, { passive: true })

// Two pages that load again, four times slower than they did.
const visits = by('visits'), again = by<HTMLButtonElement>('visit'), clock = by('page-clock')
const pages = [...visits.querySelectorAll<HTMLElement>('figure')].map((page) => ({ screen: page.querySelector('.screen')!, drop: page.querySelector<Element>('.first')!, text: Number(page.dataset.text), seen: Number(page.dataset.seen), moves: Number(page.dataset.moves) }))
const SLOW = 4, end = Math.max(...pages.map(({ moves }) => moves))
again.onclick = () => {
  again.disabled = true
  const held = new Set<Element>()
  let from: number | undefined
  const step = (now: number) => {
    const ms = Math.min((now - (from ??= now)) / SLOW, end)
    clock.textContent = `${(ms / 1000).toFixed(2)} s`
    for (const { screen, drop, text, seen, moves } of pages) {
      screen.classList.toggle('blank', ms < text)
      screen.classList.toggle('waits', ms < seen)
      if (ms >= moves) { if (held.delete(drop)) drop.play() }
      // Its real player may arrive in the middle of this.
      else if (drop.player && !held.has(drop)) {
        drop.player.pause()
        drop.player.seek(40)
        held.add(drop)
      }
    }
    if (ms < end) requestAnimationFrame(step)
    else again.disabled = false
  }
  requestAnimationFrame(step)
}
// Once by itself, as soon as somebody sees it.
new IntersectionObserver(([entry], it) => {
  if (!entry!.isIntersecting) return
  it.disconnect()
  if (!still.matches) again.click()
}, { threshold: 0.6 }).observe(visits)

// The dish. Each germ lives up to frame 180; what comes after that is its end, and a new one.
const dish = by('dish'), germs = [...dish.querySelectorAll<Element>('.germ')], gone = new Set<Element>()
function squash(germ: Element | undefined) {
  if (!germ?.player || gone.has(germ)) return
  // Lottie-web does the same with other words.
  const other = placebo?.items[germs.indexOf(germ)]
  if (other) return other.playSegments([[180, 300], [0, 180]], true)
  gone.add(germ)
  germ.player.set({ segment: [180, 300], loop: false, speed: 1 })
  germ.player.seek(180)
  germ.play()
  germ.addEventListener('complete', () => {
    germ.player!.set({ segment: [0, 180], loop: true, speed: Number(germ.getAttribute('speed')) })
    if (!still.matches) germ.play()
    gone.delete(germ)
  }, { once: true })
}
dish.addEventListener('pointerdown', ({ clientX, clientY }) => {
  const { width } = dish.getBoundingClientRect()
  let best: Element | undefined, least = width * 0.09
  for (const germ of germs) {
    const box = germ.getBoundingClientRect(), far = Math.hypot(box.left + box.width / 2 - clientX, box.top + box.height / 2 - clientY)
    if (far < least) [best, least] = [germ, far]
  }
  squash(best)
})

// The trial. Both groups are counted alike: one of the germs says which frame it draws, so what lies between two of those
// is how long nothing new was drawn.
const trial = by('trial'), clog = by<HTMLButtonElement>('clog'), clogged = by('clogged')
const groups = [...trial.querySelectorAll<HTMLButtonElement>('.groups button')]
let placebo: Placebo | undefined, shown = false
/** A frame has the time of the refresh it is for, so those next to the clog may seem to be in it, in seconds. */
const LIFE = 180, CLOG = 2000, EDGE = 0.02
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const only = (player: Player | undefined, plays: boolean) => { if (plays) player?.play(); else player?.pause() }

/** Plays either group. Nobody pays for the other one: it is gone, or stands still. */
async function assign(group: string) {
  groups.forEach((it) => it.setAttribute('aria-pressed', `${it.value === group}`))
  if (group === 'placebo') {
    if (placebo) return
    const button = groups.find((it) => it.value === group)!
    clog.disabled = true
    button.ariaBusy = 'true'
    try {
      placebo = await (await import('./placebo.ts')).give(germs)
      clogged.textContent = 'Now run the heavy script with lottie-web.'
    } catch {
      clogged.textContent = 'lottie-web could not be loaded.'
      return assign('medicine')
    } finally {
      clog.disabled = false
      button.ariaBusy = null
    }
  } else {
    placebo?.end()
    placebo = undefined
    clogged.textContent = 'Bloddie is active again.'
  }
  dish.classList.toggle('control', !!placebo)
  germs.forEach((germ) => only(germ.player, !placebo))
}
trial.querySelector('.groups')!.addEventListener('click', ({ target }) => {
  const button = (target as HTMLElement).closest('button')
  if (button && !clog.disabled) assign(button.value)
})

clog.onclick = async () => {
  clog.disabled = true
  clog.textContent = 'running…'
  const index = germs.findIndex((germ) => !gone.has(germ)), germ = germs[index]!, speed = Number(germ.getAttribute('speed'))
  /** When frames were drawn, in seconds of the animation. */
  const drawn: number[] = []
  let last: number | undefined, time = 0
  const note = (frame: number) => {
    if (last !== undefined) time += ((frame - last + LIFE) % LIFE) / (60 * speed)
    last = frame
    drawn.push(time)
  }
  const item = placebo?.items[index], hear = (event: Event) => note((event as CustomEvent<number>).detail)
  const stop = item ? item.addEventListener('enterFrame', ({ currentTime }) => note(currentTime)) : (germ.addEventListener('frame', hear), () => germ.removeEventListener('frame', hear))
  clogged.textContent = 'Running heavy script…'
  // Capture a baseline frame and let the browser paint the updated button before blocking.
  await wait(120)
  const begin = time, from = performance.now()
  const start = performance.now(), before = time
  while (performance.now() - start < CLOG);
  const end = performance.now(), long = (end - start) / 1000
  // After a long stop Bloddie goes on where it was, so its frames alone would not tell: then it is behind for good. But the
  // page hears of frames late, too, while it still has things to catch up with, and that passes.
  let behind = Infinity
  do {
    await wait(50)
    behind = Math.min(behind, (performance.now() - from) / 1000 - (time - begin))
  } while (performance.now() - end < 400 || (behind > 0.1 && performance.now() - end < 4000))
  stop()
  const gaps = drawn.map((it, i) => (i && it > before ? it - drawn[i - 1]! : 0))
  const longest = Math.max(...gaps, behind > 0.1 ? behind : 0), frames = drawn.filter((it) => it > before + EDGE && it < before + long - EDGE).length
  const group = placebo ? 'placebo' : 'medicine', cells = trial.querySelectorAll(`[data-group=${group}] td`)
  ;[`${Math.round(frames / (long - 2 * EDGE))} fps`, longest < 1 ? `${Math.round(longest * 1000)} ms` : `${longest.toFixed(1)} s`].forEach((text, i) => { cells[i]!.textContent = text })
  clogged.textContent = placebo
    ? `lottie-web froze for ${longest.toFixed(1)} s (${frames} frames).`
    : `Bloddie kept moving (${frames} frames). Now switch to lottie-web.`
  clog.textContent = 'run heavy script'
  clog.disabled = false
}
seen(dish, (is) => {
  if (still.matches) return
  if (shown !== is) placebo?.items.forEach((it) => (is ? it.play() : it.pause()))
  shown = is
})

// The drop in the name can be pushed, and the key B does the same. What is in it is only loaded once somebody keeps holding it.
if (!still.matches) {
  const mark = document.querySelector<Element>('.mark')!, WAIT = 280, drop = name(mark, voice)
  /** `long` is more than a tap. */
  let waiting = 0, long = false, egg: typeof import('./egg.ts') | undefined, from: [number, number] | undefined
  const press = () => {
    if (waiting) return
    drop.press()
    long = false
    waiting = setTimeout(async () => {
      const mine = waiting
      long = true
      // A phone allows no sound before the first tap. Until then the drop gets away when it cannot hold it any more.
      const away = setTimeout(() => { if (waiting === mine) release('release') }, (HELD * 1000) / 60 - WAIT)
      await voice.ready
      clearTimeout(away)
      if (waiting !== mine) return
      egg ??= await import('./egg.ts')
      if (waiting !== mine) return
      // Who holds B may be looking at something else.
      const { top, height } = mark.getBoundingClientRect()
      if (top + height * 0.5 < 0 || top + height * 0.95 > innerHeight) mark.scrollIntoView({ block: 'center', behavior: 'instant' })
      egg.hold(mark, drop, voice, mark.dataset.inside!)
    }, WAIT) as unknown as number
  }
  const release = (how: 'release' | 'undo') => {
    if (!waiting) return
    clearTimeout(waiting)
    waiting = 0
    if (how === 'release' && !long) voice.tapped()
    drop[how]()
    egg?.release()
  }
  const at = ({ clientX, clientY }: MouseEvent) => {
    const { left, top, width } = mark.getBoundingClientRect(), one = width / 700
    return Math.hypot(((clientX - left) / one - 239) / 62, ((clientY - top) / one - 315) / 84) < 1
  }
  // The letters around it are text, which a mouse can select.
  const logo = mark.parentElement!
  logo.addEventListener('mousedown', (event) => { if (at(event)) event.preventDefault() })
  logo.addEventListener('pointerdown', (event) => {
    if (event.button || !at(event)) return
    from = [event.clientX, event.clientY]
    mark.setPointerCapture(event.pointerId)
    voice.wake(event.pointerType === 'mouse', event.pointerType === 'touch')
    press()
  })
  logo.addEventListener('contextmenu', (event) => { if (waiting) event.preventDefault() })
  addEventListener('pointermove', (event) => { if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 40) release('release') })
  // What was pushed before does not count for somewhere else.
  addEventListener('pointerdown', () => (from = undefined), { capture: true })
  // It has been let go already when the inside opens, as that has the focus then. But only now does a phone allow sound.
  for (const type of ['pointerup', 'touchend']) addEventListener(type, () => { if (from) voice.wake(true) }, { capture: true })
  for (const type of ['pointerup', 'blur']) addEventListener(type, () => release('release'))
  // A finger that scrolls.
  addEventListener('pointercancel', () => release('undo'))
  addEventListener('keydown', (event) => { if (event.key === 'b' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) { from = undefined; voice.wake(true); press() } })
  addEventListener('keyup', ({ key }) => { if (key === 'b') release('release') })
  console.log('%cdo not feed the shark.', 'color:#ea2a44')
}

// The sea has the pointer, and gives it back. Its player loads itself when it is as near.
const shore = new IntersectionObserver(([entry]) => {
  if (!entry!.isIntersecting) return
  shore.disconnect()
  if (!still.matches) import('./sea.ts').then(({ begin }) => begin(by('sea')))
}, { rootMargin: '300px' })
shore.observe(by('sea'))
