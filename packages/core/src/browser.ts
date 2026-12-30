/** Browser entry for optimize(). Each call owns a worker, including its wasm heap. */
import type { Optimize, Optimized, OptimizeOptions } from './optimizer.ts'
export type { Optimized }

export interface Report {
  /** Source transfer in bytes. */
  before: number
  /** Why CSS could not play it. */
  reason?: string
  /** Modules of the engine, if needed. */
  modules: number
  /** Whether the file has sounds, also if nobody asked for them. */
  sounds: boolean
  /** Smallest raster player for this file on a page of its own. */
  build?: string
}
export interface BrowserOptions extends OptimizeOptions {
  signal?: AbortSignal
  report?: (details: Report) => void
}
export type Request = { id: number; path: string } | { id: number; file: Parameters<NonNullable<OptimizeOptions['put']>> }
export type Reply = Request | { share: number } | { error: string } | { result: Optimized; report: Report }
export type Job = { source: string | Uint8Array | ArrayBuffer; options: OptimizeOptions; put: boolean; load: boolean; reports: boolean }

export async function optimize(source: Parameters<Optimize>[0], options: BrowserOptions = {}): Promise<Optimized> {
  const { signal, put, load, report, progress, ...rest } = options
  signal?.throwIfAborted()
  const worker = new Worker(new URL('./optimize-worker.js', import.meta.url), { type: 'module' })
  let timer: ReturnType<typeof setTimeout> | undefined
  let abort: () => void
  try {
    return await new Promise<Optimized>((resolve, reject) => {
      abort = () => reject(signal!.reason)
      signal?.addEventListener('abort', abort, { once: true })
      timer = setTimeout(() => reject(new Error('The animation took too long to compile.')), (rest.seconds ?? 30) * 1000)
      worker.onerror = event => reject(new Error(event.message || 'The compiler worker could not start.'))
      worker.onmessage = async ({ data }: MessageEvent<Reply>) => {
        try {
          if ('share' in data) return progress?.(data.share)
          if ('error' in data) return reject(new Error(data.error))
          if ('result' in data) {
            report?.(data.report)
            return resolve(data.result)
          }
          const value = 'path' in data ? await load!(data.path) : await put!(...data.file)
          worker.postMessage({ id: data.id, value })
        } catch (error) {
          if ('id' in data) worker.postMessage({ id: data.id, error: String(error) })
          else reject(error)
        }
      }
      worker.postMessage({ source: source instanceof URL ? source.href : source, options: rest, put: !!put, load: !!load, reports: !!progress } satisfies Job)
    })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort!)
    worker.terminate()
  }
}
