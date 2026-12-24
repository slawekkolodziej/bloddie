import { expect, file, test } from './helpers.ts'

test('plays and shows frames', async ({ stand }) => {
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true })
  expect(await stand.waitFor('ready')).toMatchObject({ width: 100, frameRate: 60, duration: 1 })
  await expect.poll(() => stand.pixel()).toEqual([expect.any(Number), 100, 200, 255])
  const first = await stand.frame()
  await expect.poll(() => stand.frame()).not.toBe(first)
})
