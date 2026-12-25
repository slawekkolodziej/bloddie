/** The words at the start of a file; see blood/flat/write.blood. */
export function headOf(bytes: Uint8Array<ArrayBuffer>) {
  const words = new Uint32Array(bytes.buffer, 0, 10)
  const count = words[0]!
  const [width, height, fps, first, last] = new Float32Array(bytes.buffer, 20, 5) as unknown as [number, number, number, number, number]
  /** How long the images are. */
  const sizes = [...new Uint32Array(bytes.buffer, 40, count)]
  /** Where the streams begin, and after them the images. */
  const streams = [40 + count * 4]
  for (let i = 1; i < 5; i++) streams.push(streams[i - 1]! + words[i]!)
  return { width, height, fps, first, last, sizes, streams, start: streams[4]! }
}
