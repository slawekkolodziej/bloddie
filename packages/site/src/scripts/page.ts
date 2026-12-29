/** What the page does itself: tabs, and the things that visitors can poke. All of it waits for them. */
import type { Player } from 'bloddie'
import { HELD } from '../../animations/mark-times.ts'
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

// On a phone there is one card at a time. The drops below, and tabs if there are some, say which, and bring the others.
for (const cards of document.querySelectorAll<HTMLElement>('.swipe')) {
  const beads = [...cards.nextElementSibling!.children] as HTMLElement[], flips = cards.previousElementSibling ? ([...cards.previousElementSibling.children] as HTMLElement[]) : []
  const far = () => cards.scrollWidth - cards.clientWidth, last = beads.length - 1
  for (const all of [flips, beads]) all.forEach((it, i) => { it.onclick = () => cards.scrollTo({ left: (far() * i) / last }) })
  cards.addEventListener('scroll', () => {
    const at = Math.round((cards.scrollLeft / far()) * last)
    flips.forEach((flip, i) => { flip.ariaPressed = `${i === at}` })
    beads.forEach((bead, i) => bead.classList.toggle('on', i === at))
  }, { passive: true })
}

// The one that stays a Lottie file has a page of its own.
by('sing').onclick = () => {
  const place = by('resident'), frame = Object.assign(document.createElement('iframe'), { src: place.dataset.src, title: 'A cell that sings' })
  by('sing').textContent = 'loading'
  frame.onload = () => { by('sing').parentElement!.textContent = 'Now tap it.' }
  place.append(frame)
}

/** Only while it is on the screen, or little happens for nobody. */
const seen = (element: HTMLElement, is: (visible: boolean) => void) => new IntersectionObserver(([entry]) => is(entry!.isIntersecting)).observe(element)

// The heart: 60 beats a minute, and more for who scrolls. It calms down slowly.
const pulse = by('pulse'), rate = by('rate')
let visible = false, last = scrollY, speed = 1, calming = 0
seen(pulse, (is) => { visible = is; last = scrollY })
const beat = () => {
  pulse.player?.setSpeed(speed)
  rate.textContent = `${Math.round(speed * 60)} bpm`
}
const calm = () => {
  speed = speed < 1.03 ? 1 : 1 + (speed - 1) * 0.8
  beat()
  if (speed === 1) { clearInterval(calming); calming = 0 }
}
addEventListener('scroll', () => {
  const by = Math.abs(scrollY - last)
  last = scrollY
  if (!visible || still.matches) return
  speed = Math.min(3, speed + by / 900)
  calming ||= setInterval(calm, 250) as unknown as number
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
by('squash').onclick = () => {
  const alive = germs.filter((germ) => !gone.has(germ))
  squash(alive[Math.floor(Math.random() * alive.length)])
}

// The trial. Both groups are counted alike: one of the germs says which frame it draws, so what lies between two of those
// is how long nothing new was drawn.
const trial = by('trial'), clog = by<HTMLButtonElement>('clog'), clogged = by('clogged'), alive = by('alive')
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
      clogged.textContent = 'Now lottie-web draws the germs. Clog the main thread again.'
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
    clogged.textContent = 'Bloddie draws the germs again.'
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
  clogged.textContent = 'Taking the pulse first …'
  await wait(1000)
  const rate = (drawn.length - 1) / time, begin = time, from = performance.now()
  clogged.textContent = 'Clogged.'
  // Until that text is there. Firefox often stops the canvases of workers for good if a page gets stuck right after a click.
  await wait(60)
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
  ;[`${Math.round(rate)} fps`, `${Math.round(frames / (long - 2 * EDGE))} fps`, longest < 1 ? `${Math.round(longest * 1000)} ms` : `${longest.toFixed(1)} s`].forEach((text, i) => { cells[i]!.textContent = text })
  clogged.textContent = `The main thread was clogged for ${long.toFixed(1)} s. In that time, ${placebo ? 'lottie-web' : 'Bloddie'} drew ${frames} frames.${placebo ? '' : ' Now try the placebo.'}`
  clog.disabled = false
}
// Its clock stops with it. That is all it is there for.
let ticking = 0
const born = performance.now()
seen(dish, (is) => {
  clearInterval(ticking)
  if (still.matches) return
  if (is) ticking = setInterval(() => { alive.textContent = ((performance.now() - born) / 1000).toFixed(1) }, 100) as unknown as number
  // The others do that by themselves.
  if (shown !== is) placebo?.items.forEach((it) => (is ? it.play() : it.pause()))
  shown = is
})

// Blood types: a tap plays, and rhesus turns time around.
const bank = by('bank')
bank.addEventListener('click', ({ target }) => (target as HTMLElement).closest('button')?.querySelector<Element>('.type')?.play())
const rhesus = by<HTMLButtonElement>('rhesus')
rhesus.onclick = () => {
  const negative = rhesus.getAttribute('aria-pressed') !== 'true', sign = negative ? '−' : '+'
  rhesus.setAttribute('aria-pressed', `${negative}`)
  rhesus.querySelector('span')!.textContent = sign
  for (const drop of bank.querySelectorAll<Element>('.type')) {
    drop.toggleAttribute('data-negative', negative)
    if (negative) drop.setAttribute('direction', '-1')
    else drop.removeAttribute('direction')
    const card = drop.closest('li')!
    card.querySelector('sup')!.textContent = sign
    const line = card.querySelector<HTMLElement>('.attributes')!
    line.dataset.plain ??= line.textContent!
    line.querySelector('code')!.textContent = line.dataset[negative ? 'room' : 'plain']!
  }
}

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
