/** What a page gets for one animation. How that looks in browsers is in optimized.spec.ts, and what comes from URLs in reach.spec.ts. */
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import sharp from 'sharp'
import { door, inside as nested, slide, words } from '../../rive/test/make.ts'
import { FORMAT, isCompiled } from '../../tiny/format.ts'
import { headOf, moreOf } from '../../tiny/src/head.ts'
import { archive, entries, packed, unpack } from '../src/images.ts'
import { isolate } from '../src/isolate.ts'
import { markup } from '../src/markup.ts'
import { node } from '../src/node.ts'
import { optimize } from '../src/optimize.ts'
import { optimizer, type OptimizeOptions } from '../src/optimizer.ts'
import { tracking } from '../src/progress.ts'
import { photo } from './adapters.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const base = { v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100 }
const moving = { p: { a: 1, k: [{ t: 0, s: [0, 0], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 60, s: [50, 0] }] } }
const shape = { ty: 4, ip: 0, op: 60, st: 0, ks: moving, shapes: [{ ty: 'rc', p: { a: 0, k: [50, 50] }, s: { a: 0, k: [40, 40] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }] }
const simple = Buffer.from(JSON.stringify({ ...base, layers: [shape] }))
const picture = (asset: object) => Buffer.from(JSON.stringify({ ...base, layers: [{ ty: 2, ip: 0, op: 60, st: 0, refId: 'a', ks: moving }], assets: [{ id: 'a', w: 300, h: 300, ...asset }] }))
const inside = picture({ u: '', e: 1, p: `data:image/png;base64,${photo.toString('base64')}` })
/** It has an image that is not there, so it cannot be compiled. */
const lacking = picture({ u: 'images/', p: 'gone.png' })
/** So much noise that nothing makes it small. */
let seed = 1
const random = () => ((seed = (seed * 48271) % 2147483647), (seed % 100_000) / 1000)
const triangle = () => {
  const [x, y] = [random(), random()]
  return { ty: 'sh', ks: { a: 0, k: { c: true, v: [0, 0, 0].map(() => [x + random() / 50, y + random() / 50]), i: Array(3).fill([0, 0]), o: Array(3).fill([0, 0]) } } }
}
const large = Buffer.from(JSON.stringify({ ...base, layers: [{ ...shape, shapes: [...Array.from({ length: 6000 }, triangle), shape.shapes[1]] }] }))
const how = { autoplay: true, loop: true }
const bytesOf = (uri: string) => (/;base64,/.test(uri) ? Buffer.from(uri.split(',')[1]!, 'base64') : Buffer.from(decodeURIComponent(uri.slice(uri.indexOf(',') + 1))))

/** Somewhere to put files. */
function bucket() {
  const files: Record<string, { data: Buffer; type: string }> = {}
  return { files, put: (name: string, data: Uint8Array, type: string) => ((files[name] = { data: Buffer.from(data), type }), `https://cdn.example.com/${name}`) }
}
/** An internet with one file. */
const web = (source: Buffer) => {
  const make = optimizer({ ...node, fetch: async () => new Response(Uint8Array.from(source)) })
  return (options: OptimizeOptions = {}) => make('https://cms.example.com/a/my%20hero.v2.json', { allow: ['cms.example.com'], ...options })
}

test('extra passes identify the work and leave completion to the host', () => {
  const shares: number[] = [], details: string[] = []
  const step = tracking((share, detail) => { shares.push(share); details.push(detail) })
  for (let round = 0; round < 11; round++) {
    step(0, round, 11)
    step(1, 0, 1000)
    step(2, 256, 2000)
    step(3, 10, 10)
    step(4, 0, 1)
    step(5, 95, 100)
  }
  expect(details).toContain('pass 2, sample 0 of 1000')
  expect(shares.every((share, i) => share < 0.99 && (!i || share >= shares[i - 1]!))).toBe(true)
})

test('progress rises through compilation and ends at one without changing the result', async () => {
  for (const source of [simple, slide()]) for (const attributes of [{}, how]) {
    const shares: number[] = []
    const made = await optimize(source, { attributes, progress: share => shares.push(share) })
    expect(made).toEqual(await optimize(source, { attributes }))
    expect(shares[0]).toBe(0)
    expect(shares.at(-1)).toBe(1)
    expect(shares.length).toBeGreaterThan(2)
    expect(shares.every((share, i) => !i || share > shares[i - 1]!)).toBe(true)
  }
})

test('one call gives all that a page needs', async () => {
  const hero = await optimize(simple)
  expect(hero).toEqual({ src: expect.stringMatching(/^data:application\/octet-stream;base64,/), width: 100, height: 100, player: 'compiled', still: expect.stringMatching(/^data:image\/svg\+xml,/), stillFrame: 0, css: expect.stringContaining('img[data-still]') })
  await sharp(bytesOf(hero.still!)).png().toBuffer()
  // Caches keep it as JSON.
  expect(JSON.parse(JSON.stringify(hero))).toEqual(hero)
  expect(markup(hero, how)).toMatch(/^<bloddie-player src="data:application\/octet-stream[^"]*" width="100" height="100" autoplay loop><style>.*<\/style><img data-still="0" src="data:image/)
})

