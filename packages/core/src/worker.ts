/** The other side of apart.ts. */
import { parentPort, workerData } from 'node:worker_threads'
import type { Job, Reply } from './apart.ts'
import { convertHere } from './convert.ts'

const port = parentPort!
const say = (reply: Reply) => port.postMessage(reply)
let loaded: ((data: Uint8Array | undefined) => void) | undefined
const load = (path: string) => {
  say({ path })
  return new Promise<Uint8Array | undefined>((done) => (loaded = done))
}

port.on('message', async (job: Job) => {
  if ('data' in job) return loaded!(job.data)
  try {
    say({ done: await convertHere(job.source, { ...job.options, ...(job.loads && { load }) }, workerData as WebAssembly.Module) })
  } catch (error) {
    // Of a trap nobody would understand what the browser's word for it is.
    say({ problem: error instanceof WebAssembly.RuntimeError ? `the compiler has failed: ${error.message}` : (error as Error).message })
  }
})
