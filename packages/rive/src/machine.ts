/**
 * The state machines of .riv files, for the page: the names and events of those of .lottie files, see packages/player/src/worker/machine.ts.
 * blood/states knows the rules, and all that moves is inside of it.
 */
import { Listen, type Clicked, type FromWorker, type MachineEvents, type Told } from '../../player/src/protocol.ts'
import type { Animation } from '../../player/src/worker/animation.ts'
import { Do, type Acting, type Engine } from './acting.ts'

export type Machine = Awaited<ReturnType<typeof run>>

/** What the pointer does, in the order of `interact.ts`, as blood/states has it. A click is a down and an up there. */
const kinds = [4, 8, 16, 16, 2]

/** The word that stands for a text or a choice, as `mark_of` in blood/rive writes it. */
const word = (text: string) => new TextEncoder().encode(text).reduce((hash, byte) => Math.imul(hash ^ byte, 0x01000193) >>> 0, 0x811c9dc5) >>> 8

const float = (bits: number) => new Float32Array(new Uint32Array([bits]).buffer)[0]!

export function run(animation: Animation) {
  const engine = animation.engine as unknown as Engine
  const film = animation.handle as unknown as Acting
  const { stateMachine } = animation.options
  const { names } = film
  let port: MessagePort | undefined
  let page: FromWorker[] = []

  const say = (name: string, detail: object) => {
    if (!(animation.listens & Listen.Machine)) return
    if (!page.length) queueMicrotask(() => (postMessage(page), (page = [])))
    page.push([animation.id, `stateMachine${name}` as 'stateMachineStart', detail as MachineEvents['stateMachineStart']])
  }
  const complain = (error: string) => {
    if (!(animation.listens & Listen.Machine)) console.warn(`bloddie: ${error}`)
    say('Error', { error })
  }
  if (!names || (typeof stateMachine === 'string' && stateMachine !== names.name)) {
    animation.options.stateMachine = null
    return void complain(names ? `There is no state machine "${stateMachine}"` : 'This file has no state machine')
  }
  const { inputs, states, events } = names

  /** Something happens to it, and it shows what comes of that with the next frame. */
  const tell = (op: number, a = 0, b = 0) =>
    animation.wake(() => {
      engine.act(film, op, a, b)
      animation.playing = true
    })

  const reach = (what: Told) => {
    if (!port) {
      const { port1, port2 } = new MessageChannel()
      port = port1
      port.onmessage = ({ data }: MessageEvent<Clicked | Error>) => {
        if (data instanceof Error) complain(data.message)
        else if (animation.machine === machine && !animation.failed && kinds[data[0]]) tell(Do.Pointer + kinds[data[0]]!, data[1], data[2])
      }
      postMessage([[animation.id, 'helper', ['interact', port2]]] satisfies FromWorker[], [port2])
    }
    port.postMessage(what)
  }

  // What is in another artboard than the first has no names: nobody hears of it.
  film.hear = (said) => {
    for (let i = 0; i < said.length; i += 4) {
      const [kind, a, b, c] = said.subarray(i, i + 4) as unknown as [number, number, number, number]
      if (kind === 2 && states[c] != null) say('Transition', { fromState: states[b] ?? '', toState: states[c] })
      if (kind === 3 && states[b] != null) say('StateEntered', { state: states[b] })
      if (kind === 4 && states[b] != null) say('StateExit', { state: states[b] })
      if (COMPILED_SOUND && kind === 5 && animation.options.sound && (film.triggers ??= []).length < 256) film.triggers.push(a)
      if (kind === 5 && events[a]) {
        const { url, target, ...event } = events[a]
        say('CustomEvent', event)
        if (url) reach({ url, target: target!, allowed: animation.options.openUrls })
      }
      if (kind === 6) complain('The state machine went in circles and was stopped')
      if (kind === 7 && inputs[a]) say('NumericInputValueChange', { inputName: inputs[a], oldValue: float(b), newValue: float(c) })
      if (kind === 8 && inputs[a]) say('BooleanInputValueChange', { inputName: inputs[a], oldValue: !!b, newValue: !!c })
      if (kind === 10 && inputs[a]) say('InputFired', { inputName: inputs[a] })
    }
  }

  const machine = {
    /** Takes what the page has sent. */
    input() {
      for (const [, , name, value] of animation.inputs.splice(0)) {
        const i = inputs.indexOf(name)
        const kind = i < 0 ? -1 : engine.act(film, Do.Kind, i)
        if (typeof value === 'string' && kind === 4) {
          const [, rgb, alpha = 'ff'] = /^#([\da-f]{6})([\da-f]{2})?$/i.exec(value) ?? []
          if (rgb) tell(Do.Paint, i * 256 + parseInt(alpha, 16), parseInt(rgb, 16))
          else complain(`"${name}" is a color, such as "#ff8800" or "#ff880080", and not "${value}"`)
        } else if (kind !== (value === undefined ? 2 : typeof value === 'number' ? 1 : typeof value === 'string' ? 5 : 0)) complain(`There is no input "${name}" of that type`)
        else tell(Do.Set, i, typeof value === 'string' ? word(value) : +(value ?? 1))
      }
    },
    /** Nothing in it comes to an end that the page should hear of, and time stands still while nobody sees it. */
    played: () => 0,
    awaken() {},
    close(ended?: boolean) {
      animation.machine = undefined
      film.hear = undefined
      port?.postMessage(null)
      port?.close()
      if (!ended) return
      engine.act(film, Do.Stop)
      say('Stop', {})
    },
  }
  animation.machine = machine as unknown as Animation['machine']
  const calm = animation.wake(undefined, animation) && animation.options.reducedMotion !== 'ignore'
  if (COMPILED_SOUND) film.calm = !!calm
  const cues = engine.act(film, Do.Start, +calm)
  if (cues) reach({ cues })
  say('Start', {})
  animation.playing = true
  animation.wake()
  machine.input()
  return machine
}
