/** Runs the encoder in threads, as many at a time as their memory allows. */
import { availableParallelism } from 'node:os'
import type { Worker, WorkerOptions } from 'node:worker_threads'
import type { Job } from './codecs.ts'

/** Megabytes that all of them may take together, by an estimate. One that needs more runs alone. */
const MOST = 700
const THREADS = Math.min(availableParallelism(), 4)
/** What one takes before it has an image, and for each million pixels: those themselves, and what the codecs need, whose memory never shrinks. */
const BASE = 25
const PER_MILLION = { decode: 12, webp: 30, 'lossy-webp': 30, avif: 46, half: 29 }
/** Threads with an image above this many megabytes end after it, which gives its memory back. */
const SMALL = 80

interface Task extends Job {
  cost: number
  done: (made: Uint8Array) => void
  fail: (error: Error) => void
}

/**
 * `start`: makes a thread, written out where it is, as bundlers look for that. `modules`: what each thread gets. They stay here, because V8 of Node 24 can crash if the last thread that has some wasm
 * ends while another one starts with the same, and because they are compiled only once.
 */
export function pool(start: (options: WorkerOptions) => Worker, modules: Record<string, WebAssembly.Module>) {
  const waiting: Task[] = []
  let running = 0
  let used = 0

  function next(worker?: Worker) {
    // Any that fits, or one that is too large for all if it can have everything.
    const at = running < THREADS ? waiting.findIndex(({ cost }) => used + cost <= MOST || !running) : -1
    if (at < 0) return void worker?.terminate()
    const [task] = waiting.splice(at, 1) as [Task]
    const thread = worker ?? start({ execArgv: [], workerData: modules })
    running++
    used += task.cost
    const end = (alive: boolean) => {
      // Only these: without any listener a worker is silent for good.
      thread.off('message', finish)
      thread.off('error', fail)
      thread.off('exit', fail)
      running--
      used -= task.cost
      if (alive && task.cost > SMALL) void thread.terminate()
      next(alive && task.cost <= SMALL ? thread : undefined)
      // What was too much together with the last one can be several.
      if (waiting.length) next()
    }
    const finish = (made: Uint8Array) => {
      task.done(made)
      end(true)
    }
    // Out of memory, or an image that the codec chokes on.
    const fail = (error: unknown) => {
      task.fail(error instanceof Error ? error : new Error(`ended with ${error}`))
      end(false)
    }
    thread.on('message', finish)
    thread.on('error', fail)
    thread.on('exit', fail)
    const { data, to, quality, half, steps, width } = task
    // A copy, as it can be a part of an archive, all of which would go along.
    thread.postMessage({ data: Uint8Array.from(data), to, quality, half, ...(steps && { steps }), ...(width && { width }) })
    if (waiting.length) next()
  }

  return (job: Job, millions: number) => new Promise<Uint8Array>((done, fail) => {
    waiting.push({ ...job, done, fail, cost: BASE + millions * (PER_MILLION.decode + (job.width ? 0 : PER_MILLION[job.half ? 'half' : job.to])) })
    next()
  })
}
