/** `convert` in threads of their own, so that no file can stop a build or a development server: not for long, and not for good. */
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { compiler, here, rivCompiler } from './compiler.ts'
import { isRiv } from './attributes.ts'
import type { Converted, ConvertOptions, Step } from './convert.ts'

/** Only an endless loop needs this end. The compiler itself refuses what is far too much, by its size, and `busy` says what takes long. */
const MOST_MS = 600_000
const MOST_THREADS = Math.max(1, Math.min(4, availableParallelism() - 1))

/** What a thread is asked. */
export type Job = { source: Uint8Array; options: Omit<ConvertOptions, 'load' | 'paint' | 'progress'>; loads: boolean; paints: boolean; reports: boolean; /** The compiler for .riv files, if it is one. */ riv?: WebAssembly.Module } | { data: Uint8Array | undefined }
/** What it says: that it needs an image, or one with other colors, or how it went. */
export type Reply = { share: number; detail: string } | { path: string } | { image: Uint8Array; steps: Step[] } | { done: Converted } | { problem: string }

const idle: Worker[] = []
let busy = 0
const waiting: (() => void)[] = []

function start() {
  const options = { workerData: { precompile: compiler() }, execArgv: [], stdin: false }
  const worker = typeof __webpack_require__ === 'function' ? new Worker(join(here, '../dist/worker.js'), options) : new Worker(new URL('../dist/worker.js', import.meta.url), options)
  // Nothing waits for one that has nothing to do.
  worker.unref()
  return worker
}

/** As `convertHere`, but it also fails after ten minutes, or if it takes more memory than there is. */
export async function convert(source: Uint8Array, { load, paint, progress, ...options }: ConvertOptions = {}, most = MOST_MS): Promise<Converted> {
  const riv = isRiv(source) && rivCompiler()
  if (busy >= MOST_THREADS) await new Promise<void>((go) => waiting.push(go))
  else busy++
  const worker = idle.pop() ?? start()
  let fine = false
  let timer: NodeJS.Timeout | undefined
  try {
    return await new Promise<Converted>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`it takes more than ${most / 1000} s to compile`)), most)
      worker.on('error', reject)
      worker.on('exit', () => reject(new Error('its thread stopped')))
      worker.on('message', async (reply: Reply) => {
        if ('share' in reply) {
          try { progress?.(reply.share, reply.detail) } catch (error) { reject(error) }
          return
        }
        if ('path' in reply || 'image' in reply) {
          const wanted = 'path' in reply ? load!(reply.path) : paint!(reply.image, reply.steps)
          return worker.postMessage({ data: await Promise.resolve(wanted).catch(() => undefined) } satisfies Job)
        }
        fine = true
        if ('done' in reply) resolve(reply.done)
        else reject(new Error(reply.problem))
      })
      worker.ref()
      worker.postMessage({ source, options, loads: !!load, paints: !!paint, reports: !!progress, ...(riv && { riv }) } satisfies Job)
    })
  } finally {
    clearTimeout(timer)
    // By name, because without one it also loses the listeners that Node needs to pass messages on.
    for (const event of ['error', 'exit', 'message']) worker.removeAllListeners(event)
    if (fine) {
      worker.unref()
      idle.push(worker)
    } else {
      // It may still be running.
      worker.on('error', () => {})
      void worker.terminate()
    }
    const next = waiting.shift()
    if (next) next()
    else busy--
  }
}
