import { isolate } from './isolate.ts'
import { buildFor } from '../../tiny/parts.ts'
import { optimizer } from './optimizer.ts'
import type { Job, Reply, Report } from './browser.ts'

const urls: Record<string, URL> = {
  precompile: new URL('./precompile.wasm', import.meta.url),
  rive: new URL('./rive-compile.wasm', import.meta.url),
  png: new URL('./encode/png.wasm', import.meta.url),
  jpeg: new URL('./encode/jpeg.wasm', import.meta.url),
  unwebp: new URL('./encode/unwebp.wasm', import.meta.url),
  webp: new URL('./encode/webp.wasm', import.meta.url),
}
const modules = new Map<string, Promise<WebAssembly.Module>>()
function load(name: string) {
  if (!modules.has(name)) modules.set(name, fetch(urls[name]!).then(async response => {
    if (!response.ok) throw new Error(`Could not load ${name}: ${response.status}`)
    return response.headers.get('content-type') === 'application/wasm'
      ? WebAssembly.compileStreaming(response) : WebAssembly.compile(await response.arrayBuffer())
  }))
  return modules.get(name)!
}

const send = (reply: Reply) => postMessage(reply)
let next = 0
const pending = new Map<number, (reply: Answer) => void>()
type Answer = { id: number; value: unknown; error?: string }
function ask<T>(request: { path: string } | { file: [string, Uint8Array, string] }) {
  return new Promise<T>((resolve, reject) => {
    const id = ++next
    pending.set(id, ({ value, error }) => error ? reject(new Error(error)) : resolve(value as T))
    send({ ...request, id })
  })
}
self.onmessage = async ({ data }: MessageEvent<Job | Answer>) => {
  if ('id' in data) {
    pending.get(data.id)?.(data)
    pending.delete(data.id)
    return
  }
  try {
    let report: Report
    const optimize = optimizer({
      ...isolate({}, load, false), fetch: (url, init) => fetch(url, { ...init, credentials: 'omit' }),
      explain: (before, reason, modules, sounds) => { report = { before, reason, modules, sounds } },
      film: facts => { report.build = buildFor(facts) },
    })
    const result = await optimize(data.source, {
      ...data.options,
      progress: data.reports ? share => send({ share }) : undefined,
      put: data.put ? (...file) => ask<string>({ file }) : undefined,
      load: data.load ? path => ask<Uint8Array | undefined>({ path }) : undefined,
    })
    send({ result, report: report! })
  } catch (error) {
    send({ error: error instanceof Error ? error.message : String(error) })
  }
}
