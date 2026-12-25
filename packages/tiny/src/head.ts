/** Reads files of blood/flat/write.blood, with what the build has put behind their streams. */

/** The words at the start. */
export function headOf(bytes: Uint8Array) {
  const view = new Uint8Array(bytes.subarray(0, 40)).buffer
  const [count, ...lengths] = new Uint32Array(view, 0, 5) as unknown as [number, ...number[]]
  const [width, height, fps, first, last] = new Float32Array(view, 20) as unknown as [number, number, number, number, number]
  /** Where the streams begin, and where the last one ends. */
  const streams = [40 + count * 4]
  for (const n of lengths) streams.push(streams.at(-1)! + n)
  return { count, width, height, fps, first, last, streams }
}

/** What of the player's `info` is not as usual: markers, and how the file wants to be played. */
export const moreOf = (json: Uint8Array): Record<string, unknown> => JSON.parse(new TextDecoder().decode(json) || '{}')

/** Reads a file without images. */
export async function whole(stream: ReadableStream) {
  const data = new Uint8Array(await new Response(stream).arrayBuffer())
  const head = headOf(data)
  return { ...head, data, more: moreOf(data.subarray(head.streams[4])) }
}
