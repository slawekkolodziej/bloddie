/** Lets the players take turns with more and more animations, each in a page of its own, and shows how far each gets. */
import type { Contest, Film, First, Format, Measured, Shown } from './contestants.ts'
import { type Player, players } from './players.ts'
import { clear, framed, load, nameOf } from './stage.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

const STEPS = [16, 25, 36, 49, 64, 81, 100, 144, 196, 256, 324, 400]
/** Of 60, on every display. */
const SMOOTH = 54
/** Enough animations for each to have work, and few enough that most are smooth. */
const TYPICAL = 9
/** Each has so many turns with that many, and the median counts: the first ones after something else are often slow. */
const ROUNDS = 5
/** First visits, each with another file. Everything is downloaded again, so they are few. */
const VISITS = 3

interface Result extends Player {
  /** The most animations that were smooth, or all that there are. */
  most?: number
  /** More than there are here. */
  all?: true
  start?: number
  busy?: number
  blocked?: number | null
  visits: First[]
  steps: Turn[]
  error?: string
}

let films: Promise<Shown> | undefined
const getFilms = () => (films ??= fetch('/bench/files.json').then((it) => it.json()))

/** A new page in `stage`, instead of the one that was there. */
async function seat(stage: HTMLElement, src = '/bench/frame'): Promise<Contest> {
  stage.replaceChildren()
  const frame = document.createElement('iframe')
  frame.title = 'A player'
  frame.src = src
  await new Promise((done) => (frame.onload = done, stage.append(frame)))
  return (frame.contentWindow as unknown as { contest: Contest }).contest
}
const within = <T>(work: Promise<T>, ms: number) => Promise.race([work, pause(ms).then(() => Promise.reject(new Error('It takes too long')))])

let running: AbortController | undefined
const say = (text: string) => (by('now').textContent = text)

type Turn = Measured & { n: number; start: number; blocked?: number | null }
/** What has been measured so far. A player can take the whole page with it, and then the next visit goes on from here. */
interface Notes { format: Format; turns: Record<string, Turn | First | string>; during?: string }
let notes: Notes | undefined
const KEEP = 'bloddie-benchmark'
const keep = () => notes ? sessionStorage.setItem(KEEP, JSON.stringify(notes)) : sessionStorage.removeItem(KEEP)

/** Does something with a player that may fail or take the page with it, but only once. */
async function careful<T extends Turn | First>(key: string, words: string, work: () => Promise<T>): Promise<T> {
  const { signal } = running!, known = notes!.turns[key]
  if (typeof known === 'string') throw new Error(known)
  if (known) return known as T
  say(words)
  notes!.during = key
  keep()
  // Some players pause what is not in view, and would have it easier.
  const { top, bottom } = by('stage').getBoundingClientRect()
  if (top < 0 || bottom > innerHeight) by('stage').scrollIntoView({ block: 'center', behavior: 'instant' })
  const it = await work().catch((error) => (console.warn(key, error), 'failed'))
  signal.throwIfAborted()
  notes!.turns[key] = it
  delete notes!.during
  keep()
  if (typeof it === 'string') throw new Error(it)
  return it
}

/** One turn: `n` animations, in a page of its own. */
const turn = (player: Player, films: Film[], n: number, round = 1): Promise<Turn> =>
  careful(`${player.name} ${n}${round > 1 ? ` #${round}` : ''}`, round ? `${n} animations: ${nameOf(player)}${round > 1 ? `, turn ${round}` : ''}` : `Loading ${nameOf(player)}`, async () => {
    const contest = await seat(by('stage')), start = await within(contest.start(player.name, films, n), 20_000)
    // Until compilers and caches are done.
    await pause(500)
    running!.signal.throwIfAborted()
    return { n, start, ...await contest.measure(1500), ...(n === TYPICAL && round === 1 && { blocked: await contest.block(1000) }) }
  })

/** One animation, in a page whose files have a new address each time, so that no cache has them. */
const visit = (player: Player, { name }: Film): Promise<First> =>
  careful(`${player.name} first ${name}`, `First visit: ${nameOf(player)}`, async () => {
    const contest = await seat(by('stage'), `/bench/fresh/${Date.now().toString(36)}/first/${player.name}-${name}`)
    return within(contest.first!, 30_000)
  })

/** A page without a player: how often it is called, and what the meter and the browser take from it. */
async function empty() {
  const contest = await seat(by('stage'))
  await pause(500)
  return contest.measure(1500)
}
/** Whoever is first has a cooler device and an emptier browser, so somebody else is each time. */
const rotate = <T>(all: T[], by: number) => [...all.slice(by % all.length), ...all.slice(0, by % all.length)]
const median = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1]!

