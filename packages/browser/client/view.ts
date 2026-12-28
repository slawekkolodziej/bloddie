/** One file, large, in one to four players that show the same frame. */
import { detailsOf, formatOf, kb, layersOf, saveMark, urlOf, VERDICTS, type Entry, type FileInfo, type Mark, type Setup, type Verdict } from './data.ts'
import { choices, el } from './dom.ts'
import { Inspector, type Start } from './inspector.ts'
import { machinesOf, valuesOf, type Machine, type Machines } from './machine.ts'
import { Again, MACHINISTS, open, PLAYERS, playersFor, type MachineEvent, type PlayerName, type Playing, type Run, type Work } from './players.ts'
import { BACKGROUNDS, FRESH, packInputs, SIZES, SPEEDS, unpackInputs, type State } from './state.ts'

const MOST = 4
/** What comes next to the engine when somebody asks for another player. */
const NEXT: PlayerName[] = ['lottie-svg', 'build', 'skottie', 'thorvg', 'lottie-canvas', 'raster', 'canvas', 'css', 'rive-webgl2', 'rive-canvas', 'engine']
const KEYS = [['Space', 'play or pause'], ['← →', 'previous or next file'], [', .', 'one frame back or on'], ['1 2 3', 'mark as wrong, slow or nice'], ['n', 'write a note'], ['b', 'another background'], ['a', 'one more player'], ['m', 'state machine on or off'], ['r', 'restart it'], ['Esc', 'back to all files']]

interface Host {
  /** What belongs into the URL. */
  change(some: Partial<State>): void
  step(by: number): void
  close(): void
  marked(it: Entry, mark: Mark | undefined): void
}

/** A player that is open or about to be. The one before it stays until this has something to show. */
interface Turn {
  stop: AbortController
  host: HTMLElement
  playing?: Playing
  before?: Turn
}

class Panel {
  readonly root: HTMLElement
  #turn: Turn | undefined
  #stage = el('div', { className: 'stage' })
  #select = el('select', { aria: { label: 'Player' } })
  #close = el('button', { type: 'button', textContent: '×', aria: { label: 'Remove this player' } })
  #line = el('p', { className: 'line' })
  #last: { at: number; work: Work } | undefined
  readonly name: PlayerName
  problem: string | undefined

