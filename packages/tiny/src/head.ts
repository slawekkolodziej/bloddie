/** The words at the start of a file, see blood/flat/write.blood, and what the build has put behind it. */
export function headOf(bytes: Uint8Array<ArrayBuffer>) {
  const words = new Uint32Array(bytes.buffer, 0, 10)
  const count = words[0]!
  const [width, height, fps, first, last] = new Float32Array(bytes.buffer, 20, 5) as unknown as [number, number, number, number, number]
  /** Where the streams begin, and after them the images. */
  const streams = [40 + count * 4]
  for (let i = 1; i < 5; i++) streams.push(streams[i - 1]! + words[i]!)
  let at = streams[4]!
  /** One that nothing shows has no bytes. */
  const images = [...new Uint32Array(bytes.buffer, 40, count)].map((n) => (n ? new Blob([bytes.subarray(at, (at += n))]) : undefined))
  /** What of the player's `info` is not as usual: markers, and how the file wants to be played. */
  const more = JSON.parse(new TextDecoder().decode(bytes.subarray(at)) || '{}')
  return { width, height, fps, first, last, streams, images, more }
}