test('compiled files say which players can read them', async () => {
  const { files, put } = bucket()
  await optimize(inside, { put })
  const data = Uint8Array.from(inflateRawSync(Object.values(files).find(({ type }) => type === 'application/octet-stream')!.data))
  const { streams, words } = headOf(data)
  // With images, there is a word for how long this is.
  expect(moreOf(data.subarray(streams[4]!, streams[4]! + words[10]!))).toMatchObject({ format: FORMAT })
})

test('it is CSS when the page says how it plays, and CSS can do that', async () => {
  const hero = await optimize(simple, { attributes: how })
  expect(hero).toMatchObject({ player: 'css', src: '', width: 100, height: 100, elements: { css: expect.stringContaining('@keyframes') } })
  expect(hero.problem).toBeUndefined()
  expect(markup(hero, how)).toMatch(/^<bloddie-player data-css width="100" height="100" autoplay loop><style>/)
  // A script has to start this one, the next ends, and the last asks for a player.
  for (const attributes of [{ loop: true }, { autoplay: true }, { ...how, render: 'raster' }]) expect((await optimize(simple, { attributes })).player, JSON.stringify(attributes)).toBe('compiled')
})

test('attributes decide about the first frame, too', async () => {
  expect((await optimize(simple, { attributes: { segment: '10,20' } })).stillFrame).toBe(10)
  expect((await optimize(simple, { attributes: { still: 'none' } })).still).toBeUndefined()
})

test('what cannot be compiled is for the engine, with the reason', async () => {
  const made = await optimize(lacking)
  expect(made).toMatchObject({ player: 'engine', problem: expect.stringMatching(/^not compiled: .*images\/gone\.png/) })
  expect(made.temporary).toBeUndefined()
  expect(bytesOf(made.src).equals(lacking)).toBe(true)
  expect(await optimize(simple, { attributes: { 'state-machine': true } })).toMatchObject({ player: 'engine', problem: 'not compiled: a state machine plays it' })
  expect(await optimize(simple, { attributes: { render: 'engine' } })).toMatchObject({ player: 'engine', problem: 'not compiled: you asked for engine' })
})

test('files go to `put`, with names that change with the content', async () => {
  const { files, put } = bucket()
  const hero = await web(large)({ put })
  const [name] = Object.keys(files).filter((name) => name.endsWith('.bin'))
  // Before `.bin` is the smallest build that plays it. The player loads no more than that.
  expect(name).toMatch(/^my-20hero-v2-[0-9a-f]{16}\.shapes\.bin$/)
  expect(hero).toMatchObject({ player: 'compiled', src: `https://cdn.example.com/${name}` })
  expect(files[name!]!.type).toBe('application/octet-stream')
  expect(await web(large)({ put })).toEqual(hero)
  expect((await web(Buffer.from(large.toString().replace('"w":100', '"w":101')))({ put })).src).not.toBe(hero.src)
  // Those of the engine, too, so that the page needs nothing of the other site.
  const engine = await web(large)({ put, attributes: { render: 'engine' } })
  expect(engine).toMatchObject({ player: 'engine', src: expect.stringMatching(/\.json$/) })
  // The small ones still go into the page.
  expect((await web(simple)({ put })).src).toMatch(/^data:/)
})

test('the player knows compiled files, whatever `put` calls them', async () => {
  for (const url of ['https://x.com/?id=7', 'https://x.com/7', '/files/a.bin?sig=1']) {
    const { src } = await web(large)({ put: (name) => (name.endsWith('.bin') ? url : '/x') })
    expect(isCompiled(src), url).toBe(true)
    expect(src.replace('#.shapes.bin', '')).toBe(url)
  }
})

