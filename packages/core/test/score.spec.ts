/** Compare the compiler's notes to the actual wasm player, before either reaches Web Audio. */
import { expect, test } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { compiler } from '../src/compiler.ts'
import { start } from '../src/convert.ts'
import { soundtrack } from '../src/score.ts'
import { chirp, sounding } from '../../player/test/chirp.ts'
import type { Exports } from '../../player/src/worker/engine.ts'

test.skip(({ browserName }) => browserName !== 'chromium', 'runs without a browser')

const scoreOf = async (data: Uint8Array, load?: (path: string) => Uint8Array) => {
  const bytes = await soundtrack(start(compiler()), data, load)
  return bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : Buffer.from(bytes)
}

test('the compiled score has the engine’s frame rate, joins, timing, offsets, rates and gains', async () => {
  const whole = new WebAssembly.Module(readFileSync(new URL('../../player/dist/engine.whole.wasm', import.meta.url)))
  const folder = new URL('../../site/src/anim/', import.meta.url)
  const archives = readdirSync(folder).filter((name) => name.endsWith('.lottie'))
  expect(archives.length).toBeGreaterThan(0)
  for (const name of archives) {
    const data = readFileSync(new URL(name, folder))
    const x = new WebAssembly.Instance(whole).exports as unknown as Exports
    const handle = x.bl_engine_new()
    x.bl_have(handle, -1)
    const ask = (bytes: Uint8Array) => {
      const input = x.blood_alloc(bytes.length, 16)
      new Uint8Array(x.memory.buffer).set(bytes, input)
      const size = x.bl_sound(handle, input, bytes.length, input, 0, input, 0)
      expect(size, name).toBeGreaterThanOrEqual(12)
      const words = Math.ceil(size / 4)
      const out = x.blood_alloc(words * 4, 16)
      expect(x.bl_sound(handle, input, bytes.length, input, 0, out, words)).toBe(size)
      return Buffer.from(new Uint8Array(x.memory.buffer, out, size))
    }
    const before = ask(ask(data))
    const after = await scoreOf(data)
    const at = 12 + before.readUInt32LE() * 16
    expect(after.subarray(0, 12).equals(before.subarray(0, 12)), name).toBe(true)
    expect(after.subarray(at, before.length).equals(before.subarray(at)), name).toBe(true)
  }
})

test('a repeated sound is kept once and an unrelated file never goes into the score', async () => {
  const song = sounding('one.wav', {}, { refId: 'b', st: 30 })
  const data = Buffer.from(JSON.stringify({ ...song, assets: [...song.assets, { id: 'b', p: 'two.wav' }] }))
  const clip = chirp(1)
  const score = await scoreOf(data, () => clip)
  expect(score.readUInt32LE()).toBe(2)
  const at = score.readUInt32LE(12)
  expect(score.readUInt32LE(28)).toBe(at)
  expect(score.toString('ascii', at, at + 4)).toBe('fLaC')
  expect(score.length).toBe(at + score.readUInt32LE(16))
  await expect(scoreOf(data, () => Buffer.from('not an audio file'))).rejects.toThrow('cannot read')
})
