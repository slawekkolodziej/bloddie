/** What one sees and does of a state machine next to the animation. All of it keeps its place and its size while the machine runs, however often that is. */
import { Chart } from './chart.ts'
import { choices, el } from './dom.ts'
import { causes, goneTo, planOf, quoted, reactions, shown, valuesOf, wayIn, type Machine, type Machines, type Place, type Value, type Values, type Way } from './machine.ts'
import type { MachineEvent } from './players.ts'

/** With more states than this, a picture would say nothing. */
const MOST_DRAWN = 40
const MOST_LOGGED = 200
/** Events that get a button before one has to search. */
const MOST_BUTTONS = 60
/** How long two players may be in different states before it is a difference. */
const PATIENCE = 800
const HINT = 'Choose a state to jump to it, or an arrow or a transition to make it happen.'
const LAYER_HINT = 'Choose an arrow or a transition to make it happen.'

export interface Start {
  state: string
  values: Values
}

export interface Session {
  /** Turns the machine on or off, or takes another. */
  use(machine: Machine | undefined): void
  /** Starts it again: as the file has it, or from another state. */
  start(from?: Start): void
  set(name: string, value: Value): void
  fire(name: string): void
  /** Where it is, for a link. */
  at(state: string, inputs: Values): void
}

/** What is known of the machine in one player. */
class Seen {
  name: string
  /** Layers go their own ways. A machine of a .lottie file is as one. */
  places = new Map<Machine, Place>()
  values = new Map<string, Value>()
  runs = false
  #shown: () => Machine

  constructor(name: string, shown: () => Machine) {
    this.name = name
    this.#shown = shown
  }