async function race(format: Format) {
  if (notes?.format !== format) notes = { format, turns: {} }
  running = new AbortController()
  const { signal } = running, all: Result[] = players[format].map((it) => ({ ...it, visits: [], steps: [] }))
  const gone = () => document.hidden && running?.abort(new Error('The page was not in view. Please start again.'))
  document.addEventListener('visibilitychange', gone)
  // A phone goes dark after half a minute.
  const lock = await navigator.wakeLock?.request('screen').catch(() => undefined)
  try {
    const shown = (await getFilms())[format], blank = [await empty()], hertz = blank[0]!.page
    if (hertz < SMOOTH) throw new Error(`Your browser runs at only ${Math.round(hertz)} fps. Turn off the low power mode and start again.`)
    const attempt = async (player: Result, n: number, round?: number) => {
      const it = await turn(player, shown, n, round).catch((error: Error) => { signal.throwIfAborted(); player.error = error.message })
      if (it) player.steps.push(it)
      return it
    }
    const enough = (it: Turn | void) => !!it && it.frames !== null && Math.min(it.frames, it.page) >= SMOOTH
    for (const [i, film] of shown.slice(0, VISITS).entries()) for (const player of rotate(all, i * 3)) {
      const it = await visit(player, film).catch(() => signal.throwIfAborted())
      if (it) player.visits.push(it)
      show(all)
    }
    // One of each file, so that nobody waits for the network in what counts, and nobody downloads for the others.
    for (const player of all) await turn(player, shown, shown.length, 0).catch(() => signal.throwIfAborted())
    let left: Result[] = []
    for (let round = 1; round <= ROUNDS; round++) {
      blank.push(await empty())
      for (const player of rotate(all, round * 2)) {
        if (!player.error) await attempt(player, TYPICAL, round)
        const turns = player.steps.filter((it) => it.n === TYPICAL)
        if (!turns.length) continue
        const of = (key: 'start' | 'busy') => median(turns.map((it) => it[key]))
        Object.assign(player, { start: of('start'), busy: Math.max(0, of('busy') - median(blank.map((it) => it.busy))), blocked: turns[0]!.blocked })
        if (turns[0]!.frames !== null) player.most = turns.filter(enough).length > turns.length / 2 ? TYPICAL : 0
        show(all)
      }
    }
    for (const player of all) {
      if (player.most === undefined) continue
      if (player.most) left.push(player)
      // Who cannot do so many may still do a few.
      else for (const few of [4, 1]) if (enough(await attempt(player, few))) { player.most = few; break }
    }
    for (const [i, n] of STEPS.entries()) {
      const next: Result[] = []
      for (const player of rotate(left, i)) {
        // Everybody has a second try.
        if (enough(await attempt(player, n)) || (!player.error && enough(await attempt(player, n, 2)))) {
          player.most = n
          next.push(player)
        }
        show(all)
      }
      left = next
    }
    for (const it of left) it.all = true
    show(all)
    say('Done.')
    notes = undefined
    keep()
    return { format, hertz, agent: navigator.userAgent, blank, screen: [innerWidth, innerHeight, devicePixelRatio], cores: navigator.hardwareConcurrency, all }
  } finally {
    document.removeEventListener('visibilitychange', gone)
    void lock?.release()
    by('stage').replaceChildren()
    running = undefined
  }
}

const node = (tag: string, text = '', kind = '') => Object.assign(document.createElement(tag), { textContent: text, className: kind })
/** Bars in a table, as in Bars.astro, with the best first. */
function bars(head: string, text: string, best: 'most' | 'least', all: Result[], value: (it: Result) => number | undefined, words: (value: number, it: Result) => string, then?: (it: Result) => number | undefined) {
  const table = node('table', '', 'bars'), body = node('tbody'), most = Math.max(...all.map((it) => then?.(it) ?? value(it) ?? 0), 1e-9)
  const worth = (it: Result) => { const is = value(it); return is === undefined ? -Infinity : best === 'most' ? is + (it.all ? 1 : 0) : -is }
  for (const it of [...all].sort((a, b) => worth(b) - worth(a) || 0)) {
    const row = node('tr', '', it.ours ? 'ours' : ''), th = node('th', it.title), td = node('td'), bar = node('span', '', 'bar'), is = value(it), later = then?.(it)
    ;(th as HTMLTableCellElement).scope = 'row'
    th.append(node('small', it.note))
    bar.style.setProperty('--w', `${((is ?? 0) / most) * 100}%`)
    if (later! > is! * 1.02) {
      bar.classList.add('two')
      bar.style.setProperty('--v', `${((later! - is!) / most) * 100}%`)
    }
    td.append(bar, node('b', is === undefined ? it.error ?? '–' : words(is, it)))
    row.append(th, td)
    body.append(row)
  }
  table.append(body)
  return [node('h3', head), node('p', text, 'fine'), table]
}

