/** Only bloddie/riv needs to locate the recordings itself. */
import type { choose } from './translate.ts'
export { follow } from '../../player/src/worker/score.ts'

export function recordings({ x, h, warnings, output }: Awaited<ReturnType<typeof choose>>, source: Uint8Array) {
  const length = x.rc_sound(h)
  if (length <= 0) return
  const words = new Uint32Array(output().slice().buffer)
  const files = Array.from({ length: words[0]! }, (_, i) => {
    const start = words[3 + i * 4]!
    return source.subarray(start, start + words[4 + i * 4]!)
  })
  if (files.some(file => !file.length)) warnings.push('a sound is missing or too large and was skipped')
  return { plan: words.buffer, files }
}