test('a file that cannot be kept is an error', async () => {
  await expect(web(large)({ put: () => Promise.reject(new Error('the bucket is full')) })).rejects.toThrow('the bucket is full')
  await expect(web(large)({ put: (() => undefined) as unknown as OptimizeOptions['put'] })).rejects.toThrow('"put" has to return the URL')
})

test('without `put` a large file stays where it is, and says what that takes', async () => {
  const made = await web(large)()
  expect(made).toMatchObject({ player: 'engine', src: 'https://cms.example.com/a/my%20hero.v2.json', width: 100 })
  expect(made.problem).toMatch(/^not compiled: with [\d.]+ KB it is too large for the page, and there is no "put".*; the page loads https:\/\/cms\.example\.com\/a\/my%20hero\.v2\.json, so cms\.example\.com has to allow that with the CORS header "Access-Control-Allow-Origin"$/)
  expect(JSON.stringify(made).length).toBeLessThan(120_000)
  // Bytes have no place to stay.
  await expect(optimize(large)).rejects.toThrow(/too much to put into the page. Give optimize\(\) a "put"/)
})

test('images get smaller for every player', async () => {
  const { files, put } = bucket()
  await optimize(inside, { put, attributes: { render: 'engine' } })
  const [[name, { data, type }]] = Object.entries(files).filter(([name]) => name.endsWith('.json')) as [[string, { data: Buffer; type: string }]]
  expect([name.endsWith('.json'), type]).toEqual([true, 'application/json'])
  expect(data.length).toBeLessThan(inside.length / 2)
  const uri = JSON.parse(data.toString()).assets[0].p as string
  expect(uri).toMatch(/^data:image\/webp;base64,/)
  const [was, is] = await Promise.all([photo, bytesOf(uri)].map((it) => sharp(it).removeAlpha().png().toBuffer()))
  const { channels } = await sharp(await sharp(was).composite([{ input: is!, blend: 'difference' }]).png().toBuffer()).stats()
  for (const { mean } of channels.slice(0, 3)) expect(mean).toBeLessThan(4)
})

test('an archive stays one for the engine', async () => {
  const entry = (name: string, data: Buffer) => ({ name, flags: 0, time: 0, ...packed(data) })
  const zip = archive([entry('manifest.json', Buffer.from('{"version":"2","animations":[{"id":"a"}]}')), entry('a/a.json', picture({ u: '', p: 'one.png' })), entry('i/one.png', photo)])
  const { files, put } = bucket()
  const { src } = await optimize(zip, { put, attributes: { render: 'engine' } })
  const { data, type } = files[src.split('/').at(-1)!]!
  expect([src, type]).toEqual([expect.stringMatching(/\.lottie$/), 'application/zip'])
  expect(unpack(entries(data).find(({ name }) => name === 'i/one.png')!).toString('latin1', 8, 12)).toBe('WEBP')
})

test('files next to a JSON go into it, once somebody can find them', async () => {
  const asked: string[] = []
  const source = picture({ u: 'images/', p: 'a.png' })
  const load = (path: string) => (asked.push(path), path === 'images/a.png' ? photo : null)
  expect((await optimize(source, { load, put: bucket().put })).player).toBe('compiled')
  expect(new Set(asked)).toEqual(new Set(['images/a.png']))
  // What is not there is said, and an error is no reason to give up.
  const without = await optimize(source, { load: () => Promise.reject(new Error('no')) })
  expect(without).toMatchObject({ player: 'engine', problem: expect.stringContaining('images/a.png') })
  // Nothing but images, sounds and fonts gets into a file.
  expect(bytesOf((await optimize(source, { load: () => Buffer.from('<html>secret') })).src).toString()).not.toContain('secret')
})

test('what is no animation is refused, whatever was asked for', async () => {
  const zip = archive([{ name: 'secret.txt', flags: 0, time: 0, ...packed(Buffer.from('secret')) }])
  for (const source of ['', '{', '[]', '{"secret":1}', '<html></html>', 'a,b\n1,2'].map((it) => Buffer.from(it)).concat(zip, photo))
    for (const options of [{}, { attributes: how }, { put: () => 'https://x.com/x' }]) await expect(optimize(source, options), `${source.toString('latin1', 0, 20)}`).rejects.toThrow(/^This is not a Lottie animation/)
})

