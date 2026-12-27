import { $, choices, el } from './dom.ts'
import { FORMATS, kb, listOf, marksOf, setupOf, type Entry, type Format, type Mark, type Setup } from './data.ts'
import { find, type Found } from './filter.ts'
import { Grid } from './grid.ts'
import { formatFor, PLAYERS, prepare, workers, type PlayerName } from './players.ts'
import { BACKGROUNDS, CELLS, FRESH, read, SORTS, write, type Sort, type State } from './state.ts'
import { View } from './view.ts'

const STEPS = [1, 5, 10, 25, 50, 100, 250, 500, 1024, 2048, 5120].map((it) => it * 1024)
const EXAM = 'Hold-out files are our exam: agents never look at them, so what you see here should not end up in a fix.'

let state = read()
let files: Entry[] = []
let exam: Entry[] = []
let marks: Record<string, Mark> = {}
let found: Found
let setup: Setup

const grid = new Grid($('grid') as HTMLUListElement, (it) => (it.exam ? '#' : write({ ...state, file: it.path, ...FRESH, players: [state.player] })), (at) => {
  state.at = at
  keep()
})
const view = new View($('view'), {
  change(some) {
    Object.assign(state, some)
    // Whoever opens the link has no hold-out files.
    if (!shown?.exam) keep()
  },
  step: (by) => {
    const next = found.files[found.files.indexOf(shown!) + by]
    if (next) show(next, true)
  },
  close: () => (opened ? history.back() : leave()),
  marked(it, mark) {
    if (mark) marks[it.path] = mark
    else delete marks[it.path]
  },
})
/** The file that is open. */
let shown: Entry | undefined
/** Whether the page before this one in the history is the grid. */
let opened = false

let keeping = 0
/** Safari takes a hundred of these in half a minute, and throws after that. */
function keep() {
  clearTimeout(keeping)
  keeping = window.setTimeout(() => history.replaceState({ opened }, '', write(state)), 200)
}

function show(it: Entry, again = false) {
  clearTimeout(keeping)
  if (!again) state.players = [state.player]
  Object.assign(state, { file: it.exam ? '' : it.path, ...FRESH })
  if (again) history.replaceState({ opened }, '', write(state))
  else {
    history.replaceState({ opened }, '', write({ ...state, file: '' }))
    opened = true
    history.pushState({ opened }, '', write(state))
  }
  display(it)
}

function display(it: Entry) {
  shown = it
  grid.close()
  $('browse').hidden = true
  const at = found.files.indexOf(it)
  document.title = it.name
  view.open(it, state, marks[it.path], { at, of: found.files.length })
}

/** Back to the grid, where the file is. */
function leave() {
  const last = shown
  shown = undefined
  opened = false
  view.close()
  $('browse').hidden = false
  document.title = 'Lottie and Rive files'
  Object.assign(state, { file: '', ...FRESH })
  keep()
  update()
  const at = last ? found.files.indexOf(last) : state.at
  grid.scrollTo(Math.max(0, at), !!last)
}

function update() {
  found = find(exam.length ? [...files, ...exam] : files, state, marks)
  const { q, format, category, exporter, from, to, mark, has } = state
  const input = $<HTMLInputElement>('q')
  if (document.activeElement !== input) input.value = q
  const counted = (map: Map<string, number>, any: string, chosen: string): [string, string][] => {
    if (chosen && !map.has(chosen)) map.set(chosen, 0)
    return [['', any], ...[...map].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]): [string, string] => [name, `${name} (${count})`])]
  }
  choices($('category'), counted(found.categories, 'All', category), category)
  choices($('exporter'), counted(found.exporters, 'All', exporter), exporter)
  const sizes = (any: string): [string, string][] => [['0', any], ...STEPS.map((it): [string, string] => [`${it}`, kb(it).replace('.0', '')])]
  choices($('from'), sizes('0'), `${from}`)
  choices($('to'), sizes('any'), `${to}`)
  choices($('mark'), [['', 'All files'], ['any', 'With a mark'], ['none', 'Without'], ['wrong', 'Wrong'], ['slow', 'Slow'], ['nice', 'Nice'], ['note', 'With a note']], mark)
  choices($('format'), [['', 'All'], ...Object.entries(FORMATS)], format)
  choices($('player'), Object.entries(PLAYERS), state.player)
  choices($('sort'), Object.entries(SORTS), state.sort)
  choices($('cell'), Object.entries(CELLS), state.cell)
  choices($('bg'), Object.entries(BACKGROUNDS), state.bg)
  document.documentElement.dataset.bg = state.bg
  const still = $('still')
  still.textContent = state.still ? 'Play' : 'Pause'
  still.ariaPressed = `${state.still}`
  const active = [q, format, category, exporter, from, to, mark].filter(Boolean).length + has.length
  $('filters-open').textContent = active ? `Filters (${active})` : 'Filters'
  $('reset').hidden = !active
  $('count').textContent = `${found.files.length.toLocaleString('en')} ${found.files.length === 1 ? 'file' : 'files'}`
  $('empty').hidden = !!found.files.length
  // Also under what is in it, but this is one that people come for.
  const machines = $('machines')
  machines.querySelector('input')!.checked = has.includes(MACHINE)
  machines.querySelector('small')!.textContent = `${found.tags.get(MACHINE) ?? 0}`
  tags()
  if (!shown) grid.set(found.files, state, marks)
}

