/** The function for one file. What comes of compiled files in pages is in service.spec.ts. */
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import sharp from 'sharp'
import { FORMAT } from '../../tiny/parts.ts'
import { headOf, moreOf } from '../../tiny/src/head.ts'
import { archive, entries, packed, unpack } from '../src/images.ts'
import { isolate } from '../src/isolate.ts'
import { NotAnimation, optimize } from '../src/optimize.ts'
import { optimizer } from '../src/optimizer.ts'
import { photo } from './adapters.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const base = { v: '5.9.0', fr: 60, ip: 0, op: 60, w: 100, h: 100 }
const shape = { ty: 4, ip: 0, op: 60, st: 0, ks: {}, shapes: [{ ty: 'rc', p: { a: 0, k: [50, 50] }, s: { a: 0, k: [40, 40] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0] }, o: { a: 0, k: 100 } }] }
const simple = Buffer.from(JSON.stringify({ ...base, layers: [shape] }))
const picture = (asset: object) => Buffer.from(JSON.stringify({ ...base, layers: [{ ty: 2, ip: 0, op: 60, st: 0, refId: 'a', ks: {} }], assets: [{ id: 'a', w: 300, h: 300, ...asset }] }))
const inside = picture({ u: '', e: 1, p: `data:image/png;base64,${photo.toString('base64')}` })
const uriOf = (data: Uint8Array) => JSON.parse(Buffer.from(data).toString()).assets[0].p as string

test('by itself it gives a Lottie file that every player takes, with WebP for its images', async () => {
  const made = await optimize(inside)
  expect(made).toMatchObject({ format: 'lottie', type: 'application/json', extension: '.json' })
  expect(made.problem).toBeUndefined()
  expect(made.data.length).toBeLessThan(inside.length / 2)
  expect(uriOf(made.data)).toMatch(/^data:image\/webp;base64,/)
  const [was, is] = await Promise.all([photo, Buffer.from(uriOf(made.data).split(',')[1]!, 'base64')].map((it) => sharp(it).removeAlpha().png().toBuffer()))
  const { channels } = await sharp(await sharp(was).composite([{ input: is!, blend: 'difference' }]).png().toBuffer()).stats()
  for (const { mean } of channels.slice(0, 3)) expect(mean).toBeLessThan(4)
  // With nothing to gain it is what came in.
  expect(Buffer.from((await optimize(simple)).data).equals(simple)).toBe(true)
})

test('an archive stays one', async () => {
  const entry = (name: string, data: Buffer) => ({ name, flags: 0, time: 0, ...packed(data) })
  const zip = archive([entry('manifest.json', Buffer.from('{"version":"2","animations":[{"id":"a"}]}')), entry('a/a.json', picture({ u: '', p: 'one.png' })), entry('i/one.png', photo)])
  const made = await optimize(zip)
  expect(made).toMatchObject({ format: 'lottie', type: 'application/zip', extension: '.lottie' })
  const image = unpack(entries(Buffer.from(made.data)).find(({ name }) => name === 'i/one.png')!)
  expect(image.toString('latin1', 8, 12)).toBe('WEBP')
})

test('compiled files say which players can read them', async () => {
  const made = await optimize(inside, { format: 'compiled' })
  expect(made).toMatchObject({ format: 'compiled', type: 'application/octet-stream', extension: '.bin' })
  const data = Uint8Array.from(inflateRawSync(made.data))
  const { streams, words } = headOf(data)
  // With images, there is a word for how long this is.
  expect(moreOf(data.subarray(streams[4]!, streams[4]! + words[10]!))).toMatchObject({ format: FORMAT })
})

test('what cannot be compiled comes back as Lottie, with the reason', async () => {
  const acting = JSON.parse(simple.toString())
  acting.layers[0].shapes.push({ ty: 'rp', c: { a: 0, k: 3 }, o: { a: 0, k: 0 }, tr: {} })
  acting.layers.push({ ty: 2, ip: 0, op: 60, st: 0, refId: 'gone', ks: {} })
  acting.assets = [{ id: 'gone', w: 1, h: 1, u: 'images/', p: 'gone.png' }]
  const source = Buffer.from(JSON.stringify(acting))
  const made = await optimize(source, { format: 'compiled' })
  expect(made.format).toBe('lottie')
  expect(made.problem).toMatch(/^not compiled: .*images\/gone\.png/)
  expect(made.temporary).toBeUndefined()
  expect(Buffer.from(made.data).equals(source)).toBe(true)
})