  constructor(name: PlayerName, change: (to: PlayerName) => void, remove: () => void) {
    this.name = name
    this.choose(Object.keys(PLAYERS) as PlayerName[])
    this.#select.onchange = () => change(this.#select.value as PlayerName)
    this.#close.onclick = remove
    this.root = el('section', { className: 'panel', aria: { label: PLAYERS[name] } }, el('div', { className: 'head' }, this.#select, this.#close), this.#stage, this.#line)
  }

  get playing() {
    return this.#turn?.playing
  }

  get canvas() {
    const { host } = this.#turn ?? {}
    return host?.querySelector('canvas') ?? host?.querySelector('bloddie-player')?.shadowRoot?.querySelector('canvas') ?? undefined
  }

  /** The players that it can be. */
  choose(names: readonly PlayerName[]) {
    choices(this.#select, names.map((it) => [it, PLAYERS[it]]), this.name)
  }

  set alone(alone: boolean) {
    this.#close.hidden = alone
  }

  size(size: State['size'], entry: Entry) {
    const px = size === 'fit' ? 0 : size === '1' ? entry.width : (Number(size) * entry.width) / Math.max(entry.width, entry.height)
    this.#stage.style.setProperty('--px', px ? `${px}px` : '100cqw')
    this.#stage.classList.toggle('fixed', !!px)
  }

  /** `told`: something is new, a player or what it has to say. */
  async start(entry: Entry, told: () => void, { run, heard }: { run?: Run; heard?: Run['told'] } = {}, again = true) {
    const before = this.#turn
    const host = el('div', { className: 'host', style: `--w:${entry.width || 1};--h:${entry.height || 1}` })
    const turn: Turn = (this.#turn = { stop: new AbortController(), host, ...(before && { before }) })
    const { signal } = turn.stop
    const failed = (error: Error) => {
      if (signal.aborted) return
      this.#leave(turn)
      this.#turn = undefined
      if (error instanceof Again && again) return void this.start(entry, told, { ...(run && { run }), ...(heard && { heard }) }, false)
      this.problem = error.message
      this.#line.textContent = ''
      this.#stage.replaceChildren(el('p', { className: 'problem', textContent: error.message, aria: { role: 'status' } }))
      told()
    }
    this.problem = undefined
    this.#last = undefined
    // Under the one before, if there is one.
    if (before) this.#stage.prepend(host)
    else this.#stage.replaceChildren(host)
    this.#stage.classList.add('busy')
    if (!before) this.#line.textContent = ['build', 'css', 'raster', 'canvas'].includes(this.name) ? 'Building…' : 'Loading…'
    try {
      const playing = await open(this.name, { host, entry, signal, failed, warned: told, ...(run && { run }), ...(heard && { heard }) })
      if (signal.aborted) return playing.destroy()
      turn.playing = playing
      this.#leave(turn.before)
      delete turn.before
      if (!before) this.#line.textContent = ''
      told()
    } catch (error) {
      failed(error as Error)
    } finally {
      if (this.#turn === turn || !this.#turn) this.#stage.classList.remove('busy')
    }
  }

  #leave(turn: Turn | undefined) {
    for (let it = turn; it; it = it.before) {
      it.stop.abort()
      it.playing?.destroy()
      it.host.remove()
    }
  }

  async measure() {
    const { playing } = this
    if (!playing) return
    const work = await playing.work()
    const at = performance.now()
    const { made } = playing
    const parts = [made && `${{ css: 'CSS', raster: 'compiled, raster', canvas: 'compiled, 2D canvas', engine: 'the engine', riv: { css: 'CSS', compiled: 'compiled', program: 'a program' }[made.as!] }[made.kind]}, ${kb(made.file)}${made.player ? ` + player ${kb(made.player)}` : ''}`]
    if (work && this.#last) {
      const frames = work.frames - this.#last.work.frames
      const seconds = (at - this.#last.at) / 1000
      if (frames > 0) parts.push(`${Math.round(frames / seconds)} fps`)
      if (frames > 0 && work.busy !== undefined && this.#last.work.busy !== undefined) parts.push(`${((work.busy - this.#last.work.busy) / frames).toFixed(1)} ms each in ${work.where === 'worker' ? 'the worker' : 'the page'}`)
    }
    if (!work) parts.push('moved by the browser')
    if (work) this.#last = { at, work }
    this.#line.textContent = parts.filter(Boolean).join(' · ')
  }

  destroy() {
    this.#leave(this.#turn)
    this.#turn = undefined
    this.root.remove()
  }
}

export class View {
  setup!: Setup
  #root: HTMLElement
  #host: Host
  #entry: Entry | undefined
  #state!: State
  #panels: Panel[] = []
  #details: FileInfo | undefined
  #runs = true
  #frame = 0
  #then = 0
  #loop = 0
  #timer = 0
  #stage = el('div', { className: 'panels' })
  #name = el('h1', { tabIndex: -1 })
  #place = el('span', { className: 'place' })
  #play = el('button', { type: 'button', className: 'play' })
  #steps: HTMLButtonElement[]
  #slider = el('input', { type: 'range', step: '1', aria: { label: 'Frame' } })
  #number = el('input', { type: 'number', inputMode: 'numeric', aria: { label: 'Frame' } })
  #of = el('span')
  #speed = el('select')
  #size = el('select')
  #bg = el('select')
  #more = el('button', { type: 'button', textContent: 'Compare' })
  #info = el('div', { className: 'info' })
  #note = el('textarea', { rows: 2, placeholder: 'What is wrong, slow or nice about it', aria: { label: 'Note' } })
  #saved = el('span', { className: 'saved', aria: { role: 'status' } })
  #verdicts = new Map<Verdict, HTMLButtonElement>()
  #mark: Mark | undefined
  #saving = 0
  #machines: Machines | undefined
  /** The one that plays the file at the moment. */
  #machine: Machine | undefined
  /** Which start of it: the last one may still have something to say. */
  #start = 0
  #inspector = new Inspector({
    use: (machine) => this.#use(machine),
    start: (from) => (this.#entry!.free ? this.#again() : this.#restart(from)),
    set: (name, value) => this.#panels.forEach(({ playing }) => playing?.set?.(name, value)),
    fire: (name) => this.#panels.forEach(({ playing }) => playing?.fire?.(name)),
    at: (state, values) => {
      const machine = this.#machine ?? this.#machines!.all[0]!
      const usual = valuesOf(machine)
      this.#host.change({ state: machine.layer || state === machine.initial ? '' : state, inputs: packInputs([...values].filter(([name, value]) => usual.get(name) !== value)) })
    },
  })
  #plain = el('p', { className: 'plain' }, 'The state machine decides which frames play. ', el('button', { type: 'button', textContent: 'Turn it off', onclick: () => this.#use(undefined) }), ' to go through all of them.')
  #free = el('p', { className: 'plain', textContent: 'A state machine plays this file, so it has no frames to go through. The pointer and the inputs do the same in all players.' })

  constructor(root: HTMLElement, host: Host) {
    this.#root = root
    this.#host = host
    const button = (label: string, text: string, onclick: () => void) => el('button', { type: 'button', textContent: text, title: label, aria: { label }, onclick })
    for (const it of VERDICTS) this.#verdicts.set(it, el('button', { type: 'button', className: `verdict ${it}`, textContent: it[0]!.toUpperCase() + it.slice(1), onclick: () => this.#judge(it) }))
    this.#steps = [button('One frame back', '‹', () => this.#step(-1)), button('One frame on', '›', () => this.#step(1))]
    root.append(
      el('header', {}, el('button', { type: 'button', className: 'back', textContent: 'All files', onclick: () => host.close() }), this.#name, this.#place, el('div', { className: 'group' }, button('Previous file', '←', () => host.step(-1)), button('Next file', '→', () => host.step(1)))),
      el('main', {}, this.#stage, el('div', { className: 'transport' },
        this.#play, ...this.#steps, this.#slider,
        el('span', { className: 'frame' }, this.#number, this.#of),
        el('div', { className: 'options' }, el('label', {}, 'Speed', this.#speed), el('label', {}, 'Size', this.#size), el('label', {}, 'Background', this.#bg), this.#more), this.#plain, this.#free)),
      this.#inspector.root,
      el('aside', { aria: { label: 'About this file' } },
        el('div', { className: 'judge' }, el('div', { className: 'group', aria: { role: 'group', label: 'Mark' } }, ...this.#verdicts.values()), this.#note, this.#saved),
        this.#info,
        el('details', { className: 'keys' }, el('summary', { textContent: 'Keys' }), el('dl', {}, ...KEYS.flatMap(([key, what]) => [el('dt', {}, el('kbd', { textContent: key })), el('dd', { textContent: what })])))),
    )
    this.#play.onclick = () => this.#run(!this.#runs)
    this.#slider.oninput = () => this.#seek(Number(this.#slider.value))
    this.#number.onchange = () => this.#seek(Number(this.#number.value))
    this.#speed.onchange = () => {
      host.change({ speed: Number(this.#speed.value) })
      this.#run(this.#runs)
    }
    this.#size.onchange = () => {
      host.change({ size: this.#size.value as State['size'] })
      this.#panels.forEach((it) => it.size(this.#state.size, this.#entry!))
    }
    this.#bg.onchange = () => this.#background(this.#bg.value as State['bg'])
    this.#more.onclick = () => this.#add()
    this.#note.oninput = () => {
      clearTimeout(this.#saving)
      this.#saved.textContent = ''
      this.#saving = window.setTimeout(() => void this.#save(), 600)
    }
    addEventListener('keydown', (event) => this.#key(event))
    addEventListener('pagehide', () => this.#flush())
  }

  open(entry: Entry, state: State, mark: Mark | undefined, { at, of }: { at: number; of: number }) {
    this.#clear()
    const fresh = this.#root.hidden
    this.#root.hidden = false
    this.#entry = entry
    this.#state = state
    this.#details = undefined
    this.#mark = mark
    this.#name.textContent = entry.name
    this.#place.textContent = at < 0 ? '' : `${(at + 1).toLocaleString('en')} of ${of.toLocaleString('en')}`
    this.#range([entry.first, entry.last])
    choices(this.#speed, [...new Set([...SPEEDS, state.speed])].sort((a, b) => a - b).map((it) => [`${it}`, `${it}×`]), `${state.speed}`)
    choices(this.#size, Object.entries(SIZES), state.size)
    this.#background(state.bg)
    this.#note.value = mark?.note ?? ''
    this.#saved.textContent = ''
    this.#showMark()
    this.#tell()
    detailsOf(entry).then((it) => {
      if (this.#entry !== entry) return
      this.#details = it
      this.#tell()
    }, () => {})
    this.#frame = state.frame ?? entry.first
    // A link to a frame means that one.
    this.#runs = state.frame === undefined
    void this.#prepare(entry)
    if (fresh) {
      scrollTo(0, 0)
      this.#name.focus({ preventScroll: true })
    }
    this.#then = performance.now()
    this.#loop = requestAnimationFrame((now) => this.#tick(now))
    this.#timer = window.setInterval(() => this.#panels.forEach((it) => void it.measure()), 700)
  }

  close() {
    this.#clear()
    this.#root.hidden = true
    this.#entry = undefined
  }

  /** Finds out whether a state machine plays it, and opens the players. */
  async #prepare(entry: Entry) {
    const state = this.#state
    let from: Start | undefined
    if (entry.tags.includes('state-machine') && !entry.free) {
      const machines = await fetch(urlOf(entry)).then((it) => it.arrayBuffer()).then(machinesOf).catch((error: Error): Machines => ({ old: [], all: [], starts: undefined, problems: [error.message], lengths: new Map(), copy: () => Promise.reject(error) as never }))
      if (this.#entry !== entry || this.#state !== state) return
      const { all, starts } = machines
      this.#machines = machines
      // Who has asked for a frame, or for players that cannot do it, wants to see those.
      const usual = state.frame === undefined && state.players.every((it) => MACHINISTS.includes(it)) ? (starts ?? (all.length === 1 ? all[0]!.id : '')) : ''
      this.#machine = all.find(({ id }) => id === (state.machine || usual))
      if (this.#machine && (state.state || state.inputs)) from = this.#startOf(this.#machine, state)
    }
    if (entry.free) {
      const none = { old: [], starts: undefined, lengths: new Map(), copy: () => Promise.reject() as never }
      const machines = await layersOf(entry).then((it): Machines => ({ ...none, all: it?.layers ?? [], layered: it?.name ?? '', problems: [] }), (error: Error): Machines => ({ ...none, all: [], layered: '', problems: [error.message] }))
      if (this.#entry !== entry || this.#state !== state) return
      this.#machines = machines
    }
    this.#build(from)
    if (from) this.#inspector.linked(from)
  }

  /** What a link says about where the machine is. */
  #startOf(machine: Machine, { state, inputs: given }: State): Start {
    const { initial, states, inputs } = machine
    const values = valuesOf(machine)
    for (const [name, text] of unpackInputs(given)) {
      const type = inputs.find((it) => it.name === name)?.type
      if (type === 'Boolean') values.set(name, text === 'true')
      else if (type === 'String') values.set(name, text ?? '')
      else if (type === 'Numeric' && Number.isFinite(Number(text))) values.set(name, Number(text))
    }
    return { state: states.some(({ name, global }) => name === state && !global) ? state : initial, values }
  }

  #use(machine: Machine | undefined) {
    this.#machine = machine
    this.#host.change({ ...FRESH, machine: machine?.id ?? 'off' })
    this.#panels.forEach((it) => it.destroy())
    this.#panels = []
    this.#runs = true
    this.#frame = this.#entry!.first
    this.#range([this.#entry!.first, this.#entry!.last])
    this.#build()
  }

  /** The players that are there: with a state machine, only those that can play it. */
  get #names(): PlayerName[] {
    const all = playersFor(formatOf(this.#entry!))
    const some = this.#state.players.filter((it) => all.includes(it))
    const players = some.length ? some : [all[0]!]
    if (!this.#machine) return players
    const able = [...new Set(players)].filter((it) => MACHINISTS.includes(it))
    return able.length ? able : [MACHINISTS[0]!]
  }

  #restart(from?: Start) {
    const machine = this.#machine!
    const start = ++this.#start
    const copy = from && this.#machines!.copy(machine, from.state, from.values)
    this.#runs = true
    this.#play.textContent = 'Pause'
    this.#inspector.began(from)
    this.#panels.forEach((panel, i) => void panel.start(this.#entry!, () => {
      if (start !== this.#start) return
      this.#tell()
      this.#link(panel)
    }, { run: { machine, ...(copy && { copy }), told: (event) => start === this.#start && this.#told(i, event) } }))
    // A machine that a player cannot begin says nothing at all.
    setTimeout(() => {
      if (start !== this.#start) return
      this.#panels.forEach((panel, i) => panel.playing && !this.#heard.has(i) && this.#inspector.told(i, { type: 'error', text: `${PLAYERS[panel.name]} has not started this${from ? `, from ${from.state}` : ''}` }))
    }, 4000)
    this.#heard.clear()
  }

  /** The players that have said something since the last start. */
  #heard = new Set<number>()
  #told(player: number, event: MachineEvent) {
    this.#heard.add(player)
    this.#inspector.told(player, event)
    if (player || event.type !== 'entered') return
    // Each state plays as it wants to.
    this.#runs = true
    this.#play.textContent = 'Pause'
    const { animation } = this.#machine!.states.find(({ name }) => name === event.state) ?? {}
    const length = animation && this.#machines!.lengths.get(animation)
    if (length) this.#range(length)
  }

  #linked = new WeakSet<HTMLCanvasElement>()
  /** What the pointer does on one canvas happens on the others, too, in the same place. */
  #link(panel: Panel) {
    const { canvas } = panel
    if (!canvas || this.#linked.has(canvas)) return
    this.#linked.add(canvas)
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'pointerenter', 'pointerleave', 'click', 'mousedown', 'mouseup', 'mousemove', 'mouseover', 'mouseout'] as const) {
      canvas.addEventListener(type, (event) => {
        if (!event.isTrusted) return
        const own = canvas.getBoundingClientRect()
        for (const { canvas: other } of this.#panels) {
          if (!other || other === canvas) continue
          const its = other.getBoundingClientRect()
          const { pointerId = 1, pointerType = 'mouse' } = event as PointerEvent
          // Rive listens to the mouse, and all others to the pointer.
          other.dispatchEvent(new (type.startsWith('mouse') ? MouseEvent : PointerEvent)(type, {
            ...(!type.startsWith('mouse') && { pointerId, pointerType, isPrimary: true }), button: event.button, buttons: event.buttons,
            clientX: its.left + ((event.clientX - own.left) * its.width) / own.width, clientY: its.top + ((event.clientY - own.top) * its.height) / own.height,
          }))
        }
      }, { passive: true })
    }
  }

  /** The frames that can be. */
  #range([first, end]: [number, number]) {
    const last = Math.max(first, Math.ceil(end) - 1)
    for (const it of [this.#slider, this.#number]) Object.assign(it, { min: `${Math.floor(first)}`, max: `${last}` })
    this.#of.textContent = `/ ${last}`
  }

  #clear() {
    this.#machines = this.#machine = undefined
    this.#start++
    this.#inspector.show(undefined, undefined, [])
    this.#flush()
    cancelAnimationFrame(this.#loop)
    clearInterval(this.#timer)
    this.#panels.forEach((it) => it.destroy())
    this.#panels = []
  }

  #build(from?: Start) {
    const players = this.#names
    const machine = this.#machine
    const able = machine ? MACHINISTS : playersFor(formatOf(this.#entry!))
    const { free } = this.#entry!
    // Those that stay go on, but nobody can take a state machine of a .riv file to where the others are.
    if (free) this.#panels.splice(0).forEach((it) => it.destroy())
    this.#gathered = false
    const rest = [...this.#panels]
    this.#panels = players.map((name, i) => {
      const known = rest.findIndex((it) => it.name === name)
      if (known >= 0) return rest.splice(known, 1)[0]!
      const panel: Panel = new Panel(name, (to) => this.#set(this.#panels.map((it) => (it === panel ? to : it.name))), () => this.#set(this.#panels.filter((it) => it !== panel).map((it) => it.name)))
      panel.size(this.#state.size, this.#entry!)
      const next = this.#panels[i]?.root
      this.#stage.insertBefore(panel.root, next?.isConnected ? next : null)
      if (!machine) {
        void panel.start(this.#entry!, () => {
          this.#tell()
          if (free) return this.#gather(panel)
          if (panel.playing) this.#join(panel.playing)
        }, free ? { heard: (event) => this.#inspector.told(this.#panels.indexOf(panel), event) } : {})
      }
      return panel
    })
    rest.forEach((it) => it.destroy())
    this.#stage.dataset.count = `${players.length}`
    this.#panels.forEach((it) => {
      it.alone = players.length === 1
      it.choose(able)
    })
    this.#more.disabled = players.length >= Math.min(MOST, able.length)
    this.#root.classList.toggle('machined', !!this.#machines)
    this.#root.classList.toggle('driven', !!machine || free)
    this.#plain.hidden = !machine
    this.#free.hidden = !free
    for (const it of [this.#slider, this.#number, this.#speed, ...this.#steps]) it.disabled = !!machine || free
    for (const it of [this.#slider, this.#number.parentElement!, ...this.#steps]) it.hidden = free
    // The layer with the most to see.
    const layer = free ? this.#machines!.all.reduce<Machine | undefined>((most, it) => (it.ways.length > (most?.ways.length ?? -1) ? it : most), undefined) : undefined
    this.#inspector.show(this.#machines, machine ?? layer, players.map((it) => PLAYERS[it]))
    this.#tell()
    // Two that start together can be compared.
    if (free) this.#inspector.began(undefined)
    if (machine) this.#restart(from)
    else this.#run(this.#runs)
  }

  #set(players: PlayerName[]) {
    this.#host.change({ players })
    this.#build()
  }

  #add() {
    const names = this.#panels.map((it) => it.name)
    const all = this.#machine ? MACHINISTS : playersFor(formatOf(this.#entry!))
    const next = NEXT.find((it) => !names.includes(it) && all.includes(it))
    if (next && names.length < MOST) this.#set([...names, next])
  }

  #joined = new WeakSet<Playing>()
  /** A player that has just loaded goes where the others are. */
  #join(it: Playing) {
    if (this.#joined.has(it)) return
    this.#joined.add(it)
    it.seek(this.#frame)
    if (this.#runs && this.#panels.length === 1) it.play(this.#state.speed)
  }

  /** State machines of .riv files start together, once every player has loaded or failed. */
  #gathered = false
  #gather(panel: Panel) {
    const { playing } = panel
    if (playing && !this.#joined.has(playing)) {
      this.#joined.add(playing)
      playing.pause()
      this.#link(panel)
    }
    if (this.#gathered || this.#panels.some((it) => !it.problem && !(it.playing && this.#joined.has(it.playing)))) return
    this.#gathered = true
    const machine = this.#machines?.all[0]
    const given = machine ? [...this.#startOf(machine, this.#state).values] : []
    const usual = machine && valuesOf(machine)
    for (const { playing } of this.#panels) {
      for (const [name, value] of given) if (value !== usual!.get(name)) playing?.set?.(name, value)
      if (this.#runs) playing?.play(1)
    }
  }

  /** One player plays by its own clock, as it would on any page. Several are told each frame. */
  #run(runs: boolean) {
    this.#runs = runs
    this.#play.textContent = runs ? 'Pause' : 'Play'
    if (this.#machine || this.#entry!.free) return this.#panels.forEach(({ playing }) => (runs ? playing?.play(1) : playing?.pause()))
    this.#then = performance.now()
    const alone = this.#panels.length === 1
    for (const { playing } of this.#panels) {
      if (!playing) continue
      if (runs && alone) playing.play(this.#state.speed)
      else {
        playing.pause()
        playing.seek(this.#frame)
      }
    }
    this.#host.change({ frame: runs ? undefined : Math.round(this.#frame) })
    this.#show()
  }

  #seek(frame: number) {
    if (this.#machine || this.#entry!.free) return
    const { first, last } = this.#entry!
    this.#frame = Math.min(Math.max(first, Number.isFinite(frame) ? frame : first), Math.max(first, Math.ceil(last) - 1))
    this.#run(false)
  }

  /** All players from the beginning. */
  #again() {
    this.#host.change({ inputs: '' })
    this.#runs = true
    this.#build()
  }

  #toggle() {
    const { all = [], starts } = this.#machines ?? {}
    if (all.length) this.#use(this.#machine ? undefined : (all.find(({ id }) => id === starts) ?? all[0]))
  }

  #step = (by: number) => this.#seek(Math.round(this.#frame) + by)

  #tick(now: number) {
    this.#loop = requestAnimationFrame((now) => this.#tick(now))
    const entry = this.#entry!
    const all = this.#panels.flatMap(({ playing }) => playing ?? [])
    if (!this.#runs || !all.length || entry.free) return void (this.#then = now)
    if (this.#panels.length === 1 || this.#machine) this.#frame = all[0]!.frame()
    else {
      const length = entry.last - entry.first
      this.#frame = entry.first + ((this.#frame - entry.first + (Math.max(0, now - this.#then) / 1000) * entry.rate * this.#state.speed) % length)
      for (const it of all) it.seek(this.#frame)
    }
    this.#then = now
    this.#show()
  }

  #show() {
    const frame = `${Math.floor(this.#frame)}`
    if (this.#slider.value !== frame) this.#slider.value = frame
    if (document.activeElement !== this.#number && this.#number.value !== frame) this.#number.value = frame
  }

  #background(bg: State['bg']) {
    this.#host.change({ bg })
    choices(this.#bg, Object.entries(BACKGROUNDS), bg)
    document.documentElement.dataset.bg = bg
  }

  #judge(verdict: Verdict) {
    const { verdict: before, ...rest } = this.#mark ?? { at: '' }
    this.#mark = before === verdict ? rest : { ...rest, verdict }
    this.#showMark()
    void this.#save()
  }

  #showMark() {
    for (const [name, button] of this.#verdicts) button.ariaPressed = `${this.#mark?.verdict === name}`
  }

  #flush() {
    if (!this.#saving) return
    void this.#save()
  }

  async #save() {
    clearTimeout(this.#saving)
    this.#saving = 0
    const entry = this.#entry!
    const mark = { verdict: this.#mark?.verdict, note: this.#note.value }
    try {
      const saved = await saveMark(entry, { ...mark, player: this.#panels.map((it) => it.name).join(), frame: Math.round(this.#frame), bloddie: this.setup.bloddie.commit.slice(0, 7) })
      this.#host.marked(entry, saved ?? undefined)
      if (this.#entry !== entry) return
      this.#mark = saved ?? undefined
      this.#saved.textContent = saved ? 'Saved' : 'No mark'
    } catch (error) {
      if (this.#entry === entry) this.#saved.textContent = `Not saved: ${(error as Error).message}`
    }
  }

  /** What is known about the file, and what the players have said about it. */
  #tell() {
    const entry = this.#entry!
    const it = this.#details
    const rows: [string, (string | Node)?][] = [
      ['Size', `${kb(entry.bytes)}, ${kb(entry.gzip)} as gzip`],
      ['Picture', `${entry.width} × ${entry.height}`],
      ['Starts with', it?.machine !== undefined ? `the state machine “${it.machine}”` : it?.clip !== undefined ? `the animation “${it.clip}”` : undefined],
      ['In Bloddie', it?.refused && `does not play: ${it.refused}`],
      ['Length', entry.free ? undefined : `${((entry.last - entry.first) / entry.rate).toFixed(1)} s, ${+(entry.last - entry.first).toFixed(2)} frames at ${+entry.rate.toFixed(2)}`],
      [formatOf(entry) === 'rive' ? 'Objects' : 'Layers', `${entry.layers}`],
      ['Images', it?.images ? `${it.images}, ${kb(it.imageBytes)}` : undefined],
      ['Missing', it?.missing.join(', ')],
      ['Fonts', it?.fonts.join(', ')],
      ['Category', entry.category],
      ['Exporter', `${entry.exporter}${it?.version ? `, version ${it.version}` : ''}`],
      ['Platform', it?.platform],
      ['Licence', it && (it.licence || 'unknown')],
      ['From', it?.url && el('a', { href: it.url, textContent: it.url, rel: 'noreferrer', target: '_blank' })],
      ['In it', it?.member],
      ['File', el('a', { href: urlOf(entry), textContent: entry.path, target: '_blank' })],
      ['Problem', it?.error],
    ]
    const tags = entry.tags.filter((tag) => !entry.tags.some((other) => other.startsWith(`${tag}:`)))
    const said = this.#panels.flatMap(({ name, playing, problem }) => {
      const lines = [...(problem ? [problem] : []), ...(playing?.made?.report ?? []), ...(playing?.warnings ?? [])]
      return lines.length ? [el('h2', { textContent: PLAYERS[name] }), el('ul', {}, ...lines.map((line) => el('li', { textContent: line })))] : []
    })
    this.#info.replaceChildren(
      ...(said.length ? [el('div', { className: 'said' }, ...said)] : []),
      el('dl', {}, ...rows.flatMap(([name, value]) => (value ? [el('dt', { textContent: name }), el('dd', {}, value)] : []))),
      el('ul', { className: 'tags', aria: { label: 'What is in it' } }, ...tags.map((tag) => el('li', { textContent: tag.replace(':', ': ').replaceAll('-', ' ') }))),
    )
  }

  #key(event: KeyboardEvent) {
    if (this.#root.hidden || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement
    if (event.key === 'Escape') return target.closest('textarea,input:not([type=range],[type=checkbox])') ? target.blur() : this.#host.close()
    if (target.closest('textarea,select,input:not([type=range],[type=checkbox])')) return
    // These have a meaning of their own there.
    if (target.closest('input[type=range]') && /^Arrow/.test(event.key)) return
    if (target.closest('button,a,summary,[type=checkbox]') && event.key === ' ') return
    const names = Object.keys(BACKGROUNDS) as State['bg'][]
    const does: Record<string, () => void> = {
      ' ': () => this.#run(!this.#runs), ArrowLeft: () => this.#host.step(-1), ArrowRight: () => this.#host.step(1), ',': () => this.#step(-1), '.': () => this.#step(1),
      1: () => this.#judge('wrong'), 2: () => this.#judge('slow'), 3: () => this.#judge('nice'), n: () => this.#note.focus(), a: () => this.#add(), m: () => this.#toggle(), r: () => (this.#entry!.free ? this.#again() : this.#machine && this.#inspector.restart()),
      b: () => this.#background(names[(names.indexOf(this.#state.bg) + 1) % names.length]!),
    }
    const act = does[event.key]
    if (!act) return
    event.preventDefault()
    act()
  }
}
