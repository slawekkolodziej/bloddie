/** Lets the players take turns with more and more animations, each in a page of its own, and shows how far each gets. */
import type { Contest, Film, Format, Measured, Name, Shown } from './contestants.ts'

const by = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** `load` is all that the player downloads for the first animation, with gzip and without the animation. Measured with scripts/bench-loads.ts. */
interface Player { name: Name; title: string; note: string; load: number; ours?: true }
const players: Record<Format, Player[]> = {
  lottie: [
    { name: 'built', title: 'Bloddie', note: 'with its build plugin', load: 82500, ours: true },
    { name: 'bloddie', title: 'Bloddie', note: 'the same file as the others', load: 112452, ours: true },
    { name: 'lottie-svg', title: 'lottie-web', note: 'SVG', load: 76318 },
    { name: 'lottie-canvas', title: 'lottie-web', note: 'canvas', load: 76318 },
    { name: 'thorvg', title: 'ThorVG', note: 'its own player', load: 288355 },
    { name: 'skottie', title: 'Skottie', note: 'CanvasKit, WebGL', load: 3352465 },
    { name: 'dotlottie', title: 'dotlottie-web', note: 'as it comes', load: 529995 },
    { name: 'dotlottie-worker', title: 'dotlottie-web', note: 'in a worker', load: 545551 },
  ],
  rive: [
    { name: 'built', title: 'Bloddie', note: 'with its build plugin', load: 121695, ours: true },
    { name: 'rive-canvas', title: 'Rive', note: 'canvas', load: 1188526 },
    { name: 'rive-webgl2', title: 'Rive', note: 'WebGL2', load: 1367556 },
  ],
}
const STEPS = [9, 16, 25, 36, 49, 64, 81, 100, 144, 196, 256, 324, 400]
/** Of 60, on every display. */
const SMOOTH = 54
/** Enough animations for each to have work, and few enough that most are smooth. */
const TYPICAL = 9

interface Result extends Player {
  /** The most animations that were smooth, or all that there are. */
  most: number
  /** More than there are here. */
  all?: true
  start?: number
  busy?: number
  blocked?: number
  steps: Turn[]
  error?: string
}

let films: Promise<Shown> | undefined
const getFilms = () => (films ??= fetch('/bench/files.json').then((it) => it.json()))

/** A new page in `stage`, instead of the one that was there. */
async function seat(stage: HTMLElement): Promise<Contest> {
  stage.replaceChildren()
  const frame = document.createElement('iframe')
  frame.title = 'A player'
  frame.src = '/bench/frame'
  await new Promise((done) => (frame.onload = done, stage.append(frame)))
  return (frame.contentWindow as unknown as { contest: Contest }).contest
}
const within = <T>(work: Promise<T>, ms: number) => Promise.race([work, pause(ms).then(() => Promise.reject(new Error('It takes too long')))])

let running: AbortController | undefined
const say = (text: string) => (by('now').textContent = text)
const nameOf = ({ title, note }: Player) => `${title} (${note})`

type Turn = Measured & { n: number; start: number; blocked?: number }
/** What has been measured so far. A player can take the whole page with it, and then the next visit goes on from here. */
interface Notes { format: Format; turns: Record<string, Turn | string>; during?: string }
let notes: Notes | undefined
const KEEP = 'bloddie-benchmark'
const keep = () => notes ? sessionStorage.setItem(KEEP, JSON.stringify(notes)) : sessionStorage.removeItem(KEEP)

/** One turn: `n` animations, in a page of its own. */
async function turn(player: Player, films: Film[], n: number, again = false): Promise<Turn> {
  const { signal } = running!, key = `${player.name} ${n}${again ? ' again' : ''}`, known = notes!.turns[key]
  if (typeof known === 'string') throw new Error(known)
  if (known) return known
  say(n === 1 ? `Loading ${nameOf(player)}` : `${n} animations: ${nameOf(player)}${again ? ', once more' : ''}`)
  notes!.during = key
  keep()
  // Some players pause what is not in view, and would have it easier.
  const { top, bottom } = by('stage').getBoundingClientRect()
  if (top < 0 || bottom > innerHeight) by('stage').scrollIntoView({ block: 'center', behavior: 'instant' })
  let it: Turn | string
  try {
    const contest = await seat(by('stage'))
    const start = await within(contest.start(player.name, films, n), 20_000)
    // Until compilers and caches are done.
    await pause(500)
    signal.throwIfAborted()
    it = { n, start, ...await contest.measure(1500), ...(n === TYPICAL && { blocked: await contest.block(1000) }) }
  } catch (error) {
    it = 'failed'
    console.warn(key, error)
  }
  signal.throwIfAborted()
  notes!.turns[key] = it
  delete notes!.during
  keep()
  if (typeof it === 'string') throw new Error(it)
  return it
}

/** Times a second that an empty page is called. */
async function refresh() {
  await seat(by('stage'))
  let calls = 0, on = true
  const count = () => { calls++; if (on) requestAnimationFrame(count) }
  requestAnimationFrame(count)
  const from = performance.now()
  await pause(1000)
  on = false
  return calls / (performance.now() - from) * 1000
}

