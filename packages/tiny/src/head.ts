/** What the build has put behind the streams of a file: markers, how it wants to be played, and where its images are. */
export const moreOf = (json: Uint8Array) => JSON.parse(new TextDecoder().decode(json) || '{}')

/** The words at the start of a file, see blood/flat/write.blood. */
export function headOf(bytes: Uint8Array<ArrayBuffer>) {
  const words = new Uint32Array(bytes.buffer, 0, 11)
  const [width, height, fps, first, last] = new Float32Array(bytes.buffer, 20, 5) as unknown as [number, number, number, number, number]
  /** Where the streams begin, and where the last one ends. */
  const streams = [40 + words[0]! * 4]
  for (let i = 1; i < 5; i++) streams.push(streams[i - 1]! + words[i]!)
  return { width, height, fps, first, last, streams, words }
}