test('a .riv loop can be CSS or a compiled file with a still', async () => {
  expect(await optimize(slide(), { attributes: how })).toMatchObject({ player: 'css', elements: { css: expect.stringContaining('@keyframes') } })
  expect(await optimize(slide())).toMatchObject({ player: 'compiled', stillFrame: 0, still: expect.stringMatching(/^data:image/) })
})

test('the artboard and machine select a program and its player', async () => {
  const attributes = { artboard: 'Board', 'state-machine': 'Door' }
  const made = await optimize(nested(), { attributes })
  expect(made).toMatchObject({ player: 'program', src: expect.stringMatching(/#\.acts-shapes-core\.bin$/), stillFrame: 0 })
  expect(await web(door())({ attributes: { render: 'canvas' } })).toMatchObject({ player: 'program', src: expect.stringMatching(/#\.acts-sheet\.bin$/) })
  expect((await optimize(door(), { attributes: { 'state-machine': false } })).player).toBe('compiled')
  await expect(optimize(door(), { attributes: { artboard: 'Other' } })).rejects.toThrow('no artboard "Other"')
  await expect(optimize(door(), { attributes: { 'state-machine': 'Missing' } })).rejects.toThrow('no state machine "Missing"')
  await expect(web(door())({ allow: ['other.example.com'] })).rejects.toThrow(/allow/)
})

test('an invalid or unsupported .riv never falls back to the Lottie engine', async () => {
  await expect(optimize(door().subarray(0, 15))).rejects.toThrow(/damaged/)
  const newer = door()
  newer[4] = 127
  await expect(optimize(newer)).rejects.toThrow(/newer/)
  await expect(optimize(words())).rejects.toThrow(/text/)
  const large = Buffer.alloc((16 << 20) + 1)
  large.write('RIVE')
  await expect(optimize(large)).rejects.toThrow(/16 MB/)
})

test('a bucket can rename a program without losing its player', async () => {
  const source = readFileSync(new URL('../../site/src/anim/sea.riv', import.meta.url))
  const { files, put } = bucket()
  const made = await optimize(source, { put: (...args) => (put(...args), 'https://cdn.example.com/signed?id=1') })
  expect(made.player).toBe('program')
  expect(made.src).toMatch(/^https:\/\/cdn.example.com\/signed\?id=1#\.acts-[\w-]+\.bin$/)
  expect(Object.keys(files).some((name) => name.endsWith(made.src.split('#')[1]!))).toBe(true)
})

test('a file from a stranger cannot write into the page', async () => {
  const evil = `"'><script>alert(1)</script><img src=x onerror=alert(1)></style>`
  const image = (p: string) => ({ ...base, layers: [{ ty: 2, ip: 0, op: 60, st: 0, refId: 'a', nm: evil, cl: evil, ln: evil, ks: moving }], assets: [{ id: 'a', w: 30, h: 30, u: '', e: 1, p, nm: evil }] })
  const sources = [
    { ...base, nm: evil, layers: [{ ...shape, nm: evil, cl: evil, ln: evil, tg: evil, mn: evil }], markers: [{ tm: 0, dr: 1, cm: evil }], slots: { [evil]: { p: { a: 0, k: [1, 0, 0] } } } },
    { ...base, layers: [{ ...shape, shapes: [shape.shapes[0], { ...shape.shapes[1], c: { a: 0, k: [1, 0, 0], sid: evil } }] }] },
    image(`data:image/png;base64,${photo.toString('base64')}${evil}`), image(`data:image/png;base64,${evil}`), image(`data:${evil};base64,AAAA`), image(`data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>`), image(evil),
    { ...base, w: evil, h: evil, layers: [shape] },
  ]
  let made = 0
  for (const source of sources) {
    for (const put of [undefined, bucket().put]) {
      const hero = await optimize(Buffer.from(JSON.stringify(source)), { attributes: how, ...(put && { put }) }).catch((error: Error) => error)
      if (hero instanceof Error) continue
      made++
      const html = markup(hero, how)
      const tags = [...html.replace(/"[^"]*"/g, '""').matchAll(/<\/?([\w-]+)/g)].map(([, name]) => name)
      expect(tags.filter((name) => !['bloddie-player', 'style', 'div', 'svg', 'img', 'image', 'path', 'g', 'defs', 'clipPath', 'mask', 'use', 'linearGradient', 'radialGradient', 'stop', 'rect', 'ellipse', 'circle'].includes(name!)), html.slice(0, 2000)).toEqual([])
      expect(html.replace(/"[^"]*"/g, '""')).not.toMatch(/\son\w+=/)
      expect(html.split('</style>').length).toBe(html.split('<style>').length)
      const { still } = hero
      if (still?.startsWith('data:')) expect(decodeURIComponent(still)).not.toMatch(/<script|onload|onerror/)
    }
  }
  expect(made).toBeGreaterThan(9)
})

test('when time is up the page gets the original, for now', async () => {
  // So many keyframes on so many layers take longer than that.
  const k = { a: 1, k: Array.from({ length: 60 }, (_, i) => ({ t: i, s: [(i * 37) % 100, (i * 53) % 100], i: { x: 0.4, y: 1 }, o: { x: 0.6, y: 0 } })) }
  const heavy = Buffer.from(JSON.stringify({ ...base, layers: Array.from({ length: 1500 }, (_, i) => ({ ...shape, ind: i + 1, ks: { p: k, s: k } })) }))
  const start = Date.now()
  const made = await web(heavy)({ seconds: 2 })
  expect(Date.now() - start).toBeLessThan(6000)
  expect(made).toMatchObject({ player: 'engine', temporary: true, width: 100, src: 'https://cms.example.com/a/my%20hero.v2.json', problem: expect.stringMatching(/^not compiled: it took too long; the page loads/) })
})

test('what is asked for twice at once is made once', async () => {
  let made = 0
  const { put } = bucket()
  const count: OptimizeOptions['put'] = (...it) => (made++, put(...it))
  // Whoever answers has no name on the internet, so both fail, but together.
  const [a, b] = ['x', 'x'].map(() => optimize('https://nothing.localtest.me/x.json', { allow: ['*.localtest.me'], put: count }))
  expect(a).toBe(b)
  await expect(a).rejects.toThrow()
  const other = optimize('https://nothing.localtest.me/x.json', { allow: ['*.localtest.me'], put })
  expect(other).not.toBe(a)
  await expect(other).rejects.toThrow()
  expect(made).toBe(0)
})

test('where there is only one thread the same comes out, and what takes too much memory is for the engine', async () => {
  const wasm = Object.fromEntries(['encode/webp', 'encode/unwebp', 'encode/png', 'encode/jpeg', 'precompile'].map((name) => [name.replace('encode/', ''), new WebAssembly.Module(readFileSync(new URL(`../dist/${name}.wasm`, import.meta.url)))]))
  const alone = optimizer({ ...isolate(wasm), fetch: node.fetch })
  const shares: number[] = []
  await alone(simple, { progress: share => shares.push(share) })
  expect(shares.length).toBeGreaterThan(2)
  expect(shares.at(-1)).toBe(1)
  for (const source of [simple, inside, lacking]) for (const attributes of [{}, how, { render: 'engine' }]) {
    const [here, there] = [bucket(), bucket()]
    expect(await alone(source, { attributes, put: here.put })).toEqual(await optimize(source, { attributes, put: there.put }))
    expect(here.files).toEqual(there.files)
  }
  // Three million pixels are more than it has memory for, so that image stays as it is.
  const wide = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#07f' } }).png({ compressionLevel: 0 }).toBuffer()
  const { files, put } = bucket()
  await alone(picture({ u: '', e: 1, p: `data:image/png;base64,${wide.toString('base64')}` }), { put, attributes: { render: 'engine' } })
  expect(Object.values(files).find(({ type }) => type === 'application/json')!.data.toString()).toContain('data:image/png')
  // A file that needs more than 80 MB, but less than Node has.
  const k = { a: 1, k: Array.from({ length: 1500 }, (_, i) => ({ t: i, s: [(i * 37) % 100, (i * 53) % 100], i: { x: 0.4, y: 1 }, o: { x: 0.6, y: 0 } })) }
  const heavy = Buffer.from(JSON.stringify({ ...base, op: 1500, layers: Array.from({ length: 120 }, (_, i) => ({ ...shape, ind: i + 1, op: 1500, ks: { p: k, s: k } })) }))
  await expect(alone(heavy, { put })).rejects.toThrow(/memory/)
})