const MACHINE = 'state-machine'

/** Kinds first, with what is under each once it is chosen or searched for. */
function tags() {
  const wanted = $<HTMLInputElement>('find-tag').value.toLowerCase().trim()
  const all = new Map(found.tags)
  for (const tag of state.has) if (!all.has(tag)) all.set(tag, 0)
  const names = [...all.keys()].filter((tag) => {
    const [kind, detail] = tag.split(':')
    return wanted ? tag.includes(wanted) : !detail || state.has.some((it) => it === kind || it.startsWith(`${kind}:`))
  }).sort()
  const focused = (document.activeElement as HTMLInputElement | null)?.name
  $('tags').replaceChildren(...names.map((tag) => {
    const [kind, detail] = tag.split(':')
    const input = el('input', { type: 'checkbox', name: `tag-${tag}`, checked: state.has.includes(tag) })
    input.onchange = () => choose(tag, input.checked)
    return el('label', { className: detail ? 'detail' : '' }, input, el('span', { textContent: detail ? (wanted ? `${kind}: ${detail}` : detail) : kind!.replaceAll('-', ' ') }), el('small', { textContent: `${all.get(tag)}` }))
  }))
  if (focused?.startsWith('tag-')) $('tags').querySelector<HTMLInputElement>(`[name="${CSS.escape(focused)}"]`)?.focus()
}

const choose = (tag: string, wanted: boolean) => change({ has: wanted ? [...state.has, tag] : state.has.filter((it) => it !== tag) })

function change(some: Partial<State>) {
  const moves = 'format' in some || !('still' in some || 'bg' in some || 'player' in some)
  Object.assign(state, some, moves && { at: 0 })
  update()
  if (moves) grid.scrollTo(0)
  keep()
}

