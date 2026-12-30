/**
 * The state machines of `.lottie` files. Loaded only for an animation that uses one.
 *
 * The engine knows the rules (`bl_machine` in docs/abi.md). This brings it what happens, does what only a worker can do
 * about it, and tells the page. What the page has to do itself, like listening to the pointer, is in `interact.ts`.
 *
 * A compiled file has its rules in a module of its own, and packages/tiny/src/acts.ts hands them over as `Rules`.
 */
import { Listen, type Clicked, type FromWorker, type MachineEvents, type Told } from '../protocol.ts'
import type { PlayerOptions } from '../types.ts'
import type { Animation } from './animation.ts'
import type { Engine } from './engine.ts'
import { MACHINE, ZIP } from './modules.ts'

const enum Do {
  Open,
  Free,
  Start,
  Stop,
  Number,
  Flag,
  Text,
  Fire,
  Played,
  Time,
  Obey,
  Read,
  Finish,
  TakeOver,
  Wait,
  Pointer = 16,
}

/** What `Do.Open` answers: the pointer in all its ways, and time. */
const POINTER = 63
const TIMED = 256
/** Some layers do nothing. */
const CUT = 512

/** Bits of a tick. */
const LOOPED = 2
const COMPLETED = 4

/** How the page wants an animation played. A state has a say in that. */
type Way = Pick<PlayerOptions, 'speed' | 'direction' | 'loop' | 'bounce' | 'segment'>
const wayOf = ({ speed = 1, direction = 1, loop = false, bounce = false, segment = null }: Way): Way => ({ speed, direction, loop, bounce, segment })

/** Archives with several animations can show many, but each takes memory. */
const MAX_OTHERS = 16

/** The archives, by their copies with a name behind them. */
const archives = new WeakMap<Uint8Array, Uint8Array>()

const float = (bits: number) => new Float32Array(new Uint32Array([bits]).buffer)[0]!
const encode = (text: string) => new TextEncoder().encode(text)

/** The events of the messages that are one, by number: the name after `stateMachine`, and the parts of the detail. */
const events: [string, ...string[]][] = [
  ['Start'],
  ['Stop'],
  ['Transition', 'fromState', 'toState'],
  ['StateEntered', 'state'],
  ['StateExit', 'state'],
  ['CustomEvent', 'eventName'],
  ['Error'],
  ['BooleanInputValueChange', 'inputName', 'oldValue', 'newValue'],
  ['NumericInputValueChange', 'inputName', 'oldValue', 'newValue'],
  ['StringInputValueChange', 'inputName', 'oldValue', 'newValue'],
  ['InputFired', 'inputName'],
]

export type Machine = Awaited<ReturnType<typeof run>>

/** Who knows the rules of one machine. */
export interface Rules {
  /** Opens the machine `name`, or the one that the file starts with. Answers its cues, or a number below 0. */
  open(handle: Animation['handle'], name: string): number
  /** An operation of `bl_machine` for the animation with this handle. */
  call(handle: Animation['handle'], op: number, a: number, b: number, name: string, value?: Uint8Array): number
  /** What it has to say, as the text of a JSON array without its brackets, and a comma first. */
  said(handle: Animation['handle']): string
}

/** Those of the engine, for the archive `bytes`. */
function inEngine(engine: Engine, bytes: Uint8Array): Rules {
  let rig = 0n
  const call = (handle: number, op: number, a = 0, b = 0, name = '', value: Uint8Array = encode(''), out = 0, room = 0) => {
    const text = encode(name)
    return engine.lend(text, (n) => engine.lend(value, (v) => engine.ask((x, h) => x.bl_machine(h, handle, rig, op, a, b, n, text.length, v, value.length, out, room))))
  }
  return {
    open: (handle, name) =>
      engine.ask((_, h, nums) => {
        const answer = call(handle, Do.Open, 0, 0, name, bytes, nums, 8)
        rig = new BigUint64Array(engine.numbers(2).buffer)[0]!
        return answer
      }),
    call,
    said(handle) {
      const length = call(handle, Do.Read)
      return engine.lend(new Uint8Array(length), (ptr) => {
        call(handle, Do.Read, 0, 0, '', undefined, ptr, length)
        return new TextDecoder().decode(engine.bytes.subarray(ptr, ptr + length))
      })
    },
  }
}

/**
 * Has the machine that `animation.options` names play it, and takes `animation.inputs` from then on. `given` are the rules of a
 * compiled file. Without them the engine has them.
 */