function show(all: Result[]) {
  const visits = (key: keyof First) => ({ visits }: Result) => visits.length ? median(visits.map((it) => it[key])) : undefined
  by('results').replaceChildren(
    ...bars('First frame', 'A first visit to a page with one animation, over your connection and with nothing in the cache: until you see it, then until it moves. Less is better.', 'least', all, visits('seen'), (n, it) => { const then = visits('moves')(it)!; return `${Math.round(n)}${then > n * 1.02 ? ` / ${Math.round(then)}` : ''} ms` }, visits('moves')),
    ...bars('Smooth animations at once', 'More is better.', 'most', all, (it) => it.most, (n, it) => `${n}${it.all ? '+' : ''}`),
    ...bars('Page time', `Milliseconds of each second that ${TYPICAL} animations take from your page, without what an empty page takes. Less is better.`, 'least', all, (it) => it.busy, (n) => `${n < 10 ? n.toFixed(1) : Math.round(n)} ms`),
    ...bars('While the page is busy', 'Frames that an animation still draws in a second in which the page works on something else. More is better.', 'most', all, (it) => it.blocked ?? undefined, (n) => `${Math.round(n)}`),
    ...bars('Start', `Until all of ${TYPICAL} animations have drawn, with everything in the cache. Less is better.`, 'least', all, (it) => it.start, (n) => `${Math.round(n)} ms`),
    ...bars('Download', 'The player, with gzip and without the animation. Less is better.', 'least', all, (it) => it.load, (n) => `${Math.round(n / 1024)} KB`),
  )
}

let format: Format = 'lottie'
const choices = document.querySelectorAll<HTMLElement>('[data-format]')
for (const it of choices) it.onclick = () => {
  if (running) return
  format = it.dataset.format as Format
  for (const one of choices) one.ariaPressed = `${one === it}`
  notes = undefined
  keep()
  go.textContent = 'start'
  part()
  void watch()
}

const go = by<HTMLButtonElement>('go'), copy = by('copy')
let last = ''
go.onclick = async () => {
  if (running) return running.abort(new Error('Stopped.'))
  part()
  go.textContent = 'stop'
  by('stage').hidden = false
  copy.hidden = true
  try {
    last = JSON.stringify(await race(format), (_, it) => typeof it === 'number' ? Math.round(it * 10) / 10 : it)
    copy.hidden = false
    // Only the preview has it, so that nobody has to copy anything.
    if (import.meta.env.PUBLIC_RESULTS) void fetch(import.meta.env.PUBLIC_RESULTS, { method: 'POST', body: last }).then((it) => it.ok && say('Done. The results are saved.'))
  } catch (error) {
    say((error as Error).message)
    notes = undefined
    keep()
  }
  go.textContent = 'start again'
  void watch()
}
copy.onclick = () => navigator.clipboard.writeText(last).then(() => (copy.textContent = 'copied'))

// The same files on the stage, for whoever wants to look at them.
const many = by<HTMLInputElement>('many'), block = by<HTMLButtonElement>('block')
let near = false
/** Shows them, as soon as somebody gets there and nothing is measured. */
async function watch() {
  if (running || !near) return
  // Two may ask before the files are there.
  block.disabled = false
  const films = (await getFilms())[format], n = Number(many.value) ** 2, mine = players[format].filter((it) => it.ours)
  const ours = mine.find((it) => it.name === 'built'), same = mine.find((it) => it.name === 'bloddie')
  const variants = mine.length > 2 ? mine.map((it) => ({ name: it.name, label: it.note, side: () => framed(it, films, n) })) : undefined
  // For Rive there is only what the build makes. The smallest of the others comes first.
  load({
    ...(variants ? { variants } : { ...(same && { original: () => framed(same, films, n) }), optimized: () => framed(ours!, films, n) }),
    films: () => films,
    many: n,
    rivals: players[format].filter((it) => !it.ours).sort((a, b) => a.load - b.load),
    free: format === 'rive',
  })
}
function part() {
  clear()
  block.disabled = true
}
new IntersectionObserver(([entry]) => {
  near = entry!.isIntersecting
  if (near && block.disabled) void watch()
}, { threshold: 0.4 }).observe(by('bed'))
many.oninput = () => (by('count').textContent = `${Number(many.value) ** 2}`)
many.onchange = () => watch()
block.onclick = () => {
  const until = performance.now() + 2000
  while (performance.now() < until);
}

const died = sessionStorage.getItem(KEEP)
if (died) {
  notes = JSON.parse(died) as Notes
  const { format: was, during, turns } = notes
  // It was gone in the middle of a turn. Whoever has left on purpose did that, too, and can start from the beginning.
  if (during) turns[during] = 'crashed'
  document.querySelector<HTMLElement>(`[data-format=${was}]`)!.click()
  notes = { format: was, turns }
  keep()
  go.textContent = 'go on'
  go.scrollIntoView({ block: 'center', behavior: 'instant' })
  say(during ? `The page ended during: ${during}. Press "go on" for the others.` : 'Press "go on" to continue.')
}
