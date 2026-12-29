import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { chirp, sounding, zip } from '../../player/test/chirp.ts'
import { whole } from '../src/beside.ts'
import { compiler } from '../src/compiler.ts'
import { start } from '../src/convert.ts'
import { entries, unpack } from '../src/images.ts'
import { optimize } from '../src/optimize.ts'
import { soundtrack } from '../src/score.ts'

/** A loop with a distinct first sample and different pitches in the two channels. */
function wave(bits: number, channels: number, float = false, extended = false) {
  const rate = 44100
  const stride = channels * bits / 8
  const header = extended ? 68 : 44
  const data = Buffer.alloc(header + rate * stride)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(header - 28, 16)
  const format = float ? 3 : 1
  data.writeUInt16LE(extended ? 65534 : format, 20)
  data.writeUInt16LE(channels, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * stride, 28)
  data.writeUInt16LE(stride, 32)
  data.writeUInt16LE(bits, 34)
  if (extended) {
    data.writeUInt16LE(22, 36)
    data.writeUInt16LE(bits, 38)
    data.writeUInt32LE(channels === 1 ? 4 : 3, 40)
    data.writeUInt32LE(format, 44)
    Buffer.from('00001000800000aa00389b71', 'hex').copy(data, 48)
  }
  data.write('data', header - 8)
  data.writeUInt32LE(data.length - header, header - 4)
  for (let i = 0; i < rate * channels; i++) {
    const x = 0.8 * Math.cos(2 * Math.PI * (i % channels ? 330 : 440) * Math.floor(i / channels) / rate)
    const at = header + i * bits / 8
    if (float) data.writeFloatLE(x, at)
    else if (bits === 8) data[at] = 128 + Math.round(128 * x)
    else data.writeIntLE(Math.round(2 ** (bits - 1) * x), at, bits / 8)
  }
  return data
}

async function clip(input: Buffer) {
  const json = Buffer.from(JSON.stringify(sounding(`data:audio/mpeg;base64,${input.toString('base64')}`)))
  const bytes = await soundtrack(start(compiler()), json, undefined)
  const score = bytes[0] === 31 ? gunzipSync(bytes) : Buffer.from(bytes)
  return score.subarray(score.readUInt32LE(12))
}

test('FLAC keeps every sample in place through decodeAudioData, including both ends of a loop', async ({ page }) => {
  for (const original of [wave(8, 1), wave(16, 2), wave(24, 2, false, true), wave(32, 1), wave(32, 2, true), wave(32, 1, true, true)]) {
    const result = await clip(original)
    expect(result.toString('ascii', 0, 4)).toBe('fLaC')
    const decoded = await page.evaluate(async pair => {
      const context = new OfflineAudioContext(2, 44100, 44100)
      const [a, b] = await Promise.all(pair.map(s => context.decodeAudioData(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer)))
      let peak = 0
      for (let i = 0; i < a!.numberOfChannels; i++) {
        const x = a!.getChannelData(i), y = b!.getChannelData(i)
        for (let j = 0; j < x.length; j++) peak = Math.max(peak, Math.abs(x[j]! - y[j]!))
      }
      return { samples: b!.length, channels: b!.numberOfChannels, start: b!.getChannelData(0).findIndex(x => x > 0.5), peak }
    }, [original, result].map(bytes => bytes.toString('base64')))
    expect(decoded).toMatchObject({ samples: 44100, channels: original[22], start: 0 })
    // Some WAV decoders divide positive 8-bit values by 127, FLAC by 128.
    expect(decoded.peak, `${original[34]} bits`).toBeLessThan(original[34] === 8 ? 1 / 128 : 0.00004)
  }
})

test('engine JSON and archive sounds use the same bytes as the compiled score', async () => {
  const input = chirp(1)
  const result = await clip(input)
  const uri = (data: Buffer) => `data:audio/flac;base64,${data.toString('base64')}`
  const json = Buffer.from(JSON.stringify(sounding(uri(input))))
  const file = await whole(json, undefined, true, compiler())
  expect(JSON.parse(file.data.toString()).assets[0].p).toBe(uri(result))
  const archive = zip({
    'manifest.json': JSON.stringify({ version: '2', animations: [{ id: 'song' }] }),
    'a/song.json': JSON.stringify(sounding('sound.mp3')),
    'u/sound.mp3': input,
  })
  const saved = new Map<string, Buffer>()
  const built = await optimize(archive, {
    attributes: { sound: true, render: 'engine' },
    put(name, data) {
      saved.set(name, Buffer.from(data))
      return name
    },
  })
  expect(built.player).toBe('engine')
  const packed = saved.get(built.src) ?? Buffer.from(built.src.split(',')[1]!, 'base64')
  expect(unpack(entries(packed).find(file => file.name === 'u/sound.mp3')!).equals(result)).toBe(true)
})

test('big-endian AIFF and little-endian WAV produce the same FLAC frames', async () => {
  const wav = wave(16, 2)
  const header = Buffer.alloc(54)
  header.write('FORM')
  header.writeUInt32BE(wav.length + 2, 4)
  header.write('AIFFCOMM', 8)
  header.writeUInt32BE(18, 16)
  header.writeUInt16BE(2, 20)
  header.writeUInt32BE(44100, 22)
  header.writeUInt16BE(16, 26)
  header.writeUInt32BE(0x400eac44, 28)
  header.write('SSND', 38)
  header.writeUInt32BE(wav.length - 36, 42)
  const aiff = Buffer.concat([header, Buffer.from(wav.subarray(44)).swap16()])
  expect((await clip(aiff)).equals(await clip(wav))).toBe(true)
})

test('invalid floats, unfamiliar subtypes and incompressible PCM keep their original bytes', async () => {
  const unusual = wave(32, 1, true)
  unusual.writeFloatLE(NaN, 44)
  const unknown = wave(16, 2, false, true)
  unknown[59] = 0
  const noise = wave(16, 1)
  let state = 1
  for (let i = 44; i < noise.length; i++) {
    state = Math.imul(state, 1664525) + 1013904223
    noise[i] = state >>> 24
  }
  for (const data of [unusual, unknown, noise]) expect((await clip(data)).equals(data)).toBe(true)
})

test('compressed clips keep all their bytes regardless of the declared type', async () => {
  const files = entries(readFileSync(new URL('../../site/src/anim/inside.lottie', import.meta.url)))
  const mp3 = unpack(files.find(file => file.name.endsWith('.mp3'))!)
  const source = Buffer.from(JSON.stringify(sounding('sound.wav')))
  const packed = await soundtrack(start(compiler()), source, () => mp3)
  const score = packed[0] === 31 ? gunzipSync(packed) : Buffer.from(packed)
  expect(score.subarray(score.readUInt32LE(12)).equals(mp3)).toBe(true)
  const flac = await clip(chirp(1))
  expect((await clip(flac)).equals(flac)).toBe(true)
})
