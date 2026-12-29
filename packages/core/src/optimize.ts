/** `optimize` for Node. */
import { node } from './node.ts'
import { optimizer, type Optimize } from './optimizer.ts'

export type { Optimize, Optimized, OptimizeOptions } from './optimizer.ts'

const make = optimizer(node)
/** What is being made of a URL right now, by who keeps it and by everything else that was asked. */
type Pending = { result: ReturnType<Optimize>; listeners: Set<(share: number) => void> }
const running = new Map<unknown, Map<string, Pending>>()

/** Optimizes a Lottie or .riv file, with its first picture, and says what plays it. Fails if it is no animation, or cannot be loaded or kept. */
export const optimize: Optimize = (source, options = {}) => {
  const { put, load, progress, ...rest } = options
  if (!(typeof source === 'string' || source instanceof URL) || load) return make(source, options)
  const all = running.get(put) ?? new Map<string, Pending>()
  const key = JSON.stringify([source, rest])
  const known = all.get(key)
  if (known) {
    if (progress) known.listeners.add(progress)
    return known.result
  }
  const listeners = new Set(progress ? [progress] : [])
  const result = make(source, { ...options, progress: share => {
    for (const listener of listeners) listener(share)
  } }).finally(() => {
    all.delete(key)
    if (!all.size) running.delete(put)
  })
  running.set(put, all.set(key, { result, listeners }))
  return result
}