export async function run(animation: Animation, given?: Rules) {
  const engine = animation.engine!
  const { wake } = animation
  const { stateMachine } = animation.options
  const bytes = ENGINE && !given ? await animation.bytes() : new Uint8Array()
  const file = archives.get(bytes) ?? bytes
  const failed = ENGINE && !given ? await engine.extend(MACHINE | ZIP) : []
  const rules = ENGINE && !given ? inEngine(engine, bytes) : given!
  /** The animations of the archive that were shown, by name. That of the first one is not known. */
  const others = new Map<string, Animation>([['', animation]])
  let current = animation
  let own = wayOf(animation.options)
  let port: MessagePort | undefined
  let page: FromWorker[] = []
  let timer: ReturnType<typeof setTimeout>
  let since = 0
  let awake = true
  let tweening = false
  let cues = 0
  let asked = 0

  const alive = () => current.machine === machine && !current.failed
  const machine = { input, played, awaken, close }

  const say = (name: string, detail: object) => {
    if (!(current.listens & Listen.Machine)) return
    if (!page.length) queueMicrotask(() => (postMessage(page), (page = [])))
    page.push([animation.id, `stateMachine${name}` as 'stateMachineStart', detail as MachineEvents['stateMachineStart']])
  }
  const complain = (error: string) => {
    if (!(current.listens & Listen.Machine)) console.warn(`bloddie: ${error}`)
    say('Error', { error })
  }

  const call = (op: number, a = 0, b = 0, name = '', value?: Uint8Array) => rules.call(current.handle, op, a, b, name, value)

  /** Modules that a theme may have made necessary. */
  const gather = () => {
    const needs = engine.needs(current.handle)
    if (needs & ~engine.modules & ~asked) engine.extend(needs).then(() => alive() && current.refresh())
    asked |= needs
  }

  /** Whatever happens goes through here: the machine hears it, gets what it wants, and has its say. */
  const tell = (op: number, a = 0, b = 0, name = '', value?: Uint8Array) =>
    wake(() => {
      if (cues & TIMED && awake && op > Do.Stop) {
        const now = performance.now()
        const passed = (now - since) / 1000
        since = now
        follow(call(Do.Time, passed))
      }
      follow(call(op, a, b, name, value), name)
      arm()
    })

  const follow = (answer: number, name = '') => {
    // The engine lost the animation, and says so in its own way.
    if (answer === -1) current.probe()
    if (answer < 0) return complain(`There is no input "${name}" of that type`)
    if (answer & 1) {
      current.drop()
      current.dirty = true
      answer = call(Do.Obey)
      gather()
    }
    if (!(answer & 2)) return
    for (const [kind, ...what] of JSON.parse(`[${rules.said(current.handle).slice(1)}]`)) hear(kind, what)
  }

  const hear = (kind: number, what: any[]) => {
    const [a, b, c, d] = what
    if (kind === 6) return complain('The state machine was stopped: it is an endless loop')
    // Flags and numbers come as bits.
    if (kind === 7) what = [a, !!b, !!c]
    if (kind === 8) what = [a, float(b), float(c)]
    const event = events[kind]
    if (event) return say(event[0], Object.fromEntries(event.slice(1).map((key, i) => [key, what[i]])))
    if (kind === 11) reach({ url: a, target: b, allowed: current.options.openUrls })
    if (ENGINE && !given && kind === 12) switchTo(a)
    if (kind === 13) reach({ background: a && `#${a.toString(16).padStart(8, '0')}` })
    if (kind === 14) moves(a, b, c, float(d), float(what[4]), float(what[5]))
  }

  /** What the engine did to the clock. */
  const moves = (how: number, loops: number, bounce: number, speed: number, from: number, to: number) => {
    current.playing = !!how
    current.stills = []
    if (how < 2) {
      // Setting any option sets these as well.
      Object.assign(current.options, { speed: Math.abs(speed), direction: speed < 0 ? -1 : 1, loop: !loops || loops, bounce: !!bounce, segment: from < to ? [from, to] : null })
    }
    tweening = current.blends = how > 1
  }

  /** What changes the file or the clock needs both as they were before a tween. */
  const watch = (it: Animation) => {
    const { apply, slot, command } = it
    const finish = () => tweening && alive() && tell(Do.Finish)
    it.apply = (options) => {
      finish()
      own = wayOf({ ...own, ...options })
      apply.call(it, options)
    }
    it.slot = (...args) => (finish(), slot.apply(it, args))
    it.command = (cmd, a) => {
      if (cmd > 1) finish()
      command.call(it, cmd, a)
    }
  }
  const unwatch = (it: Animation) => ['apply', 'slot', 'command'].forEach((name) => delete (it as any)[name])

  const reach = (what: Told) => {
    if (!port) {
      const { port1, port2 } = new MessageChannel()
      port = port1
      port.onmessage = ({ data }: MessageEvent<Clicked | Error>) => {
        if (data instanceof Error) complain(data.message)
        else if (alive()) tell(Do.Pointer + data[0], data[1], data[2])
      }
      postMessage([[animation.id, 'helper', ['interact', port2]]] satisfies FromWorker[], [port2])
    }
    port.postMessage(what)
  }

  /** Shows another animation of the archive in the same place. */
  const switchTo = async (name: string) => {
    let next = others.get(name)
    try {
      if (!next) {
        // Its name behind the archive says which one it is.
        const id = encode(name)
        const named = new Uint8Array(file.length + id.length)
        named.set(file)
        named.set(id, file.length)
        archives.set(named, file)
        const { constructor, id: number, surface, source, options, slots, target } = current
        const other = (next = new (constructor as typeof Animation)(number, surface, source, { ...options, segment: null }, wake))
        // Also for a new engine, if this one breaks.
        other.bytes = async () => named
        other.slots = slots
        // Its images are wanted at that size.
        other.resize(...target)
        if (!(await other.open(engine, other.bytes(), alive))) return
        const { theme } = options
        if (theme && !other.info!.themes.includes(theme)) delete other.options.theme
        // This is its machine already.
        delete other.options.stateMachine
        for (const step of other.setup(false)) wake(step)
        other.options.stateMachine = stateMachine
        for (const [key, old] of others) {
          if (others.size < MAX_OTHERS) break
          if (old === current) continue
          others.delete(key)
          old.close()
        }
        others.set(name, next)
      }
    } catch (error) {
      complain((error as Error).message)
      next = undefined
    }
    if (!alive()) return
    if (next && next !== current) {
      const last = current
      const { visible, listens, target, frame } = last
      // The page hears of a frame only if it is not the one it knows.
      Object.assign(next, { visible, listens, frame, machine, dirty: true, heir: undefined })
      Object.assign(last, { machine: undefined, playing: false, heir: next })
      last.drop()
      last.evict()
      unwatch(last)
      next.resize(...target)
      watch(next)
      wake(undefined, (current = next))
    }
    tell(Do.TakeOver)
  }

  const arm = () => {
    clearTimeout(timer)
    if (cues & TIMED && awake && alive()) {
      const wait = call(Do.Wait)
      if (wait < 1e9) timer = setTimeout(() => alive() && tell(Do.Time), wait + 1)
    }
  }

  /** Takes what the page has sent. */
  function input() {
    for (const [, , name, value, at] of current.inputs.splice(0)) {
      if (value === undefined) {
        // What it begins has begun then, so that sounds can be on time. How long the way to here takes varies.
        const time = Math.max(0, at! - performance.timeOrigin)
        tell(Do.Fire, Math.floor(time / 1024), time % 1024, name)
      }
      else if (typeof value === 'string') tell(Do.Text, 0, 0, name, encode(value))
      else tell(typeof value === 'number' ? Do.Number : Do.Flag, +value, 0, name)
    }
  }

  /** Something came to an end. Answers what of it the page should hear. */
  function played(bits: number) {
    const between = tweening
    tell(Do.Played, bits)
    return between ? bits & ~(LOOPED | COMPLETED) : bits
  }

  /** Time counts only while it can be seen. */
  function awaken(on: boolean) {
    if (on === awake) return
    if (!on) tell(Do.Time)
    awake = on
    since = performance.now()
    arm()
  }

  /** The end, for the page's own reasons or because the engine is gone. */
  function close(ended?: boolean) {
    current.machine = undefined
    clearTimeout(timer)
    unwatch(current)
    port?.postMessage(null)
    port?.close()
    if (ended) {
      wake(() => {
        follow(call(Do.Finish))
        follow(call(Do.Stop))
        current.apply(own)
      })
    }
    try {
      call(Do.Free)
      for (const it of others.values()) if (it !== current) it.close()
    } catch {
      // It is broken, which is why this one is over.
    }
  }

  // Meanwhile it can have got another one, or none.
  if (!stateMachine || animation.engine !== engine || animation.options.stateMachine !== stateMachine || animation.machine) return
  const refuse = (error: string) => {
    animation.options.stateMachine = null
    complain(error)
  }
  if (failed.length) return refuse(failed[0]!)
  const name = typeof stateMachine === 'string' ? stateMachine : ''
  cues = rules.open(current.handle, name)
  if (cues === -4) return refuse('The state machine is too large')
  if (cues < 0) return refuse(name ? `There is no state machine "${name}"` : 'This file has no state machine')
  animation.machine = machine
  watch(animation)
  if (cues & POINTER) reach({ cues })
  if (cues & CUT) postMessage([[animation.id, 'warning', 'The state machine listens to too many layers: some were left out']] satisfies FromWorker[])
  since = performance.now()
  // It may be out of view.
  const calm = wake(undefined, animation) && animation.options.reducedMotion !== 'ignore'
  tell(Do.Start, 0, +calm)
  input()
  return machine
}
