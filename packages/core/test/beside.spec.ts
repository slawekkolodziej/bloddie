/** Which files next to a JSON a build puts into it. Needs no browser: adapters.spec.ts has the pages. */
import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { whole } from '../src/beside.ts'
import { loader } from '../src/images.ts'
import { chirp } from '../../player/test/chirp.ts'
import { photo } from './adapters.ts'
import { font } from './font.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const layers = [{ ty: 2, refId: 'a' }, { ty: 0, refId: 'c' }, { ty: 6, refId: 7 }]
const parts = { fr: 0.1 + 0.2, layers, assets: [{ id: 'a', u: 'x/', p: 'a.png', e: 0 }, { id: 'b', u: 'x/', p: 'a.png' }, { id: 'c', layers: [{ ty: 6, refId: 's' }] }, { id: 's', u: null, p: 'x/s.wav' }, { id: '7', u: 'x/', p: 's.wav' }] }

test('images, sounds and fonts come with it, and nothing else', async ({}, info) => {
  const root = info.outputPath('site') + '/'
  mkdirSync(root + 'x', { recursive: true })
  const svg = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>'
  for (const [name, data] of Object.entries({ 'x/a.png': photo, 'x/s.wav': chirp(1), 'x/f.woff2': font({}, 'woff2'), 'x/i.svg': svg, 'secret.png': 'TOKEN=1', '../secret.mp3': 'TOKEN=2', 'x/large.mp3': Buffer.concat([Buffer.from('ID3'), Buffer.alloc(16e6)]) })) writeFileSync(root + name, data)
  const load = loader(root + 'it.json', async (data) => data)
  const run = async (file: unknown, sounds = true) => {
    const source = Buffer.from(typeof file === 'string' ? file : JSON.stringify(file))
    const it = await whole(source, load, sounds)
    return { ...it, same: it.data === source, json: it.data === source ? undefined : JSON.parse(it.data.toString()) }
  }
  const uri = (type: string, data: Buffer | string) => `data:${type};base64,${Buffer.from(data as string).toString('base64')}`

  const all = await run({ ...parts, slots: { pic: { p: { u: 'x/', p: 'i.svg', w: 1, h: 1 } }, size: { p: { a: 0, k: 1 } } }, fonts: { list: [{ fName: 'F', fPath: 'x/f.woff2' }, { fName: 'G' }] } })
  expect(all.json.assets.map(({ u, p }: any) => [u, p])).toEqual([['', uri('image/png', photo)], ['x/', 'a.png'], [undefined, undefined], ['', uri('audio/wav', chirp(1))], ['', uri('audio/wav', chirp(1))]])
  expect(all.json.slots.pic.p.p).toBe(uri('image/svg+xml', svg))
  expect(all.json.fonts.list[0].fPath).toMatch(/^data:font\/woff2/)
  expect(all.json.fr).toBe(parts.fr)
  expect(all).toMatchObject({ silent: false, problems: [] })
  expect(all.note).toMatch(/^, files next to it [\d.]+ KB$/)

  const quiet = await run(parts, false)
  expect(quiet.json.assets.map(({ p }: any) => p?.slice(0, 14))).toEqual(['data:image/png', 'a.png', undefined, 'x/s.wav', 's.wav'])
  expect(quiet).toMatchObject({ silent: true, problems: [] })
  expect(quiet.note).toMatch(/^, files next to it /)

  // From the root of the site or another one, or in it already: that works as it is.
  for (const [u, p] of [['/x/', 'a.png'], ['https://example.com/', 'a.png'], ['', '//example.com/a.png'], ['x/', uri('image/png', photo)]]) expect(await run({ layers, assets: [{ id: 'a', u, p }] })).toMatchObject({ same: true, note: '', problems: [] })

  const lost = await run({ layers: [{ ty: 2, refId: 'a' }, { ty: 6, refId: 'b' }, { ty: 6, refId: 'c' }, { ty: 6, refId: 'd' }], assets: [['a', 'secret.png'], ['b', '../secret.mp3'], ['c', 'gone.mp3'], ['d', 'x/large.mp3']].map(([id, p]) => ({ id, p })) })
  expect(lost.same).toBe(true)
  expect(lost.problems.sort()).toEqual(['refers to ../secret.mp3, which is no sound that a build can put into it', 'refers to gone.mp3, which is not there', 'refers to secret.png, which is no image that a build can put into it', 'refers to x/large.mp3, which is larger than the 16 MB that the player takes'])

  for (const odd of ['', 'null', '7', '[1]', '{"assets":[null,3,{"id":"a","p":7}],"layers":[null,{"ty":2,"refId":"a"}],"slots":[null,{"p":null}],"fonts":{"list":{}}}', '{"assets":{},"layers":7,"slots":null,"fonts":null}']) expect(await run(odd), odd).toMatchObject({ same: true, problems: [] })
})