  get state() {
    return this.places.get(this.#shown())?.state
  }

  get next() {
    return this.places.get(this.#shown())?.next
  }

  /** All its states, as players call them. */
  get everywhere() {
    return [...this.places].map(([{ states }, { state }]) => states.find(({ name }) => name === state)?.says ?? state)
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

export class Inspector {
  readonly root = el('section', { className: 'machine', hidden: true, aria: { label: 'State machine' } })
  #session: Session
  #machines: Machines | undefined
  #machine: Machine | undefined
  #global: string | undefined
  #players: Seen[] = []
  #began = 0
  /** Counts the starts, so that what waited for something in one does not go on in the next. */
  #turn = 0
  #width = 0
  #resized = new ResizeObserver(([it]) => {
    const now = Math.floor(it!.contentRect.width)
    if (now === this.#width || !now) return
    this.#width = now
    requestAnimationFrame(() => this.#draw())
  })
  /** All that run at the same time. */
  #layers: Machine[] = []
  #label = el('span', { textContent: 'State machine' })
  #switch = el('input', { type: 'checkbox', aria: { role: 'switch' } })
  #which = el('select', { aria: { label: 'Which state machine' } })
  #name = el('span', { className: 'id' })
  #again = el('button', { type: 'button', textContent: 'Restart', title: 'Restart (R)' })
  #note = el('p', { className: 'note' })
  #body = el('div', { className: 'body' })
  #states = el('dl', { className: 'now', aria: { role: 'status' } })
  #message = el('p', { className: 'message', aria: { role: 'status' } })
  #said = HINT
  #picture = el('div', { className: 'picture' })
  #find = el('input', { type: 'search', placeholder: 'Find a state or an input', aria: { label: 'Find a state or an input' }, autocomplete: 'off' })
  #list = el('div', { className: 'ways' })
  #inputs = el('div', { className: 'inputs' })
  #log = el('ol', { className: 'log', tabIndex: 0, aria: { label: 'What has happened, the latest first' } })
  #reacts = el('ul', { className: 'reacts' })
  #chart: Chart | undefined
  #groups = new Map<string, { root: HTMLElement; name: string; rows: { root: HTMLElement; text: string }[] }>()
  #controls = new Map<string, (value: Value) => void>()
  #waiting: HTMLElement[] = []
  #timers = { log: 0, difference: 0, link: 0 }
  #differs = false
  /** Transitions since somebody asked for one. */
  #went: string[] = []

  constructor(session: Session) {
    this.#session = session
    const heading = (text: string) => el('h2', { textContent: text })
    this.#body.append(this.#states, this.#message, this.#picture, this.#find, heading('Inputs'), this.#inputs, heading('Transitions'), this.#list, heading('What has happened'), this.#log, heading('What it reacts to'), this.#reacts)
    this.root.append(el('div', { className: 'top' }, el('label', {}, this.#switch, this.#label), this.#name, this.#which, this.#again), this.#note, this.#body)
    this.#switch.onchange = () => session.use(this.#switch.checked ? (this.#machines!.all.find(({ id }) => id === this.#which.value) ?? this.#machines!.all[0]) : undefined)
    this.#which.onchange = () => {
      const machine = this.#machines!.all[this.#which.selectedIndex]
      if (this.#machines!.layered === undefined) session.use(machine)
      else if (machine) this.#look(machine)
    }
    this.#again.onclick = () => this.restart()
    this.#find.oninput = () => this.#filter()
  }

  /** The machines of a file, and the one that runs. */
  show(machines: Machines | undefined, machine: Machine | undefined, players: string[]) {
    this.root.hidden = !machines
    this.#machines = machines
    this.#turn++
    clearTimeout(this.#timers.difference)
    clearTimeout(this.#timers.link)
    if (!machines) return
    const { all, old, problems, layered } = machines
    const isLayered = layered !== undefined
    this.#switch.hidden = isLayered
    this.#which.ariaLabel = isLayered ? 'Layer' : 'Which state machine'
    this.#switch.checked = !!machine
    this.#switch.disabled = !all.length
    this.#which.hidden = all.length < 2
    this.#name.hidden = !isLayered && all.length !== 1
    this.#name.textContent = layered ?? all[0]?.id ?? ''
    choices(this.#which, all.map(({ id }, i) => (isLayered ? [`${i}`, id] : [id, id])), isLayered ? `${all.indexOf(machine!)}` : (machine?.id ?? machines.starts ?? all[0]?.id ?? ''))
    this.#again.hidden = this.#body.hidden = !machine
    this.#note.hidden = !!machine
    this.#note.textContent = [
      ...problems,
      all.length ? 'It decides what plays, and the pointer, inputs and time change that. Turn it on to see and use it.'
        : old.length ? `The state machine ${old.map(quoted).join(', ')} is of dotLottie version 1. Bloddie does not support those, and dotlottie-web has dropped them, too. So the file plays as any other.` : '',
    ].join(' ')
    const same = !!machine && (isLayered ? all === this.#layers : machine === this.#machine) && players.length === this.#players.length
    // Whoever has chosen another layer stays there.
    if (same && isLayered) machine = this.#machine!
    this.#machine = machine
    this.#resized.disconnect()
    if (!machine) return
    this.#resized.observe(this.#picture)
    this.#layers = isLayered ? all : [machine]
    this.#players = players.map((name) => new Seen(name, () => this.#machine!))
    this.#forget()
    if (same) return
    this.#which.selectedIndex = all.indexOf(machine)
    this.#said = isLayered ? LAYER_HINT : HINT
    this.#say()
    this.#log.replaceChildren()
    this.#waiting = []
    this.#find.value = ''
    this.#states.replaceChildren(...this.#players.flatMap(({ name }) => [el('dt', { textContent: players.length > 1 ? name : 'In' }), el('dd', { textContent: '…' })]))
    const reacts = reactions(machine)
    this.#reacts.replaceChildren(...(reacts.length ? reacts : ['Nothing in the picture: only to its inputs and to time.']).map((text) => el('li', { textContent: text })))
    this.#look(machine)
    this.#fillInputs()
  }

  /** Shows this machine or layer. */
  #look(machine: Machine) {
    this.#machine = machine
    this.#global = machine.states.find((it) => it.global)?.name
    const drawn = machine.states.length <= MOST_DRAWN
    this.#picture.hidden = !drawn
    this.#find.hidden = drawn && machine.inputs.length <= MOST_BUTTONS
    this.#list.classList.toggle('alone', !drawn)
    this.#fillWays()
    this.#draw()
    this.#players.forEach((_, i) => this.#place(i))
  }

  #forget(from?: Start) {
    for (const it of this.#players) {
      it.runs = false
      it.values = new Map(from?.values ?? valuesOf(this.#machine!))
      it.places = new Map(this.#layers.map((layer) => [layer, { state: undefined, next: undefined }]))
    }
  }

  /** It starts from here, in all players. */
  began(from: Start | undefined) {
    if (!this.#machine) return
    this.#turn++
    this.#began = performance.now()
    this.#differs = false
    this.#forget(from)
    for (const [name, value] of this.#players[0]!.values) this.#controls.get(name)?.(value)
  }

  told(player: number, event: MachineEvent) {
    const it = this.#players[player]
    if (!it || !this.#machine) return
    const first = !player
    const many = this.#layers.length > 1
    const whole = (at: Machine | undefined) => (many && at ? ` (${at.id})` : '')
    switch (event.type) {
      case 'started':
        it.runs = true
        this.#write(player, 'started')
        break
      case 'stopped':
        it.runs = false
        this.#write(player, 'stopped', 'off')
        break
      case 'went': {
        const [layer = undefined, to = event.to] = this.#machine.layer ? (goneTo(this.#layers, it.places, event.to, event.from || undefined) ?? []) : [this.#machine]
        const place = layer && it.places.get(layer)!
        const from = place?.next ?? place?.state ?? layer?.initial
        if (place) place.next = to
        // Not every player tells of the way into the first state.
        if (!event.from) return
        this.#write(player, `${event.from} → ${event.to}${whole(layer)}`, 'went')
        if (first && layer && layer === this.#machine) {
          this.#went.push(to)
          this.#chart?.flash(layer.layer ? from! : event.from, to, this.#global)
        }
        break
      }
      case 'left':
        if (!event.state) return
        this.#write(player, `left ${event.state}`)
        break
      case 'entered': {
        // Every layer is there at first.
        if (this.#machine.layer && event.state === this.#machine.initial) return
        const [layer = undefined, state = event.state] = this.#machine.layer ? (goneTo(this.#layers, it.places, event.state) ?? []) : [this.#machine]
        const place = layer && it.places.get(layer)!
        // Rive says nothing else.
        if (first && layer?.layer && layer === this.#machine && place!.next === undefined) this.#went.push(state)
        if (place) [place.state, place.next] = [state, undefined]
        this.#write(player, `entered ${event.state}${whole(layer)}`)
        break
      }
      case 'input':
        it.values.set(event.name, event.now)
        this.#write(player, `${event.name}: ${shown(event.old)} → ${shown(event.now)}`, 'input')
        if (first) this.#controls.get(event.name)?.(event.now)
        break
      case 'fired':
        this.#write(player, `${quoted(event.name)} was fired`, 'input')
        break
      case 'custom':
        this.#write(player, `tells the page ${quoted(event.name)}`, 'went')
        break
      case 'url':
        this.#write(player, `wants to open ${event.url}: nothing is opened here`, 'went')
        break
      case 'error':
        this.#write(player, event.text, 'error')
    }
    this.#place(player)
    this.#compare()
    if (first && it.state !== undefined && !this.#timers.link) {
      this.#timers.link = window.setTimeout(() => {
        this.#timers.link = 0
        if (it.state !== undefined) this.#session.at(it.state, it.values)
      }, 500)
    }
  }

  restart() {
    this.#session.start()
    this.#tell('Started again, with the inputs as the file has them.')
  }

  /** Says that it was started from a state in a link. */
  linked({ state }: Start) {
    this.#tell(`Started in ${quoted(state)}, as the link says. That is a jump: nothing led there.`)
  }

  jump(state: string) {
    this.#session.start({ state, values: this.#players[0]!.values })
    this.#tell(`Jumped to ${quoted(state)}. That is no transition: the machine was started there, with the inputs as they were and its time at 0.`)
  }

  /** Does what it takes for a transition. */
  async #take(way: Way) {
    const seen = this.#players[0]!
    const { from, to, global } = way
    let jumped = ''
    if (!global && seen.state !== from && this.#machine!.layer) return this.#tell(`This one starts in ${quoted(from)}, and it is in ${quoted(seen.state ?? '…')} now. Nothing can jump to a state in a .riv file, so take a transition that leads there first.`)
    if (!global && seen.state !== from) {
      this.jump(from)
      const turn = this.#turn
      for (let i = 0; i < 60 && turn === this.#turn && !seen.state; i++) await wait(50)
      if (turn !== this.#turn) return
      if (seen.state !== from) return this.#tell(`It has not stayed in ${quoted(from)}, where this one starts, but went on to ${quoted(seen.state ?? '…')}.`)
      jumped = `Jumped to ${quoted(from)} first. `
    }
    const plan = planOf(way, this.#machine!, seen.values)
    if (typeof plan === 'string') return this.#tell(jumped + plan)
    const { sets, fires, waits } = plan
    this.#went = []
    const turn = this.#turn
    for (const [name, value] of sets) this.#session.set(name, value)
    for (const it of fires) this.#session.fire(it)
    const did = [...sets.map(([name, value]) => `${name} = ${shown(value)}`), ...fires.map((it) => `fired ${quoted(it)}`)].join(', ')
    const why = causes(this.#machine!, way)
    this.#tell(`${jumped}${did ? `${did[0]!.toUpperCase()}${did.slice(1)}.` : 'All its guards hold already.'}`)
    await wait(500)
    if (turn !== this.#turn) return
    const start = `${jumped}${did ? `${did[0]!.toUpperCase()}${did.slice(1)}: ` : ''}`
    if (this.#went.includes(to)) return this.#tell(`${start}${quoted(from)} → ${quoted(to)}.${fires.length && why ? ` Of its own it comes ${why}.` : ''}`)
    if (this.#went.length) return this.#tell(`${start}it went to ${quoted(this.#went[0]!)} instead, by a transition that comes before this one.`)
    if (waits) return this.#tell(`${start}now it waits until ${waits}.`)
    this.#tell(`${start}${seen.state === to ? `it is in ${quoted(to)} already.` : seen.next ? `it is still blending into ${quoted(seen.next)}, and takes nothing else until then.` : this.#machine!.layer ? 'it has not moved. It takes nothing while it still blends from the last transition, so try again.' : 'it has not moved. Something else decides here.'}`)
  }

  #tell(text: string) {
    this.#said = text
    this.#say()
  }

  /** What was said last, unless the pointer is on an arrow. */
  #say(text = this.#said) {
    this.#message.textContent = text
  }

  #about(way: Way): string {
    const why = causes(this.#machine!, way)
    return `${way.global ? 'Any state' : quoted(way.from)} → ${quoted(way.to)}: ${wayIn(way)}${why ? `, ${why}` : ''}`
  }

  #draw() {
    const machine = this.#machine
    const width = Math.floor(this.#picture.clientWidth)
    if (!machine || this.#picture.hidden || !width) return
    this.#chart = new Chart(machine, width, {
      ...(!machine.layer && { state: (name) => this.jump(name) }),
      ways: (ways) => void this.#take(ways.find((it) => typeof planOf(it, machine, this.#players[0]!.values) !== 'string') ?? ways[0]!),
      about: (ways) => this.#say(ways?.map((it) => this.#about(it)).join('; or ')),
    })
    this.#picture.replaceChildren(this.#chart.root)
    this.#light()
  }

  #fillWays() {
    const { states, ways, layer } = this.#machine!
    const drawn = states.length <= MOST_DRAWN
    this.#groups.clear()
    const sorted = [...states.filter((it) => it.global), ...states.filter((it) => !it.global)]
    for (const { name, global } of sorted) {
      const own = ways.filter(({ from }) => from === name)
      if (drawn && !own.length) continue
      const head = global ? el('h3', { textContent: 'From any state' })
        : layer ? el('h3', { textContent: `From ${name}` })
        : el('h3', {}, 'From ', el('button', { type: 'button', textContent: name, title: `Jump to ${name}`, aria: { label: `Jump to ${name}` }, onclick: () => this.jump(name) }))
      const rows = own.map((way) => ({
        root: el('button', { type: 'button', className: 'way', title: this.#about(way), onclick: () => void this.#take(way) },
          el('b', { textContent: `→ ${way.to}` }), el('span', { textContent: [wayIn(way), causes(this.#machine!, way)].filter(Boolean).join(', ') })),
        text: [way.to, ...way.guards.map(({ input }) => input)].join('\n').toLowerCase(),
      }))
      const root = el('div', { className: 'source', style: `--rows:${own.length}` }, head, ...rows.map(({ root }) => root))
      this.#groups.set(name, { root, name: name.toLowerCase(), rows })
    }
    this.#list.replaceChildren(...[...this.#groups.values()].map(({ root }) => root))
    this.#list.scrollTop = 0
  }

  #filter() {
    const wanted = this.#find.value.trim().toLowerCase()
    for (const { root, name, rows } of this.#groups.values()) {
      const all = name.includes(wanted)
      let some = 0
      for (const it of rows) {
        it.root.hidden = !all && !it.text.includes(wanted)
        if (!it.root.hidden) some++
      }
      root.style.setProperty('--rows', `${some}`)
      root.hidden = !all && !some
    }
    this.#fillInputs()
    this.#light()
  }

  #fillInputs() {
    const { inputs, ways } = this.#machine!
    const wanted = this.#find.value.trim().toLowerCase()
    const own = inputs.filter(({ name }) => name.toLowerCase().includes(wanted))
    const values = this.#players[0]!.values
    this.#controls.clear()
    const rows = own.filter(({ type }) => type !== 'Event').map(({ name, type }, i) => {
      const set = (value: Value) => this.#session.set(name, value)
      const label = el('span', { textContent: name, title: name })
      if (type === 'Boolean') {
        const input = el('input', { type: 'checkbox', aria: { role: 'switch' } })
        const text = el('output')
        const show = (value: Value) => {
          input.checked = !!value
          text.textContent = `${!!value}`
        }
        input.onchange = () => set(input.checked)
        this.#controls.set(name, show)
        return el('label', {}, label, el('span', { className: 'flag' }, input, text))
      }
      const input = el('input', type === 'Numeric' ? { type: 'number', step: 'any', inputMode: 'decimal' } : { type: 'text', autocomplete: 'off', spellcheck: false })
      this.#controls.set(name, (value) => {
        if (document.activeElement !== input) input.value = typeof value === 'number' ? `${+value.toFixed(4)}` : `${value}`
      })
      input.onchange = () => (type === 'String' ? set(input.value) : Number.isFinite(input.valueAsNumber) && set(input.valueAsNumber))
      input.onblur = () => this.#controls.get(name)?.(this.#players[0]!.values.get(name) ?? '')
      input.onkeydown = (event) => event.key === 'Enter' && input.onchange?.(event)
      if (type === 'Numeric') return el('label', {}, label, input)
      // What the machine compares it to is worth offering.
      const known = new Set(ways.flatMap(({ guards }) => guards.flatMap((it) => (it.input === name && typeof it.to === 'string' && it.to[0] !== '$' ? [it.to] : []))))
      input.setAttribute('list', `known-${i}`)
      return el('label', {}, label, input, el('datalist', { id: `known-${i}` }, ...[...known].map((value) => el('option', { value }))))
    })
    const events = own.filter(({ type }) => type === 'Event')
    const buttons = events.slice(0, MOST_BUTTONS).map(({ name }) => el('button', { type: 'button', textContent: name, title: `Fire ${name}`, onclick: () => this.#session.fire(name) }))
    this.#inputs.replaceChildren(
      ...rows,
      ...(buttons.length ? [el('div', { className: 'events', aria: { role: 'group', label: 'Events to fire' } }, el('span', { textContent: 'Fire' }), ...buttons)] : []),
      ...(events.length > buttons.length ? [el('p', { textContent: `${(events.length - buttons.length).toLocaleString('en')} more: search above.` })] : []),
      ...(own.length ? [] : [el('p', { textContent: inputs.length ? 'None is called that.' : 'It has none.' })]),
    )
    for (const [name, value] of values) this.#controls.get(name)?.(value)
  }

  /** Puts the state of a player where it is shown. */
  #place(player: number) {
    const { state, next, runs } = this.#players[player]!
    const text = `${state ?? '…'}${next !== undefined && next !== state ? ` → ${next}` : ''}${runs || state === undefined ? '' : ' (stopped)'}`
    const line = this.#states.querySelectorAll('dd')[player]!
    if (line.textContent === text) return
    line.textContent = line.title = text
    if (!player) this.#light()
  }

  /** Marks the present state everywhere, and brings it into view unless somebody is busy there. */
  #light() {
    const { state, next } = this.#players[0]!
    const name = next ?? state
    this.#chart?.show(name, this.#global)
    this.#list.querySelector('[data-now]')?.removeAttribute('data-now')
    const group = name === undefined ? undefined : this.#groups.get(name)?.root
    if (group) group.dataset.now = ''
    const busy = (it: HTMLElement) => it.matches(':hover, :focus-within')
    const place = name === undefined ? undefined : this.#chart?.place(name)
    if (place && !this.#picture.hidden && !busy(this.#picture)) {
      const { scrollTop, clientHeight } = this.#picture
      if (place[0] < scrollTop) this.#picture.scrollTop = place[0] - 10
      else if (place[1] > scrollTop + clientHeight) this.#picture.scrollTop = place[1] + 10 - clientHeight
    }
    if (group && !busy(this.#list)) this.#list.scrollTop = group.offsetTop
  }

  #compare() {
    clearTimeout(this.#timers.difference)
    const [a, b] = this.#players
    if (!a || !b) return
    this.#timers.difference = window.setTimeout(() => {
      if (a.state === undefined || b.state === undefined) return
      const [here, there] = [a, b].map((it) => it.everywhere.join(' and '))
      const inputs = [...a.values].filter(([name, value]) => b.values.get(name) !== value).map(([name, value]) => `${name} is ${shown(value)} and ${shown(b.values.get(name))}`)
      const differs = here !== there || !!inputs.length
      this.#states.classList.toggle('differs', differs)
      if (differs && !this.#differs) this.#write(undefined, `Different: ${[...(here === there ? [] : [`${a.name} is in ${here}, ${b.name} in ${there}`]), ...inputs].join('; ')}`, 'error')
      this.#differs = differs
    }, PATIENCE)
  }

  /** Lines come together once a frame, since a machine can say hundreds at once. */
  #write(player: number | undefined, text: string, kind = '') {
    const who = player === undefined || this.#players.length < 2 ? '' : this.#players[player]!.name
    this.#waiting.push(el('li', { className: kind }, el('time', { textContent: ((performance.now() - this.#began) / 1000).toFixed(2) }), ...(who ? [el('i', { textContent: who })] : []), el('span', { textContent: text })))
    if (this.#waiting.length > MOST_LOGGED) this.#waiting.shift()
    this.#timers.log ||= requestAnimationFrame(() => {
      this.#timers.log = 0
      this.#log.prepend(...this.#waiting.reverse())
      this.#waiting = []
      while (this.#log.childElementCount > MOST_LOGGED) this.#log.lastChild!.remove()
    })
  }
}
