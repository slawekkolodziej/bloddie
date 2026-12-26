/**
 * The worker for pages that do not know whether a file is compiled: those of a service, see docs/decisions/0010-optimize.md. The small player has the first
 * try. What it cannot read goes to the engine, which is only downloaded then, and joins it in this worker, because a canvas cannot leave the worker it is in.
 */
import { insist } from '../../player/src/download.ts'
import { Op, type FromWorker, type ToWorker } from '../../player/src/protocol.ts'
import { Stage } from '../../player/src/worker/stage.ts'
import { FORMAT } from '../parts.ts'
import { instantiate } from './load.ts'

type Take = (messages: ToWorker[]) => void

const say = self.postMessage.bind(self)
const canvases = new Map<number, OffscreenCanvas>()
/** What was said about each animation that is not known to play yet. */
const told = new Map<number, ToWorker[]>()
/** Those that the engine plays. */
const moved = new Set<number>()
let page: ToWorker | undefined
let live: Promise<Take> | undefined

/** Each of the two sets `onmessage`, and here they become functions. */
function taken(): Take {
  const take = self.onmessage!
  self.onmessage = route
  return (data) => take.call(self, { data } as MessageEvent)
}

/** The other worker of the package, by a name that bundlers leave alone, as they could not know what belongs to it. */
const engine = () =>
  (live ??= insist(() => import(new URL('./worker.js', import.meta.url).href)).then(() => {
    const take = taken()
    take([[Op.Init, undefined, []], ...(page ? [page] : [])])
    return take
  }))

function tell(messages: ToWorker[]) {
  engine().then((take) => take(messages), (error: Error) => {
    live = undefined
    for (const [op, id] of messages) if (op === Op.Add) say([[id, 'error', error.message]])
  })
}

/** Gives an animation to the engine, with all that it has missed. */
function move(id: number) {
  const messages = told.get(id)!
  told.delete(id)
  moved.add(id)
  small([[Op.Remove, id]])
  tell(messages.map((message) => (message[0] === Op.Add ? withCanvas(message) : message)))
}

/** The page sends a canvas only once, and the other player may have got it. */
const withCanvas = (message: ToWorker & { 0: Op.Add }) => message.with(3, canvases.get(message[2])) as ToWorker

self.postMessage = (events: FromWorker[], ...rest: []) => {
  const left = events.filter((event) => {
    const [id, type, detail] = event
    if (!told.has(id)) return true
    if (type === 'ready') {
      told.delete(id)
      // One that was compiled to be kept as a file. A service would have known.
      const { format = FORMAT } = detail as { format?: number }
      if (format !== FORMAT) say([[id, 'error', `This file was compiled for format version ${format}, but this player reads version ${FORMAT}. Compile the file again`]])
    }
    // As in `Engine.load` of engine.ts.
    if (type !== 'error' || !/^This player only plays files/.test(detail)) return true
    // Not from in here: the small one has not finished with it.
    queueMicrotask(() => told.has(id) && move(id))
  })
  // The first word of a worker is an empty one.
  if (left.length || !events.length) say(left, ...rest)
}

const core = new URL('./engine.wasm', import.meta.url).href
new Stage((url) => instantiate(url ?? core))
const small = taken()

function route({ data }: MessageEvent<ToWorker[]>) {
  const here: ToWorker[] = []
  const there: ToWorker[] = []
  for (let message of data) {
    const [op] = message
    const id = message[1] as number
    if (op === Op.Add) {
      if (message[3]) canvases.set(message[2], message[3])
      message = withCanvas(message)
      told.set(message[1], [])
    }
    // Refreshes are for both, and so is whether anybody looks.
    const both = op === Op.Page || op === Op.Calls || op === Op.Forget
    if (op === Op.Page) page = message
    if (op === Op.Forget) canvases.delete(message[1])
    if (both ? live : moved.has(id)) there.push(message)
    if (both || !moved.has(id)) here.push(message)
    if (op === Op.Remove) for (const all of [told, moved]) all.delete(message[1])
    else if (!both) told.get(id)?.push(message)
  }
  if (here.length) small(here)
  if (there.length) tell(there)
}
