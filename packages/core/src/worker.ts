/** The other side of apart.ts. */
import { parentPort, workerData } from 'node:worker_threads'
import type { Job, Reply } from './apart.ts'
import { convertHere } from './compiler.ts'
import type { Paint } from './convert.ts'
import { convertRiv } from './riv.ts'

const port = parentPort!
const say = (reply: Reply) => port.postMessage(reply)
let loaded: ((data: Uint8Array | undefined) => void) | undefined
const ask = (reply: Reply) => {
  say(reply)
  return new Promise<Uint8Array | undefined>((done) => (loaded = done))
}
const load = (path: string) => ask({ path })
const paint: Paint = (image, steps) => ask({ image, steps })

port.on('message', async (job: Job) => {
  if ('data' in job) return loaded!(job.data)
  try {
    const options = { ...job.options, ...(job.reports && { progress: (share: number, detail: string) => say({ share, detail }) }) }
    if (job.riv) return say({ done: convertRiv(job.source, options, job.riv, workerData.precompile) })
    say({ done: await convertHere(job.source, { ...options, ...(job.loads && { load }), ...(job.paints && { paint }) }, (workerData as { precompile: WebAssembly.Module }).precompile) })
  } catch (error) {
    // Of a trap nobody would understand what the browser's word for it is.
    say({ problem: error instanceof WebAssembly.RuntimeError ? `the compiler has failed: ${error.message}` : (error as Error).message })
  }
})
