/** Downloads in Node that only go to addresses on the internet, whatever a name stands for. */
import { lookup } from 'node:dns'
import type { IncomingMessage } from 'node:http'
import { get } from 'node:https'
import { BlockList, isIPv6, type LookupFunction } from 'node:net'
import { pipeline, Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip } from 'node:zlib'

/** Addresses that are not on the internet: IANA's lists of those for special use. */
const special = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) special.addSubnet(net, bits, 'ipv4')
// All that is on the internet begins with 2 or 3. Of that, some stand for an address of the older kind, or for an example.
const global = new BlockList()
global.addSubnet('2000::', 3, 'ipv6')
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) special.addSubnet(net, bits, 'ipv6')

/** Whether an address is on the internet. */
export const isPublic = (address: string) => (isIPv6(address) ? global.check(address, 'ipv6') && !special.check(address, 'ipv6') : !special.check(address, 'ipv4'))

/** Looks up a name, and fails if one of its addresses is not on the internet. The connection then goes to these, so no second answer can be another one. */
const guarded: LookupFunction = (host, options, done) =>
  lookup(host, { ...options, all: true }, (error, all) => {
    const bad = all?.find(({ address }) => !isPublic(address))
    if (error || bad || !all[0]) return done(error ?? new Error('not on the internet'), '', 0)
    if (options.all) done(null, all)
    else done(null, all[0].address, all[0].family)
  })

/** What a server says, unpacked. Node 20 has no web stream for brotli. Fails for a status that is none. */
export function responseOf(answer: IncomingMessage) {
  const status = answer.statusCode!
  const { location, 'content-encoding': coding } = answer.headers
  const unpack = coding === 'gzip' ? createGunzip() : coding === 'br' ? createBrotliDecompress() : undefined
  const body = Readable.toWeb(unpack ? pipeline(answer, unpack, () => {}) : answer) as ReadableStream<Uint8Array<ArrayBuffer>>
  return new Response([204, 205, 304].includes(status) ? null : body, { status, ...(location && { headers: { location } }) })
}

/** As `fetch`, for what reach.ts needs. That of Node cannot be told where to connect. */
export const guardedFetch = (url: string, { headers, signal }: { headers: Record<string, string>; signal: AbortSignal }) =>
  new Promise<Response>((resolve, reject) => {
    get(url, { headers: { ...headers, 'accept-encoding': 'gzip, br', 'user-agent': 'bloddie' }, signal, lookup: guarded, agent: false }, (answer) => {
      // Nobody else would catch it here, and it would end the process.
      try {
        resolve(responseOf(answer))
      } catch (error) {
        answer.destroy()
        reject(error)
      }
    }).on('error', reject)
  })