async function race(format: Format) {
  if (notes?.format !== format) notes = { format, turns: {} }
  running = new AbortController()
  const { signal } = running, all: Result[] = players[format].map((it) => ({ ...it, most: 0, steps: [] }))
  const gone = () => document.hidden && running?.abort(new Error('The page was not in view. Please start again.'))
  document.addEventListener('visibilitychange', gone)
  // A phone goes dark after half a minute.
  const lock = await navigator.wakeLock?.request('screen').catch(() => undefined)
  try {
    const shown = (await getFilms())[format], hertz = await refresh()
    if (hertz < SMOOTH) throw new Error(`Your browser runs at only ${Math.round(hertz)} fps. Turn off the low power mode and start again.`)
    /** Whether that many are smooth. It has a second try. */
    const smooth = async (player: Result, n: number) => {
      for (const again of [false, true]) {
        const it = await turn(player, shown, n, again).catch((error: Error) => { signal.throwIfAborted(); player.error = error.message })
        if (!it) break
        player.steps.push(it)
        if (n === TYPICAL && !again) Object.assign(player, { start: it.start, busy: it.busy, blocked: it.blocked })
        if (Math.min(it.frames, it.page) >= SMOOTH) { player.most = n; return true }
      }
      return false
    }
    // Nobody waits for the network in what counts.
    for (const player of all) await turn(player, shown, 1).catch(() => signal.throwIfAborted())
    let left = all
    for (const n of STEPS) {
      const next: Result[] = []
      for (const player of left) {
        if (await smooth(player, n)) next.push(player)
        // Who cannot do so many may still do a few.
        else if (n === STEPS[0]) for (const few of [4, 1]) if (await smooth(player, few)) break
        show(all)
      }
      left = next
    }
    for (const it of left) it.all = true
    show(all)
    say('Done.')
    notes = undefined
    keep()
    return { format, hertz, agent: navigator.userAgent, screen: [innerWidth, innerHeight, devicePixelRatio], cores: navigator.hardwareConcurrency, all }
  } finally {
    document.removeEventListener('visibilitychange', gone)
    void lock?.release()
    by('stage').replaceChildren()
    running = undefined
  }
}

const node = (tag: string, text = '', kind = '') => Object.assign(document.createElement(tag), { textContent: text, className: kind })
/** Bars in a table, as in Bars.astro. */
function bars(head: string, text: string, all: Result[], value: (it: Result) => number | undefined, words: (value: number, it: Result) => string) {
  const table = node('table', '', 'bars'), body = node('tbody'), most = Math.max(...all.map((it) => value(it) ?? 0), 1e-9)
  for (const it of all) {
    const row = node('tr', '', it.ours ? 'ours' : ''), th = node('th', it.title), td = node('td'), bar = node('span', '', 'bar'), is = value(it)
    ;(th as HTMLTableCellElement).scope = 'row'
    th.append(node('small', it.note))
    bar.style.setProperty('--w', `${((is ?? 0) / most) * 100}%`)
    td.append(bar, node('b', is === undefined ? it.error ?? '–' : words(is, it)))
    row.append(th, td)
    body.append(row)
  }
  table.append(body)
  return [node('h3', head), node('p', text, 'fine'), table]
}

function show(all: Result[]) {
  by('results').replaceChildren(
    ...bars('Smooth animations at once', 'More is better.', all, (it) => it.most || (it.error ? undefined : 0), (n, it) => `${n}${it.all ? '+' : ''}`),
    ...bars('Page time', `Milliseconds of each second that ${TYPICAL} animations take from your page. Less is better.`, all, (it) => it.busy, (n) => `${n < 10 ? n.toFixed(1) : Math.round(n)} ms`),
    ...bars('While the page is busy', 'Frames that an animation still draws in a second in which the page works on something else. More is better.', all, (it) => it.blocked, (n) => `${Math.round(n)}`),
    ...bars('Start', `Until all of ${TYPICAL} animations have drawn, with everything in the cache. Less is better.`, all, (it) => it.start, (n) => `${Math.round(n)} ms`),
    ...bars('Download', 'The player, with gzip and without the animation. Less is better.', all, (it) => it.load, (n) => `${Math.round(n / 1024)} KB`),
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
  rivals()
}

const go = by<HTMLButtonElement>('go'), copy = by('copy')
let last = ''
go.onclick = async () => {
  if (running) return running.abort(new Error('Stopped.'))
  part()
  go.textContent = 'stop'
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
}
copy.onclick = () => navigator.clipboard.writeText(last).then(() => (copy.textContent = 'copied'))

// Two of them side by side.
const rival = by<HTMLSelectElement>('rival'), many = by<HTMLInputElement>('many'), block = by<HTMLButtonElement>('block')
function rivals() {
  rival.replaceChildren(...players[format].filter((it) => !it.ours).map((it) => new Option(nameOf(it), it.name)))
}
let round = 0
function part() {
  round++
  for (const id of ['ours', 'theirs']) {
    by(id).replaceChildren()
    by(id).nextElementSibling!.querySelector('span')!.textContent = ''
  }
  block.disabled = true
}
async function duel() {
  if (running) return
  part()
  const mine = round, shown = (await getFilms())[format], n = Number(many.value) ** 2
  await Promise.all((['ours', 'theirs'] as const).map(async (id) => {
    const contest = await seat(by(id)), label = by(id).nextElementSibling!.querySelector('span')!
    await contest.start(id === 'ours' ? 'built' : rival.value as Name, shown, n).catch((error: Error) => (label.textContent = error.message))
    void (async () => {
      while (mine === round) {
        const { frames, page } = await contest.measure(1000)
        if (mine === round) label.textContent = `${Math.round(id === 'ours' || rival.value.endsWith('worker') ? frames : Math.min(frames, page))} fps`
      }
    })()
  }))
  if (mine === round) block.disabled = false
}
by('duel').onclick = duel
rival.onchange = () => { if (round) void duel() }
many.oninput = () => (by('count').textContent = `${Number(many.value) ** 2}`)
many.onchange = () => { if (!block.disabled) void duel() }
block.onclick = () => {
  const until = performance.now() + 2000
  while (performance.now() < until);
}
rivals()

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
  say(during ? `The page ended during: ${during}. Press "go on" for the others.` : 'Press "go on" to continue.')
}
