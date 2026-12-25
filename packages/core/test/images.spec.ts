/** What becomes of the images in animations. Needs no browser: that all of them show what comes of it is in adapters.spec.ts. */
import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import sharp from 'sharp'
import { convert } from '../src/convert.ts'
import { archive, entries, packed, shrinker, unpack } from '../src/images.ts'
import { photo } from './adapters.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'needs no browser')

const drawn = (inside: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">${inside}</svg>`))
const flat = await drawn('<rect x="20" y="20" width="200" height="99" fill="#07f"/><circle cx="150" cy="200" r="70" fill="#fa0" fill-opacity=".5"/>').png({ compressionLevel: 0 }).toBuffer()
const file = (...images: [type: string, data: Buffer][]) => {
  const layers = images.map((_, i) => ({ ty: 2, ind: i + 1, ip: 0, op: 60, st: 0, refId: `${i}`, ks: {} }))
  return Buffer.from(JSON.stringify({ v: '5.9.0', nm: 'żółw', fr: 60, ip: 0, op: 60, w: 300, h: 300, layers, assets: images.map(([type, data], i) => ({ id: `${i}`, w: 300, h: 300, u: '', e: 1, p: `data:image/${type};base64,${data.toString('base64')}` })) }))
}
const imagesOf = (source: Buffer) => JSON.parse(source.toString()).assets.map(({ p }: { p: string }) => ({ type: /^data:image\/(\w+)/.exec(p)![1], data: Buffer.from(p.slice(p.indexOf(',') + 1), 'base64') }))
/** With another chunk after the first. */
const having = (png: Buffer, type: string, data: number[]) => Buffer.concat([png.subarray(0, 33), Buffer.from([0, 0, 0, data.length]), Buffer.from(type), Buffer.from(data), Buffer.alloc(4), png.subarray(33)])
const pixels = (data: Buffer) => sharp(data).ensureAlpha().raw().toBuffer()

test('flat ones lose nothing, soft ones hardly anything, and the rest of the file stays as it is', async ({}, info) => {
  const { slim } = shrinker(75, { root: '/', cache: info.outputPath('cache') })
  const webp = await sharp(photo).webp().toBuffer()
  const source = file(['png', flat], ['png', photo], ['webp', webp], ['png', photo], ['jpeg', await sharp(photo).jpeg({ quality: 95 }).toBuffer()])
  const { source: made, sizes } = await slim(source)
  const [one, two, three, four, five] = imagesOf(made)
  expect([one, two, three, four, five].map(({ type }) => type)).toEqual(['webp', 'avif', 'webp', 'avif', 'avif'])
  expect((await pixels(one.data)).equals(await pixels(flat))).toBe(true)
  expect(two.data.length).toBeLessThan(photo.length / 3)
  expect(three.data.equals(webp)).toBe(true)
  expect(four.data.equals(two.data)).toBe(true)
  const { channels } = await sharp(await sharp(photo).composite([{ input: await sharp(two.data).png().toBuffer(), blend: 'difference' }]).removeAlpha().png().toBuffer()).stats()
  for (const { mean } of channels) expect(mean).toBeLessThan(4)
  const without = (text: Buffer) => text.toString().replace(/"data:[^"]*"/g, '')
  expect(without(made)).toBe(without(source))
  expect(sizes.after).toBeLessThan(sizes.before / 3)
  // Done is done.
  expect((await slim(made)).source.equals(made)).toBe(true)
})

test('those that move, have other colors, or gain nothing stay as they are', async ({}, info) => {
  const { slim } = shrinker(75, { root: '/', cache: info.outputPath('cache') })
  const same = async (type: string, data: Buffer) => {
    const source = file([type, data])
    expect((await slim(source)).source).toBe(source)
  }
  await same('png', having(photo, 'acTL', [0, 0, 0, 2, 0, 0, 0, 0]))
  await same('png', having(photo, 'gAMA', [0, 1, 134, 160]))
  await same('png', having(photo, 'cICP', [9, 16, 0, 1]))
  await same('png', await sharp(photo).withIccProfile('p3').png().toBuffer())
  await same('png', await sharp(photo).toColourspace('rgb16').png().toBuffer())
  await same('jpeg', await sharp(photo).toColourspace('cmyk').jpeg().toBuffer())
  await same('jpeg', await sharp(photo).withMetadata({ orientation: 6 }).jpeg({ quality: 95 }).toBuffer())
  await same('jpeg', await sharp(photo).jpeg({ quality: 10 }).toBuffer())
  await same('png', Buffer.concat([photo.subarray(0, 60), Buffer.alloc(300)]))
  const ours = file(['png', having(photo, 'cICP', [1, 13, 0, 1])])
  expect((await slim(ours)).source).not.toBe(ours)
})

test('an archive stays one, and the player finds the images in it', async ({}, info) => {
  const { slim } = shrinker(75, { root: '/', cache: info.outputPath('cache') })
  const json = file(['png', flat]).toString().replace(/"p":"[^"]*"/, '"p":"photo.png","e":0')
  const entry = (name: string, data: string | Buffer) => ({ name, flags: 0, time: 0, ...packed(Buffer.from(data as string)) })
  const both = json.replace('"assets":[', `"assets":[${JSON.stringify(JSON.parse(file(['png', flat]).toString()).assets[0]).replace('"id":"0"', '"id":"1"')},`)
  const source = archive([entry('manifest.json', '{"version":"2","animations":[{"id":"a"}]}'), entry('a/a.json', both), entry('i/photo.png', photo)])
  const { source: made, sizes } = await slim(source)
  expect(made.length).toBeLessThan(source.length / 2)
  expect(sizes.before).toBe(flat.length + photo.length)
  const [manifest, a, image] = entries(made)
  expect([manifest!.name, a!.name, image!.name]).toEqual(['manifest.json', 'a/a.json', 'i/photo.png'])
  expect(imagesOf(Buffer.from(unpack(a!).toString().replace('"p":"photo.png"', '"p":"data:image/none;base64,"')))[0].type).toBe('webp')
  expect(unpack(image!).toString('latin1', 4, 12)).toBe('ftypavif')
  // Read by blood/parse, with the image in what it makes.
  const { film } = await convert(made, { film: true })
  expect(Buffer.from(film!.data).includes(unpack(image!))).toBe(true)
  const damaged = source.subarray(0, 200)
  await expect(slim(damaged)).rejects.toThrow()
})

test('later builds take what an earlier one has made, and other settings make their own', async ({}, info) => {
  const cache = info.outputPath('cache')
  const source = file(['png', photo])
  const first = (await shrinker(75, { root: '/', cache }).slim(source)).source
  expect(readdirSync(cache)).toHaveLength(1)
  const began = performance.now()
  expect((await shrinker(75, { root: '/', cache }).slim(source)).source.equals(first)).toBe(true)
  expect(performance.now() - began).toBeLessThan(100)
  const [{ data: exact, type }] = imagesOf((await shrinker('lossless', { root: '/', cache }).slim(source)).source)
  expect(type).toBe('webp')
  expect((await pixels(exact)).equals(await pixels(photo))).toBe(true)
  expect(imagesOf((await shrinker(40, { root: '/', cache }).slim(source)).source)[0].data.length).toBeLessThan(imagesOf(first)[0].data.length)
  expect(readdirSync(cache)).toHaveLength(3)
  expect((await shrinker(false, { root: '/', cache }).slim(source)).source).toBe(source)
})

test('without sharp images stay, and it is known how many bytes that takes', async ({}, info) => {
  const { slim, missed } = shrinker(75, { root: '/', cache: info.outputPath('cache') }, async () => undefined)
  const source = file(['png', photo], ['png', photo])
  expect((await slim(source)).source).toBe(source)
  expect(missed()).toBe(photo.length)
})