test('a still is a picture, and nothing if it cannot be', async () => {
  const made = await optimize(simple, { format: 'svg' })
  expect(made).toMatchObject({ format: 'svg', type: 'image/svg+xml', extension: '.svg' })
  expect(Buffer.from(made.data).toString()).toMatch(/^<svg /)
  await sharp(made.data).png().toBuffer()
  const empty = Buffer.from(JSON.stringify({ ...base, layers: [] }))
  await expect(optimize(empty, { format: 'svg' })).rejects.toThrow()
})

test('files next to a JSON go into it, once somebody can find them', async () => {
  const asked: string[] = []
  const source = picture({ u: 'images/', p: 'a.png' })
  const load = (path: string) => (asked.push(path), path === 'images/a.png' ? photo : null)
  const made = await optimize(source, { load })
  expect(uriOf(made.data)).toMatch(/^data:image\/webp/)
  expect(new Set(asked)).toEqual(new Set(['images/a.png']))
  expect((await optimize(source, { load, format: 'compiled' })).format).toBe('compiled')
  // What is not there is said, and an error is no reason to give up.
  const without = await optimize(source, { load: () => Promise.reject(new Error('no')) })
  expect(without.problem).toContain('images/a.png')
  expect(uriOf(without.data)).toBe('a.png')
  // Nothing but images, sounds and fonts gets into a file.
  expect(uriOf((await optimize(source, { load: () => Buffer.from('<html>secret') })).data)).toBe('a.png')
})

test('what is no animation is refused, whatever was asked for', async () => {
  const zip = archive([{ name: 'secret.txt', flags: 0, time: 0, ...packed(Buffer.from('secret')) }])
  for (const source of ['', '{', '[]', '{"secret":1}', '<html></html>', 'a,b\n1,2'].map((it) => Buffer.from(it)).concat(zip, photo))
    for (const format of ['lottie', 'compiled', 'svg'] as const) await expect(optimize(source, { format }), `${source.toString('latin1', 0, 20)} as ${format}`).rejects.toBeInstanceOf(NotAnimation)
})

test('when time is up the answer is the original, for now', async () => {
  // So many keyframes on so many layers take longer than that.
  const k = { a: 1, k: Array.from({ length: 60 }, (_, i) => ({ t: i, s: [(i * 37) % 100, (i * 53) % 100], i: { x: 0.4, y: 1 }, o: { x: 0.6, y: 0 } })) }
  const heavy = Buffer.from(JSON.stringify({ ...base, layers: Array.from({ length: 1500 }, (_, i) => ({ ...shape, ind: i + 1, ks: { p: k, s: k } })) }))
  const start = Date.now()
  const made = await optimize(heavy, { format: 'compiled', seconds: 1.5 })
  expect(Date.now() - start).toBeLessThan(5000)
  expect(made).toMatchObject({ format: 'lottie', temporary: true, problem: 'not compiled: it took too long' })
  expect(made.data.length).toBe(heavy.length)
})

test('where there is only one thread the same comes out, and what takes too much memory is refused', async () => {
  const wasm = Object.fromEntries(['encode/webp', 'encode/unwebp', 'encode/png', 'encode/jpeg', 'precompile'].map((name) => [name.replace('encode/', ''), new WebAssembly.Module(readFileSync(new URL(`../dist/${name}.wasm`, import.meta.url)))]))
  const alone = optimizer(isolate(wasm))
  for (const format of ['lottie', 'compiled', 'svg'] as const) {
    const [here, there] = [await alone(inside, { format }), await optimize(inside, { format })]
    expect(here).toEqual(there)
  }
  // Three million pixels are more than it has memory for, so that image stays as it is.
  const large = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#07f' } }).png({ compressionLevel: 0 }).toBuffer()
  const source = picture({ u: '', e: 1, p: `data:image/png;base64,${large.toString('base64')}` })
  expect(uriOf((await alone(source)).data)).toMatch(/^data:image\/png/)
  // A file that needs more than 80 MB, but less than Node has.
  const k = { a: 1, k: Array.from({ length: 1500 }, (_, i) => ({ t: i, s: [(i * 37) % 100, (i * 53) % 100], i: { x: 0.4, y: 1 }, o: { x: 0.6, y: 0 } })) }
  const heavy = Buffer.from(JSON.stringify({ ...base, op: 1500, layers: Array.from({ length: 120 }, (_, i) => ({ ...shape, ind: i + 1, op: 1500, ks: { p: k, s: k } })) }))
  const error = await alone(heavy, { format: 'compiled' }).catch((error) => error)
  expect(error.message).toMatch(/memory/)
  expect(error).not.toBeInstanceOf(NotAnimation)
})
