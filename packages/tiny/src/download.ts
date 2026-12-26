/** Stands in for the player's download.ts in pages with compiled animations, which are played while they arrive. */
export { compile, get, insist } from '../../player/src/download.ts'

/** What the worker gets of an animation: a stream, or all at once from browsers that cannot send it one, like Safari before version 27. */
export async function content(response: Response): Promise<ReadableStream | ArrayBuffer> {
  try {
    const probe = new ReadableStream()
    structuredClone(probe, { transfer: [probe] })
    return response.body!
  } catch {
    return response.arrayBuffer()
  }
}
