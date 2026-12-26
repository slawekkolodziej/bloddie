/** What becomes of the images in animations. Needs no browser: that all of them show what comes of it is in adapters.spec.ts. */
import { expect, test } from '@playwright/test'
import { readdirSync } from 'node:fs'
import sharp from 'sharp'
import { convert } from '../src/apart.ts'
import { shrinker } from '../src/disk.ts'
import { archive, entries, packed, unpack } from '../src/images.ts'
import { headOf, moreOf } from '../../tiny/src/head.ts'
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
  const { slim } = shrinker(80, { cache: info.outputPath('cache') })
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
  const { slim } = shrinker(80, { cache: info.outputPath('cache') })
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
  // Damaged ones, whatever their codecs do then.
  const jpeg = await sharp(photo).jpeg({ quality: 95 }).toBuffer()
  const scan = jpeg.indexOf(Buffer.from([0xff, 0xda]))
  for (const damaged of [photo.subarray(0, 60), photo.subarray(0, photo.length / 2)]) await same('png', Buffer.concat([damaged, Buffer.alloc(300)]))
  for (const damaged of [jpeg.subarray(0, 60), jpeg.subarray(0, scan)]) await same('jpeg', Buffer.concat([damaged, Buffer.alloc(300)]))
  await same('jpeg', await sharp(photo).withIccProfile('p3').jpeg({ quality: 95 }).toBuffer())
  // What says that it is as usual is not in the way.
  const usual = [having(photo, 'cICP', [1, 13, 0, 1]), await sharp(photo).withIccProfile('srgb').png().toBuffer(), await sharp(photo).withIccProfile('srgb').withMetadata({ orientation: 1 }).jpeg({ quality: 95 }).toBuffer()]
  for (const [i, data] of usual.entries()) expect((await slim(file(['png', data]))).sizes.after, `${i}`).toBeLessThan(data.length * 0.6)
})

