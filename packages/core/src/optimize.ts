/** `optimize` for Node: in threads, so that a file can be given up, and that others go on meanwhile. */
import { lookup } from 'node:dns'
import { readFileSync } from 'node:fs'
import { get } from 'node:https'
import { BlockList, isIPv6, type LookupFunction } from 'node:net'
import { Readable } from 'node:stream'
import { convert } from './apart.ts'
import { compiler } from './compiler.ts'
import { handler, type OptimizerOptions } from './handler.ts'
import { optimizer } from './optimizer.ts'
import { pool } from './pool.ts'

export type { OptimizerOptions, Store } from './handler.ts'
export { NotAnimation, type Format, type Optimize, type Optimized, type OptimizeOptions } from './optimizer.ts'

// Written out, as what packs functions looks for files that way.
const files = {
  webp: new URL('../dist/encode/webp.wasm', import.meta.url),
  unwebp: new URL('../dist/encode/unwebp.wasm', import.meta.url),
  png: new URL('../dist/encode/png.wasm', import.meta.url),
  jpeg: new URL('../dist/encode/jpeg.wasm', import.meta.url),
}
let run: ReturnType<typeof pool> | undefined
const encode: ReturnType<typeof pool> = (...job) =>
  (run ??= pool(new URL('../dist/encode/encoder.js', import.meta.url), { precompile: compiler(), ...Object.fromEntries(Object.entries(files).map(([name, file]) => [name, new WebAssembly.Module(readFileSync(file))])) }))(...job)

export const optimize = optimizer({ convert, encode })

/** Addresses that are not on the internet: IANA's lists of those for special use. */
const special = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) special.addSubnet(net, bits, 'ipv4')
// All that is on the internet begins with 2 or 3. Of that, some stand for an address of the older kind, or for an example.
const global = new BlockList()
global.addSubnet('2000::', 3, 'ipv6')
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) special.addSubnet(net, bits, 'ipv6')

export const isPublic = (address: string) => (isIPv6(address) ? global.check(address, 'ipv6') && !special.check(address, 'ipv6') : !special.check(address, 'ipv4'))

/** Looks up a name, and fails if one of its addresses is not on the internet. The connection then goes to these, so no second answer can be another one. */
const guarded: LookupFunction = (host, options, done) =>
  lookup(host, { ...options, all: true }, (error, all) => {
    const bad = all?.find(({ address }) => !isPublic(address))
    if (error || bad || !all[0]) return done(error ?? new Error('not on the internet'), '', 0)
    if (options.all) done(null, all)
    else done(null, all[0].address, all[0].family)
  })

/** As `fetch`, for what reach.ts needs. That of Node cannot be told where to connect. */
const guardedFetch = (url: string, { headers, signal }: { headers: Record<string, string>; signal: AbortSignal }) =>
  new Promise<Response>((resolve, reject) => {
    get(url, { headers: { ...headers, 'accept-encoding': 'gzip, br', 'user-agent': 'bloddie' }, signal, lookup: guarded, agent: false }, (answer) => {
      const status = answer.statusCode!
      const pick = (name: string) => [answer.headers[name] ?? []].flat().slice(0, 1).map((value) => [name, value] as [string, string])
      const coding = { gzip: 'gzip', br: 'brotli' }[`${answer.headers['content-encoding']}`] as 'gzip' | undefined
      const body = Readable.toWeb(answer) as ReadableStream<Uint8Array<ArrayBuffer>>
      resolve(new Response([204, 304].includes(status) ? null : coding ? body.pipeThrough(new DecompressionStream(coding)) : body, { status, headers: pick('location') }))
    }).on('error', reject)
  })

/** Gives a `(Request) => Promise<Response>` that makes animations smaller. */
export const createOptimizer = (options: OptimizerOptions) => handler(options, { optimize, fetch: guardedFetch, shares: true })
