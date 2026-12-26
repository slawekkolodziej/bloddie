/** Who may ask for what, what they get, and how long it is kept. The network is made up here. */
import { expect, test } from '@playwright/test'
import { createServer, get as request, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { FORMAT } from '../../tiny/parts.ts'
import { handler, type OptimizerOptions } from '../src/handler.ts'
import { isPublic, responseOf } from '../src/internet.ts'
import { createOptimizer, optimize } from '../src/optimize.ts'
import type { Optimized } from '../src/optimizer.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const animation = JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, layers: [{ ty: 4, ip: 0, op: 60, st: 0, ks: {}, shapes: [{ ty: 'rc', p: { a: 0, k: [50, 50] }, s: { a: 0, k: [40, 40] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }] }] })
const LONG = 'public, max-age=86400, s-maxage=31536000'
const SHORT = 'public, max-age=60'
type Answer = string | Uint8Array | (() => Response | Promise<Response>)

/** A service whose internet is `web`. */
function service(web: Record<string, Answer>, options: Partial<OptimizerOptions> = { allow: ['a.com', '*.b.com'] }, how: Partial<Parameters<typeof handler>[1]> = {}) {
  const asked: { url: string; headers: Record<string, string> }[] = []
  let made = 0
  const answer = handler(options as OptimizerOptions, {
    optimize: (...args) => (made++, optimize(...args)),
    shares: true,
    async fetch(url, { headers }) {
      asked.push({ url, headers })
      const what = web[url]
      if (what === undefined) return new Response('<html>not here', { status: 404, headers: { 'content-type': 'text/html' } })
      return typeof what === 'function' ? what() : new Response(what as BodyInit, { headers: { 'content-type': 'text/html', 'set-cookie': 'a=b' } })
    },
    ...how,
  })
  const get = (query: string, init?: RequestInit) => answer(new Request(`https://me.com/optimize?${query}`, init))
  return { get, asked, made: () => made }
}
const to = (location: string, status = 302) => () => new Response(null, { status, headers: { location } })
const fileOf = (url: string) => `file=${encodeURIComponent(url)}`
const FILE = 'https://a.com/x.json'

test('it has to be told which files it may open', () => {
  expect(() => createOptimizer({} as OptimizerOptions)).toThrow(/allow: \['example\.com'\].*load:/)
  expect(() => (createOptimizer as Function)()).toThrow(/allow/)
  expect(() => createOptimizer({ allow: ['a.com'], load: () => null } as unknown as OptimizerOptions)).toThrow(/only one/)
  for (const bad of ['*', '*.com:80', 'https://a.com', 'a.com/x', '127.0.0.1', '[::1]', 'localhost', 'db.internal', '**.a.com', '']) expect(() => createOptimizer({ allow: [bad] }), bad).toThrow(/is not a host name/)
  // An empty list is a list.
  expect(() => createOptimizer({ allow: [] })).not.toThrow()
})

test('an answer says what it is, and is kept for long', async () => {
  const { get } = service({ [FILE]: animation })
  const lottie = await get(fileOf(FILE))
  expect(lottie.status).toBe(200)
  expect(Object.fromEntries(lottie.headers)).toMatchObject({ 'content-type': 'application/json', 'cache-control': LONG, 'x-bloddie': 'lottie', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', 'content-length': `${animation.length}` })
  expect(lottie.headers.has('set-cookie')).toBe(false)
  expect(await lottie.text()).toBe(animation)
  const compiled = await get(`${fileOf(FILE)}&format=compiled&v=${FORMAT}`)
  expect(compiled.headers.get('x-bloddie')).toBe('compiled')
  expect(compiled.headers.get('content-type')).toBe('application/octet-stream')
  const svg = await get(`${fileOf(FILE)}&format=svg`)
  expect(svg.headers.get('content-type')).toBe('image/svg+xml')
  expect(svg.headers.get('content-security-policy')).toContain("default-src 'none'")
  expect(new Set([lottie, compiled, svg].map(({ headers }) => headers.get('etag'))).size).toBe(3)
})

test('who has it already gets no second one, and nothing is made for that', async () => {
  const { get, made } = service({ [FILE]: animation })
  const etag = (await get(fileOf(FILE))).headers.get('etag')!
  for (const tag of [etag, `W/${etag}`, `"other", ${etag}`, '*']) {
    const again = await get(fileOf(FILE), { headers: { 'if-none-match': tag } })
    expect([again.status, again.headers.get('etag'), again.headers.get('cache-control'), await again.text()]).toEqual([304, etag, LONG, ''])
  }
  expect(made()).toBe(1)
  expect((await get(fileOf(FILE), { headers: { 'if-none-match': '"other"' } })).status).toBe(200)
})

test('HEAD has the headers alone, OPTIONS allows both, and nothing else is there', async () => {
  const { get } = service({ [FILE]: animation })
  const head = await get(fileOf(FILE), { method: 'HEAD' })
  expect([head.status, head.headers.get('content-length'), await head.text()]).toEqual([200, `${animation.length}`, ''])
  expect((await get('', { method: 'OPTIONS' })).status).toBe(204)
  expect((await get(fileOf(FILE), { method: 'POST', body: 'x' })).status).toBe(405)
})

test('a page with another version of the player gets the Lottie file, for now', async () => {
  const { get } = service({ [FILE]: animation })
  const old = await get(`${fileOf(FILE)}&format=compiled&v=${FORMAT + 1}`)
  expect([old.status, old.headers.get('cache-control'), old.headers.get('etag'), await old.text()]).toEqual([200, SHORT, null, animation])
  expect(old.headers.get('x-bloddie')).toMatch(/^lottie; not compiled: the player reads format version/)
})

test('parameters that it does not know are refused, so that nobody fills a cache with them', async () => {
  const { get, asked } = service({ [FILE]: animation })
  for (const query of ['', 'file=', `${fileOf(FILE)}&x=1`, `${fileOf(FILE)}&${fileOf(FILE)}`, `${fileOf(FILE)}&format=gif`, `${fileOf(FILE)}&format=compiled`, `${fileOf(FILE)}&v=1`]) expect((await get(query)).status, query).toBe(400)
  expect(asked).toEqual([])
})

test('only hosts from the list, by https and by name', async () => {
  const { get, asked } = service({ 'https://x.b.com/x.json': animation, 'https://x.y.b.com/x.json': animation })
  expect((await get(fileOf('https://x.b.com/x.json'))).status).toBe(200)
  expect((await get(fileOf('https://x.y.b.com/x.json'))).status).toBe(200)
  asked.length = 0
  const refused = [
    'https://b.com/x', 'https://c.com/x', 'https://a.com.evil.com/x', 'https://evila.com/x', 'https://evil.com/a.com', 'https://www.a.com/x', 'https://xb.com/x', 'https://evil.com#a.com', 'https://evil.com\\@a.com/x',
    'http://a.com/x', 'ftp://a.com/x', 'file:///etc/passwd', 'data:application/json,{}', 'blob:https://a.com/x', '//a.com/x', 'x.json', '/etc/passwd',
    'https://user@a.com/x', 'https://user:pass@a.com/x', 'https://a.com:8443/x', 'https://a.com@evil.com/x',
    'https://127.0.0.1/x', 'https://2130706433/x', 'https://0x7f.1/x', 'https://[::1]/x', 'https://[::ffff:127.0.0.1]/x', 'https://169.254.169.254/latest/meta-data', 'https://localhost/x', 'https://a.com./x',
  ]
  for (const url of refused) expect([400, 403], url).toContain((await get(fileOf(url))).status)
  expect(asked).toEqual([])
})

test('a name for this network is refused, whatever the list says', async () => {
  const { get, asked } = service({}, { allow: ['*.b.com'] })
  for (const host of ['localhost', 'metadata.google.internal', 'printer.local', 'b.com.localhost']) expect((await get(fileOf(`https://${host}/x`))).status).toBe(403)
  expect(asked).toEqual([])
})

test('each place that a server sends us to is checked like the first', async () => {
  const { get, asked } = service({
    'https://a.com/good': to('/moved.json', 301), 'https://a.com/moved.json': to('https://x.b.com/x.json', 308), 'https://x.b.com/x.json': animation,
    'https://a.com/evil': to('https://evil.com/x.json'), 'https://a.com/meta': to('http://169.254.169.254/latest'), 'https://a.com/plain': to('http://a.com/x.json'), 'https://a.com/login': to('https://u:p@a.com/x.json'), 'https://a.com/file': to('file:///etc/passwd'), 'https://a.com/odd': to('https://'),
    'https://a.com/round': to('https://a.com/round'), 'https://evil.com/x.json': animation, 'https://a.com/nowhere': () => new Response(null, { status: 302 }),
  })
  expect((await get(fileOf('https://a.com/good'))).status).toBe(200)
  for (const [path, status] of [['evil', 403], ['meta', 400], ['plain', 400], ['login', 400], ['file', 400], ['odd', 400], ['round', 502], ['nowhere', 502]]) expect((await get(fileOf(`https://a.com/${path}`))).status, `${path}`).toBe(status)
  expect(asked.filter(({ url }) => !/^https:\/\/(a|x\.b)\.com\//.test(url))).toEqual([])
  expect(asked.filter(({ url }) => url.endsWith('round')).length).toBe(4)
})

test('addresses that are not on the internet', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1', 'ff02::1']) expect(isPublic(address), address).toBe(false)
  for (const address of ['1.1.1.1', '172.32.0.1', '192.169.0.1', '100.128.0.1', '2606:4700:4700::1111', '2a00:1450:4001::1']) expect(isPublic(address), address).toBe(true)
})

test('a name that leads into this network is not connected to', async () => {
  // Names that everybody can look up, for 127.0.0.1. Without a network they do not even exist, which is the same answer.
  const { status } = await createOptimizer({ allow: ['*.localtest.me'] })(new Request(`https://me.com/?${fileOf('https://x.localtest.me/x.json')}`))
  expect(status).toBe(502)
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

test('nothing of the visitor goes along', async () => {
  const { get, asked } = service({ [FILE]: animation })
  await get(fileOf(FILE), { headers: { cookie: 'session=1', authorization: 'Bearer x', 'x-forwarded-for': '1.2.3.4', 'user-agent': 'me', referer: 'https://me.com/secret' } })
  expect(Object.keys(asked[0]!.headers)).toEqual(['accept'])
})

test('a file can only be so large, whatever its server says', async () => {
  let sent = 0
  const endless = () => new Response(new ReadableStream({ pull: (to) => void (to.enqueue(new Uint8Array(1 << 20)), sent++) }), { headers: { 'content-length': '10' } })
  const { get } = service({ 'https://a.com/endless': endless })
  expect((await get(fileOf('https://a.com/endless'))).status).toBe(413)
  expect(sent).toBeLessThan(20)
  const { get: load } = service({}, { load: () => new Uint8Array(17 << 20) })
  expect((await load('file=x')).status).toBe(413)
})

test('one that is small until it is unpacked is refused, or stays as it is', async () => {
  const { archive, packed } = await import('../src/images.ts')
  const bomb = archive([{ name: 'a/a.json', flags: 0, time: 0, ...packed(Buffer.concat([Buffer.from(animation), Buffer.alloc(80 << 20, 32)])) }])
  expect(bomb.length).toBeLessThan(200_000)
  const { get } = service({ [FILE]: bomb })
  for (const more of ['', `&format=compiled&v=${FORMAT}`]) expect((await get(fileOf(FILE) + more)).status).toBe(415)
})

test('files next to one count, too, and come from where it is', async () => {
  const layers = Array.from({ length: 30 }, (_, i) => ({ ty: 2, ip: 0, op: 60, st: 0, refId: `${i}`, ks: {} }))
  const of = (paths: string[]) => JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, layers: layers.slice(0, paths.length), assets: paths.map((p, i) => ({ id: `${i}`, w: 9, h: 9, u: '', p })) })
  const big = () => new Response(new Uint8Array(1 << 20).fill(1))
  const many = service({ 'https://a.com/d/x.json': of(layers.map((_, i) => `${i}.png`)), ...Object.fromEntries(layers.map((_, i) => [`https://a.com/d/${i}.png`, big])) })
  const it = await many.get(fileOf('https://a.com/d/x.json'))
  expect(it.status).toBe(200)
  // From other places nothing is taken, and a key cannot lead out of its folder.
  const web = service({ 'https://a.com/d/x.json': of(['../y.png', 'https://evil.com/z.png', '//evil.com/z.png']) })
  await web.get(fileOf('https://a.com/d/x.json'))
  expect(web.asked.map(({ url }) => url).sort()).toEqual(['https://a.com/d/x.json', 'https://a.com/y.png'])
  const keys: string[] = []
  const bucket = service({}, { load: (key: string) => (keys.push(key), key === 'd/x.json' ? Buffer.from(of(['i/a.png', '../secret.png', '..\\secret.png', '/secret.png', 'i/../../secret.png'])) : null) })
  await bucket.get('file=d/x.json')
  expect(keys).toEqual(['d/x.json', 'd/i/a.png'])
})

test('what is no animation is never passed on', async () => {
  for (const what of ['<html><script>alert(1)</script>', '{"private":true}', 'PK\x03\x04rubbish', '', '\x89PNG\r\n\x1a\n']) {
    const { get } = service({ [FILE]: what })
    const response = await get(fileOf(FILE))
    expect([404, 415]).toContain(response.status)
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe(SHORT)
    expect(await response.text()).not.toContain('<script>')
  }
})

test('errors of the other server are ours, without its words', async () => {
  const { get } = service({ 'https://a.com/500': () => new Response('<b>secret</b>', { status: 500 }), 'https://a.com/off': () => Promise.reject(new Error('connect 10.0.0.7')) })
  for (const [path, status] of [['500', 502], ['gone', 404], ['off', 502]] as const) {
    const response = await get(fileOf(`https://a.com/${path}`))
    expect(response.status).toBe(status)
    expect(await response.text()).not.toMatch(/secret|10\.0/)
  }
})

test('a server that says nothing is given up', async () => {
  const silent = (signal?: AbortSignal) => new Promise<never>((_, fail) => signal?.addEventListener('abort', () => fail(signal.reason)))
  const web = service({}, { allow: ['a.com'], seconds: 0.3 }, { fetch: (_, { signal }) => silent(signal) })
  expect((await web.get(fileOf(FILE))).status).toBe(504)
  const bucket = service({}, { load: () => silent(), seconds: 0.3 })
  expect((await bucket.get('file=x')).status).toBe(504)
})

test('two that ask for the same at once wait for one', async () => {
  const { get, made } = service({ [FILE]: animation })
  const all = await Promise.all(Array.from({ length: 5 }, () => get(`${fileOf(FILE)}&format=compiled&v=${FORMAT}`)))
  expect(all.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200])
  expect(new Set(await Promise.all(all.map(async (it) => Buffer.from(await it.arrayBuffer()).toString('hex')))).size).toBe(1)
  expect(made()).toBe(1)
})

test('results are kept in the store by content, and one that fails is as good as none', async () => {
  const kept = new Map<string, Uint8Array>()
  const web: Record<string, Answer> = { [FILE]: animation }
  const store = { get: (key: string) => kept.get(key), put: (key: string, value: Uint8Array) => kept.set(key, value) }
  const query = `${fileOf(FILE)}&format=compiled&v=${FORMAT}`
  const first = service(web, { allow: ['a.com'], store })
  const one = await first.get(query)
  expect([...kept.keys()]).toEqual([expect.stringMatching(/^[0-9a-f]{32}$/)])
  const second = service(web, { allow: ['a.com'], store })
  const two = await second.get(query)
  expect(second.made()).toBe(0)
  expect([...two.headers]).toEqual([...one.headers])
  expect(Buffer.from(await two.arrayBuffer()).equals(Buffer.from(await one.arrayBuffer()))).toBe(true)
  web[FILE] = animation.replace('"w":100', '"w":101')
  await second.get(query)
  expect(second.made()).toBe(1)
  // Somebody has written nonsense there, or it is down.
  for (const key of kept.keys()) kept.set(key, new Uint8Array([1, 2, 3]))
  const down = { get: () => Promise.reject(new Error('down')), put: () => { throw new Error('down') } }
  for (const store of [{ get: (key: string) => kept.get(key), put() {} }, down]) expect((await service(web, { allow: ['a.com'], store }).get(query)).headers.get('x-bloddie')).toBe('compiled')
})

test('what was only too slow is not kept', async () => {
  const kept: string[] = []
  const slow = async (): Promise<Optimized> => ({ data: Buffer.from(animation), type: 'application/json', extension: '.json', format: 'lottie', problem: 'not compiled: it took too long', temporary: true })
  const { get } = service({ [FILE]: animation }, { allow: ['a.com'], store: { get: () => null, put: (key) => kept.push(key) } }, { optimize: slow })
  const response = await get(`${fileOf(FILE)}&format=compiled&v=${FORMAT}`)
  expect([response.headers.get('cache-control'), response.headers.get('etag'), kept]).toEqual([SHORT, null, []])
})

test('words of strangers do not get into headers as they are', async () => {
  const odd = JSON.parse(animation)
  odd.layers.push({ ty: 2, ip: 0, op: 60, st: 0, refId: 'a', ks: {} })
  odd.assets = [{ id: 'a', w: 1, h: 1, u: '', p: 'zażółć\r\nset-cookie: a=b.png' }]
  const { get } = service({ [FILE]: JSON.stringify(odd) })
  const response = await get(`${fileOf(FILE)}&format=compiled&v=${FORMAT}`)
  expect(response.status).toBe(200)
  expect(response.headers.get('x-bloddie')).toMatch(/^lottie; [ -~]+$/)
})

test('a name that leads out of a folder does not get to load', async () => {
  const asked: string[] = []
  const { get } = service({}, { load: (file: string) => (asked.push(file), null) })
  for (const file of ['../a.json', 'a/../../b.json', '..', 'a\\..\\..\\b.json', '/../x']) expect((await get(`file=${encodeURIComponent(file)}`)).status, file).toBe(400)
  expect((await get('file=a..b.json')).status).toBe(404)
  expect(asked).toEqual(['a..b.json'])
})

test('load gets the request, so that it can say no', async () => {
  const { get } = service({}, { load: (file: string, request: Request) => (request.headers.get('authorization') === 'me' && file === 'a/b c.json' ? Buffer.from(animation) : null) })
  expect((await get('file=a/b%20c.json')).status).toBe(404)
  expect((await get('file=a/b%20c.json', { headers: { authorization: 'me' } })).status).toBe(200)
})