test('an archive stays one, and the player finds the images in it', async ({}, info) => {
  const { slim } = shrinker(80, { cache: info.outputPath('cache') })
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

test('those in a first picture are rough and no larger than they show, whatever the original is', async ({}, info) => {
  const cache = info.outputPath('cache')
  const { rough } = shrinker(80, { cache })
  const picture = (...uris: string[]) => `<svg>${uris.map((uri, i) => `<image href="${uri}" width="300.0" height="300.0" transform="matrix(${i ? '0-2 2' : '4 0 0'} 4 0 0)"/>`).join('')}</svg>`
  const uri = (type: string, data: Buffer) => `data:image/${type};base64,${data.toString('base64')}`
  const all = [uri('png', photo), uri('jpeg', await sharp(photo).jpeg({ quality: 95 }).toBuffer()), uri('webp', await sharp(photo).webp().toBuffer()), uri('webp', await sharp(photo).joinChannel(await sharp({ create: { width: 300, height: 300, channels: 3, background: '#808080' } }).extractChannel(0).png().toBuffer()).webp({ lossless: true }).toBuffer())]
  const made = [...(await rough(picture(...all))).matchAll(/data:image\/(\w+);base64,([^"]*)/g)].map(([, type, data]) => ({ type, data: Buffer.from(data!, 'base64') }))
  expect(await Promise.all(made.map(async ({ data }) => (await sharp(data).metadata()).width))).toEqual([96, 48, 48, 48])
  for (const { data } of made) expect(data.length).toBeLessThan(1500)
  const mean = async (data: Buffer) => (await sharp(data).stats()).channels.map(({ mean }) => mean)
  const [before, after] = [await mean(photo), await mean(made[3]!.data)]
  after.forEach((it, i) => expect(Math.abs(it - (i === 3 ? 128 : before[i]!)), `${i}`).toBeLessThan(4))
  // One that is there twice counts at its largest.
  expect(await rough(picture(all[0]!, all[0]!))).toContain(made[0]!.data.toString('base64'))
  // What cannot be read stays, and so do all for whoever wants no other ones.
  const odd = picture(uri('gif', photo), 'data:image/svg+xml,%3Csvg/>', uri('png', photo.subarray(0, 200)))
  expect(await rough(odd)).toContain('data:image/svg+xml,%3Csvg/>')
  for (const setting of ['lossless', false] as const) expect(await shrinker(setting, { cache }).rough(picture(...all))).toBe(picture(...all))
})

test('there can be more of them than threads', async ({}, info) => {
  const { shrink } = shrinker(80, { cache: info.outputPath('cache') })
  const all = await Promise.all(Array.from({ length: 40 }, (_, i) => drawn(`<circle cx="${i * 5}" cy="150" r="70" fill="#07f"/>`).png({ compressionLevel: 0 }).toBuffer()))
  // One in between that says it is an image, but breaks off.
  all.splice(20, 0, Buffer.concat([photo.subarray(0, 60), Buffer.alloc(300)]))
  const made = await Promise.all(all.map((image) => shrink(image)))
  for (const [i, image] of all.entries()) {
    if (i === 20) expect(made[i]).toBe(image)
    else expect((await pixels(made[i]!)).equals(await pixels(image)), `${i}`).toBe(true)
  }
  expect(new Set(made.map((image) => image.toString('latin1'))).size).toBe(41)
})

test('one with very many pixels keeps its size, and one with even more stays', async ({}, info) => {
  const { shrink } = shrinker(80, { cache: info.outputPath('cache') })
  const large = (width: number) => sharp(photo).resize(width, 3000, { fit: 'fill' }).jpeg({ quality: 95 }).toBuffer()
  const eleven = await large(3700)
  const made = await shrink(eleven)
  expect(made.length).toBeLessThan(eleven.length / 2)
  expect(await sharp(made).metadata()).toMatchObject({ width: 3700, height: 3000 })
  // How colors are stored, in the settings of AV1.
  const halved = (data: Buffer) => (data[data.indexOf('av1C') + 6]! & 12) === 12
  expect(halved(made)).toBe(true)
  expect(halved(await shrink(await sharp(photo).jpeg({ quality: 95 }).toBuffer()))).toBe(false)
  const thirty = await large(10000)
  expect(await shrink(thirty)).toBe(thirty)
})

test('later builds take what an earlier one has made, and other settings make their own', async ({}, info) => {
  const cache = info.outputPath('cache')
  const source = file(['png', photo])
  const first = (await shrinker(80, { cache }).slim(source)).source
  expect(readdirSync(cache)).toHaveLength(1)
  const began = performance.now()
  expect((await shrinker(80, { cache }).slim(source)).source.equals(first)).toBe(true)
  expect(performance.now() - began).toBeLessThan(100)
  // Without it, the same comes out again.
  expect((await shrinker(80, { cache: info.outputPath('other') }).slim(source)).source.equals(first)).toBe(true)
  const [{ data: exact, type }] = imagesOf((await shrinker('lossless', { cache }).slim(source)).source)
  expect(type).toBe('webp')
  expect((await pixels(exact)).equals(await pixels(photo))).toBe(true)
  expect(imagesOf((await shrinker(40, { cache }).slim(source)).source)[0].data.length).toBeLessThan(imagesOf(first)[0].data.length)
  expect(readdirSync(cache)).toHaveLength(3)
  expect((await shrinker(false, { cache }).slim(source)).source).toBe(source)
  // A JPEG has lost something already, and would only get larger.
  const jpeg = file(['jpeg', await sharp(photo).jpeg({ quality: 95 }).toBuffer()])
  expect((await shrinker('lossless', { cache }).slim(jpeg)).source).toBe(jpeg)
})

test('an effect on the colors of an image makes another image, which is the only one if it can be', async ({}, info) => {
  const { paint, shrink } = shrinker(80, { cache: info.outputPath('cache') })
  let painter = paint
  const tint = (dark: number[], light: number[]) => ({ ty: 20, ef: [dark, light, 100].map((k) => ({ v: { a: 0, k } })) })
  const compiled = async (data: Buffer, type: string, ...tints: object[]) => {
    const it = JSON.parse(file([type, data]).toString())
    it.layers = tints.map((ef, i) => ({ ...it.layers[0], ind: i + 1, ef: [ef], ks: { s: { a: 0, k: [50, 50] }, p: { a: 0, k: [i * 150, 0] } } }))
    const { film, filmProblem } = await convert(Buffer.from(JSON.stringify(it)), { film: true, paint: painter })
    if (filmProblem) return filmProblem
    const bytes = Uint8Array.from(film!.data)
    const { streams, words } = headOf(bytes)
    let at = streams[4]! + words[10]!
    return (moreOf(bytes.subarray(streams[4], at)).images as [number, number, number][]).map(([, , size]) => Buffer.from(bytes.subarray(at, (at += size))))
  }
  const red = tint([255, 0, 0].map((c) => c / 255), [1, 1, 1])
  // The flat one has clear places, and an orange that is half clear.
  const [one, none] = (await compiled(flat, 'png', red)) as Buffer[]
  expect(none).toBeUndefined()
  const now = await pixels(one!)
  const before = await pixels(flat)
  const at = (x: number, y: number) => [...now.subarray((y * 300 + x) * 4, (y * 300 + x) * 4 + 4)]
  const light = Math.round(255 * (0.7152 * (0x77 / 255) + 0.0722))
  for (const [i, value] of [255, light, light, 255].entries()) expect(Math.abs(at(50, 50)[i]! - value)).toBeLessThanOrEqual(1)
  expect(at(150, 200)[3]).toBe(before[(200 * 300 + 150) * 4 + 3])
  expect(at(5, 5)[3]).toBe(0)
  // It is made of the original, not of what a build has made of that.
  const slim = await shrink(photo)
  expect(slim.length).toBeLessThan(photo.length)
  expect(((await compiled(slim, 'avif', red)) as Buffer[])[0]!.equals((await compiled(photo, 'png', red))[0] as Buffer)).toBe(true)
  // Two are fine if they are small, but with large ones the engine is less to load.
  expect(await compiled(flat, 'png', red, tint([0, 0, 0], [0, 1, 0]))).toHaveLength(2)
  expect(await compiled(await sharp(flat).webp().toBuffer(), 'webp', red)).toMatch(/only browsers can read/)
  painter = shrinker('lossless', { cache: info.outputPath('cache') }).paint
  expect(await compiled(photo, 'png', red, tint([0, 0, 0], [0, 1, 0]))).toMatch(/several colors/)
})