function listen() {
  let typing = 0
  $('q').oninput = () => {
    clearTimeout(typing)
    typing = window.setTimeout(() => change({ q: $<HTMLInputElement>('q').value.trim() }), 120)
  }
  // Whoever asks for a player gets the files that it plays, and the other way round.
  $('player').onchange = () => {
    const player = $<HTMLSelectElement>('player').value as PlayerName
    change({ player, ...(formatFor(player) && formatFor(player) !== state.format && { format: formatFor(player)! }) })
  }
  $('format').onchange = () => {
    const format = $<HTMLSelectElement>('format').value as Format | ''
    change({ format, ...((formatFor(state.player) ?? format) !== format && { player: 'engine' }) })
  }
  for (const id of ['category', 'exporter', 'mark', 'cell', 'bg'] as const) $(id).onchange = () => change({ [id]: $<HTMLSelectElement>(id).value })
  for (const id of ['from', 'to'] as const) $(id).onchange = () => change({ [id]: Number($<HTMLSelectElement>(id).value) })
  const shuffle = () => change({ sort: 'shuffle', seed: 1 + Math.floor(Math.random() * 99_999) })
  $('sort').onchange = () => {
    const sort = $<HTMLSelectElement>('sort').value as Sort
    if (sort === 'shuffle') shuffle()
    else change({ sort })
  }
  $('shuffle').onclick = shuffle
  $('still').onclick = () => change({ still: !state.still })
  $('find-tag').oninput = tags
  $('machines').onchange = ({ target }) => choose(MACHINE, (target as HTMLInputElement).checked)
  const reset = () => {
    $<HTMLInputElement>('q').value = ''
    change({ q: '', format: '', player: 'engine', category: '', exporter: '', from: 0, to: 0, has: [], mark: '' })
  }
  $('reset').onclick = reset
  $('reset-too').onclick = reset
  const drawer = (open: boolean) => {
    document.body.classList.toggle('filtering', open)
    $('filters-open').ariaExpanded = `${open}`
    $(open ? 'category' : 'filters-open').focus({ preventScroll: true })
  }
  $('filters-open').onclick = () => drawer(!document.body.classList.contains('filtering'))
  $('filters-close').onclick = () => drawer(false)
  $('grid').addEventListener('click', (event) => {
    const li = (event.target as HTMLElement).closest('li')
    if (!li || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    show(found.files[Number(li.dataset.index)]!)
  })
  addEventListener('keydown', (event) => {
    if (shown || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape' && document.body.classList.contains('filtering')) return drawer(false)
    if ((event.target as HTMLElement).closest('input,select,textarea')) return
    if (event.key === '/') $('q').focus()
    else if (event.key === 's') shuffle()
    else if (event.key === 'p') change({ still: !state.still })
    else return
    event.preventDefault()
  })
  addEventListener('popstate', () => {
    clearTimeout(keeping)
    const last = shown
    state = read()
    opened = !!history.state?.opened
    const it = state.file && files.find(({ path }) => path === state.file)
    if (it) {
      shown = it
      update()
      return display(it)
    }
    if (last) leave()
    else {
      update()
      grid.scrollTo(state.at)
    }
  })
}

/** Programs that drive browsers do not even get the switch. */
function offerExam() {
  if (navigator.webdriver) return
  const input = el('input', { type: 'checkbox' })
  // Some browsers would remember it over a reload.
  input.autocomplete = 'off'
  input.onchange = async () => {
    exam = input.checked ? await listOf(true) : []
    if (input.checked) Object.assign(marks, await marksOf(true))
    change({})
  }
  $('exam').append(el('label', {}, input, el('span', { textContent: 'Show hold-out files' })), el('p', { textContent: EXAM }))
}

/** What the page and Bloddie's worker have to do, once a second. */
function measure() {
  let frames = 0
  let last = performance.now()
  let before = { busy: 0, renders: 0, memory: 0 }
  const count = () => {
    frames++
    requestAnimationFrame(count)
  }
  requestAnimationFrame(count)
  setInterval(async () => {
    const now = performance.now()
    const time = now - last
    const fps = Math.round((frames * 1000) / time)
    frames = 0
    last = now
    if (document.hidden || shown) return
    const it = await workers()
    const [busy, renders] = [it.busy - before.busy, it.renders - before.renders]
    before = it
    $('speed').textContent = `${fps} fps${renders > 0 ? ` · worker ${Math.round((busy / time) * 100)}%, ${Math.round((renders * 1000) / time)} pictures/s, ${Math.round(it.memory / 1048576)} MB` : ''}`
  }, 1000)
}

async function start() {
  // The page starts where the URL says, not where the browser thinks it was.
  history.scrollRestoration = 'manual'
  ;[setup, files, marks] = await Promise.all([setupOf(), listOf(false), marksOf(false)])
  prepare(setup)
  view.setup = setup
  $('version').textContent = `Bloddie as built ${new Date(setup.bloddie.built).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`
  $('none').hidden = files.some(({ category }) => category !== 'made')
  if (!location.search && matchMedia('(prefers-reduced-motion:reduce)').matches) state.still = true
  listen()
  offerExam()
  const { file, at } = state
  const it = files.find(({ path }) => path === file)
  if (file && !it) {
    update()
    // The server knows why.
    const why = await fetch(`/api/file/${file.split('/').map(encodeURIComponent).join('/')}`).then((response) => response.json()).then(({ error }) => error)
    state.file = ''
    alertOf(`${file}: ${why ?? 'there is no such file'}`)
  } else if (it) {
    shown = it
    update()
    display(it)
  } else {
    update()
    if (at) grid.scrollTo(at)
  }
  measure()
}

function alertOf(text: string) {
  $('browse').querySelector('main')!.prepend(el('p', { className: 'alert', aria: { role: 'alert' }, textContent: text }))
}

start().catch((error: Error) => alertOf(`This does not work: ${error.message}`))
