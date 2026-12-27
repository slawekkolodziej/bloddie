/** The worker that puts a player together: it gets the base and a patch, answers with the player, and is closed. See patched.ts. */
import { apply } from './apply.ts'

onmessage = ({ data: [base, patch] }: MessageEvent<[ArrayBuffer, ArrayBuffer]>) => {
  try {
    const { buffer } = apply(new Uint8Array(base), new Uint8Array(patch))
    postMessage(buffer, { transfer: [buffer] })
  } catch (error) {
    // In words: the page then takes the finished build, and nothing is wrong that the console had to show as an error.
    postMessage(`${error}`)
  }
}
