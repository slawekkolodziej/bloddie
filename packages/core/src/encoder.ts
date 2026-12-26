/** A thread that writes images, one after the other. Core's build bundles it into dist/encode/, next to the wasm of the codecs. */
import { parentPort, workerData } from 'node:worker_threads'
import avif from '@jsquash/avif/codec/enc/avif_enc.js'
import { codecs, type Job } from './codecs.ts'

const run = codecs(workerData as Record<string, WebAssembly.Module>, avif)
// What fails ends the thread, as a codec may be in any state after that.
parentPort!.on('message', async (job: Job) => parentPort!.postMessage(await run(job)))
