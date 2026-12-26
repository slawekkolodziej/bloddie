/** `optimize` for Node. */
import { node } from './node.ts'
import { optimizer, type Optimize } from './optimizer.ts'

export type { Optimize, Optimized, OptimizeOptions } from './optimizer.ts'

const make = optimizer(node)
/** What is being made of a URL right now, by who keeps it and by everything else that was asked. */
const running = new Map<unknown, Map<string, ReturnType<Optimize>>>()

/** Makes a small file of a Lottie animation, with its first picture, and says what plays it. Fails if it is no animation, or cannot be loaded or kept. */
export const optimize: Optimize = (source, options = {}) => {
  const { put, load, ...rest } = options
  if (!(typeof source === 'string' || source instanceof URL) || load) return make(source, options)
  const all = running.get(put) ?? new Map<string, ReturnType<Optimize>>()
  const key = JSON.stringify([source, rest])
  const known = all.get(key)
  if (known) return known
  running.set(put, all.set(key, make(source, options).finally(() => {
    all.delete(key)
    if (!all.size) running.delete(put)
  })))
  return all.get(key)!
}
