/** What the page does itself: tabs, and the things that visitors can poke. All of it waits for them. */
import type { Player, Stats } from 'bloddie'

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

// The dish. Each germ lives up to frame 180; what comes after that is its end, and a new one.
const dish = by('dish'), germs = [...dish.querySelectorAll<Element>('.germ')], gone = new Set<Element>()
function squash(germ: Element | undefined) {
  if (!germ?.player || gone.has(germ)) return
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

// The worker knows what it does. The player's script is already there, this only gets hold of it.
let ask: Promise<() => Promise<Stats>> | undefined
const stats = async () => {
  const src = document.querySelector<HTMLScriptElement>('script[data-bloddie]')?.src
  ask ??= import(/* @vite-ignore */ src!).then((player: { stats(): Promise<Stats> }) => player.stats)
  return (await ask)()
}
const count = (name: string, text: string) => { dish.parentElement!.querySelector(`[data-count=${name}]`)!.textContent = text }
let before: [Stats, number] | undefined, counting = 0
const tell = async () => {
  const now = await stats(), time = performance.now()
  if (before && now.wakeups > before[0].wakeups) {
    const frames = now.wakeups - before[0].wakeups
    count('rate', `${Math.round((frames * 1000) / (time - before[1]))}`)
    count('busy', ((now.busy - before[0].busy) / frames).toFixed(1))
    count('playing', `${now.playing}`)
  }
  before = [now, time]
}
seen(dish, (is) => {
  clearInterval(counting)
  before = undefined
  if (is) { setTimeout(tell, 300); counting = setInterval(tell, 1000) as unknown as number }
})

const clamp = by<HTMLButtonElement>('clamp'), clamped = by('clamped')
clamp.onclick = async () => {
  clamp.disabled = true
  clamped.textContent = 'clamping.'
  // Firefox often holds up canvases of workers, too, if the page gets stuck right after a click, with any code that draws there.
  setTimeout(async () => {
    const start = await stats(), from = performance.now()
    while (performance.now() - from < 2000);
    const end = await stats()
    clamped.textContent = `the main thread stood still for ${((performance.now() - from) / 1000).toFixed(1)} s. the worker drew ${end.wakeups - start.wakeups} frames meanwhile, ${(end.renders - start.renders).toLocaleString('en')} pictures.`
    clamp.disabled = false
    before = undefined
  }, 400)
}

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
    const code = card.querySelector('code')!
    code.textContent = code.textContent!.replace(/ ?direction="-1"/, '') + (negative ? ' direction="-1"' : '')
  }
}

// What is in the drop of the name? Nothing of it is loaded until somebody holds it, or the key B.
if (!still.matches) {
  const mark = document.querySelector<Element>('.mark')!, WAIT = 280
  let waiting = 0, egg: typeof import('./egg.ts') | undefined, from = [0, 0]
  const press = () => { waiting ||= setTimeout(async () => { egg ??= await import('./egg.ts'); if (waiting) egg.hold(mark, mark.dataset.inside!) }, WAIT) as unknown as number }
  const release = () => {
    if (!waiting) return
    clearTimeout(waiting)
    waiting = 0
    egg?.release()
  }
  mark.addEventListener('pointerdown', (event) => {
    const { left, top, width } = mark.getBoundingClientRect(), one = width / 700, x = (event.clientX - left) / one - 239, y = (event.clientY - top) / one - 235
    if (event.button || Math.hypot(x / 62, y / 84) > 1) return
    from = [event.clientX, event.clientY]
    mark.setPointerCapture(event.pointerId)
    press()
  })
  mark.addEventListener('contextmenu', (event) => { if (waiting) event.preventDefault() })
  addEventListener('pointermove', (event) => { if (waiting && Math.hypot(event.clientX - from[0]!, event.clientY - from[1]!) > 40 && event.pointerType) release() })
  for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, release)
  addEventListener('keydown', (event) => { if (event.key === 'b' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) { from = [NaN, 0]; press() } })
  addEventListener('keyup', ({ key }) => { if (key === 'b') release() })
  console.log('%cdo not hold the drop in the name. if you have no mouse, do not hold b.', 'color:#ea2a44')
}
