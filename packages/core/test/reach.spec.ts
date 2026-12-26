/** Which URLs `optimize()` loads, and what it takes from there. The network is made up here. */
import { expect, test } from '@playwright/test'
import { createServer, get as request, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { isPublic, responseOf } from '../src/internet.ts'
import { node } from '../src/node.ts'
import { optimize } from '../src/optimize.ts'
import { optimizer, type OptimizeOptions } from '../src/optimizer.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const animation = JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, layers: [{ ty: 4, ip: 0, op: 60, st: 0, ks: {}, shapes: [{ ty: 'rc', p: { a: 0, k: [50, 50] }, s: { a: 0, k: [40, 40] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }] }] })
type Answer = string | Uint8Array | (() => Response | Promise<Response>)

/** `optimize()` with `web` for an internet. */
function internet(web: Record<string, Answer>) {
  const asked: { url: string; headers: Record<string, string> }[] = []
  const make = optimizer({
    ...node,
    async fetch(url, { headers }) {
      asked.push({ url, headers })
      const what = web[url]
      if (what === undefined) return new Response('<html>not here', { status: 404, headers: { 'content-type': 'text/html' } })
      return typeof what === 'function' ? what() : new Response(what as BodyInit, { headers: { 'content-type': 'text/html', 'set-cookie': 'a=b' } })
    },
  })
  const get = (url: string, options: OptimizeOptions = {}) => make(url, { allow: ['a.com', '*.b.com'], ...options })
  /** The error, in words. */
  const fail = (url: string, options?: OptimizeOptions) => get(url, options).then(() => 'it worked', (error: Error) => error.message)
  return { get, fail, asked }
}
const to = (location: string, status = 302) => () => new Response(null, { status, headers: { location } })

test('a URL needs a list of hosts, with names of hosts in it', async () => {
  await expect(optimize('https://a.com/x.json')).rejects.toThrow(/needs "allow" for a URL.*cms\.example\.com/)
  const { fail, asked } = internet({ 'https://a.com/x.json': animation })
  for (const bad of ['*', '*.com:80', 'https://a.com', 'a.com/x', '127.0.0.1', '[::1]', 'localhost', 'db.internal', '**.a.com', '']) expect(await fail('https://a.com/x.json', { allow: [bad] }), bad).toMatch(/is not a host name/)
  // An empty list is a list.
  expect(await fail('https://a.com/x.json', { allow: [] })).toBe('a.com is not in "allow"')
  expect(asked).toEqual([])
})

test('only hosts from the list, by https and by name', async () => {
  const { get, fail, asked } = internet({ 'https://x.b.com/x.json': animation, 'https://x.y.b.com/x.json': animation })
  expect((await get('https://x.b.com/x.json')).player).toBe('compiled')
  expect((await get('https://x.y.b.com/x.json')).player).toBe('compiled')
  asked.length = 0
  const refused = [
    'https://b.com/x', 'https://c.com/x', 'https://a.com.evil.com/x', 'https://evila.com/x', 'https://evil.com/a.com', 'https://www.a.com/x', 'https://xb.com/x', 'https://evil.com#a.com', 'https://evil.com\\@a.com/x',
    'http://a.com/x', 'ftp://a.com/x', 'file:///etc/passwd', 'data:application/json,{}', 'blob:https://a.com/x', '//a.com/x', 'x.json', '/etc/passwd',
    'https://user@a.com/x', 'https://user:pass@a.com/x', 'https://a.com:8443/x', 'https://a.com@evil.com/x',
    'https://127.0.0.1/x', 'https://2130706433/x', 'https://0x7f.1/x', 'https://[::1]/x', 'https://[::ffff:127.0.0.1]/x', 'https://169.254.169.254/latest/meta-data', 'https://localhost/x', 'https://a.com./x',
  ]
  for (const url of refused) expect(await fail(url), url).toMatch(/not in "allow"|Only https|not a full URL|user name/)
  expect(asked).toEqual([])
})

test('a name for this network is refused, whatever the list says', async () => {
  const { fail, asked } = internet({})
  for (const host of ['localhost', 'metadata.google.internal', 'printer.local', 'b.com.localhost']) expect(await fail(`https://${host}/x`)).toContain('not in "allow"')
  expect(asked).toEqual([])
})

test('each place that a server sends us to is checked like the first', async () => {
  const { get, fail, asked } = internet({
    'https://a.com/good': to('/moved.json', 301), 'https://a.com/moved.json': to('https://x.b.com/x.json', 308), 'https://x.b.com/x.json': animation,
    'https://a.com/evil': to('https://evil.com/x.json'), 'https://a.com/meta': to('http://169.254.169.254/latest'), 'https://a.com/plain': to('http://a.com/x.json'), 'https://a.com/login': to('https://u:p@a.com/x.json'), 'https://a.com/file': to('file:///etc/passwd'), 'https://a.com/odd': to('https://'),
    'https://a.com/round': to('https://a.com/round'), 'https://evil.com/x.json': animation, 'https://a.com/nowhere': () => new Response(null, { status: 302 }),
  })
  expect((await get('https://a.com/good')).player).toBe('compiled')
  for (const [path, words] of [['evil', 'evil.com is not in'], ['meta', 'Only https'], ['plain', 'Only https'], ['login', 'user name'], ['file', 'Only https'], ['odd', 'not a full URL'], ['round', 'Too many redirects'], ['nowhere', 'answered 302']]) expect(await fail(`https://a.com/${path}`), path).toContain(words)
  expect(asked.filter(({ url }) => !/^https:\/\/(a|x\.b)\.com\//.test(url))).toEqual([])
  expect(asked.filter(({ url }) => url.endsWith('round')).length).toBe(4)
})

test('addresses that are not on the internet', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1', 'ff02::1']) expect(isPublic(address), address).toBe(false)
  for (const address of ['1.1.1.1', '172.32.0.1', '192.169.0.1', '100.128.0.1', '2606:4700:4700::1111', '2a00:1450:4001::1']) expect(isPublic(address), address).toBe(true)
})

test('a name that leads into this network is not connected to', async () => {
  // Names that everybody can look up, for 127.0.0.1. Without a network they do not even exist, which is the same answer.
  await expect(optimize('https://x.localtest.me/x.json', { allow: ['*.localtest.me'] })).rejects.toThrow('Could not connect to x.localtest.me')
})

test('answers are unpacked, and odd ones are an error that can be caught', async () => {
  const text = 'a'.repeat(100_000)
  const answers: Record<string, [status: number, headers: Record<string, string>, body: string | Buffer]> = {
    '/plain': [200, {}, text], '/gzip': [200, { 'content-encoding': 'gzip' }, gzipSync(text)], '/br': [200, { 'content-encoding': 'br' }, brotliCompressSync(text)],
    '/to': [302, { location: '/x', 'set-cookie': 'a=b' }, ''], '/none': [204, {}, ''], '/odd': [999, {}, ''], '/broken': [200, { 'content-encoding': 'gzip' }, 'no gzip'],
  }
  const server = createServer(({ url }, response) => { const [status, headers, body] = answers[url!]!; response.writeHead(status, headers).end(body) })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const ask = async (path: string) => responseOf(await new Promise<IncomingMessage>((done) => request({ port: (server.address() as AddressInfo).port, path, agent: false }, done)))
  try {
    for (const path of ['/plain', '/gzip', '/br']) expect(await (await ask(path)).text(), path).toBe(text)
    expect([...(await ask('/to')).headers]).toEqual([['location', '/x']])
    expect((await ask('/none')).status).toBe(204)
    await expect(ask('/odd')).rejects.toThrow()
    await expect((await ask('/broken')).text()).rejects.toThrow()
  } finally {
    server.close()
  }
})

test('nothing but the question goes along', async () => {
  const { get, asked } = internet({ 'https://a.com/x.json': animation })
  await get('https://a.com/x.json')
  expect(asked.map(({ headers }) => Object.keys(headers))).toEqual([['accept']])
})

test('a file can only be so large, whatever its server says', async () => {
  let sent = 0
  const endless = () => new Response(new ReadableStream({ pull: (to) => void (to.enqueue(new Uint8Array(1 << 20)), sent++) }), { headers: { 'content-length': '10' } })
  expect(await internet({ 'https://a.com/endless': endless }).fail('https://a.com/endless')).toBe('The file is larger than 16 MB')
  expect(sent).toBeLessThan(20)
})

test('one that is small until it is unpacked is refused', async () => {
  const { archive, packed } = await import('../src/images.ts')
  const bomb = archive([{ name: 'a/a.json', flags: 0, time: 0, ...packed(Buffer.concat([Buffer.from(animation), Buffer.alloc(80 << 20, 32)])) }])
  expect(bomb.length).toBeLessThan(200_000)
  expect(await internet({ 'https://a.com/x.lottie': bomb }).fail('https://a.com/x.lottie')).toMatch(/^This is not a Lottie animation/)
})

test('files next to one count, too, and come from where it is', async () => {
  const layers = Array.from({ length: 30 }, (_, i) => ({ ty: 2, ip: 0, op: 60, st: 0, refId: `${i}`, ks: {} }))
  const of = (paths: string[]) => JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, layers: layers.slice(0, paths.length), assets: paths.map((p, i) => ({ id: `${i}`, w: 9, h: 9, u: '', p })) })
  let sent = 0
  const big = () => (sent++, new Response(new Uint8Array(1 << 20).fill(1)))
  const many = internet({ 'https://a.com/d/x.json': of(layers.map((_, i) => `${i}.png`)), ...Object.fromEntries(layers.map((_, i) => [`https://a.com/d/${i}.png`, big])) })
  expect((await many.get('https://a.com/d/x.json')).player).toBe('engine')
  expect(sent).toBeLessThanOrEqual(30)
  // From other places nothing is taken.
  const web = internet({ 'https://a.com/d/x.json': of(['../y.png', 'https://evil.com/z.png', '//evil.com/z.png']) })
  await web.get('https://a.com/d/x.json')
  expect(web.asked.map(({ url }) => url).sort()).toEqual(['https://a.com/d/x.json', 'https://a.com/y.png'])
})

test('errors of the other server are ours, without its words', async () => {
  const { fail } = internet({ 'https://a.com/500': () => new Response('<b>secret</b>', { status: 500 }), 'https://a.com/off': () => Promise.reject(new Error('connect 10.0.0.7')), 'https://a.com/page': '<html><script>alert(1)</script>' })
  expect(await fail('https://a.com/500')).toBe('a.com answered 500')
  expect(await fail('https://a.com/gone')).toBe('a.com answered 404')
  expect(await fail('https://a.com/off')).toBe('Could not connect to a.com')
  expect(await fail('https://a.com/page')).toMatch(/^This is not a Lottie animation: [^<]*$/)
})

test('a server that says nothing is given up', async () => {
  const make = optimizer({ ...node, fetch: (_, { signal }) => new Promise((_, fail) => signal.addEventListener('abort', () => fail(signal.reason))) })
  await expect(make('https://a.com/x.json', { allow: ['a.com'], seconds: 0.3 })).rejects.toThrow('a.com took too long to answer')
})
