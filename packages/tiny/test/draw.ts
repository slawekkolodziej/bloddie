/** Draws single frames as the worker does, for the tools that compare and measure. */
import { Cmd } from '../../player/src/protocol.ts'
import { Animation } from '../../player/src/worker/animation.ts'
import { Engine } from '../../player/src/worker/engine.ts'

export { instantiate } from '../../player/src/worker/load.ts'

/** `packed`: a file as the plugin makes it. */
export async function open(exports: any, packed: Uint8Array, canvas: OffscreenCanvas) {
  const { width, height } = canvas
  const engine = new Engine(exports) as any
  const load = engine.load.bind(engine)
  let film: { until?: number }
  engine.load = async (data: Uint8Array) => (film = await load(data))
  const animation = new Animation(1, { canvas, context: undefined }, packed, {}, () => {})
  await animation.open(engine, animation.bytes(), () => true)
  // Nothing here waits for a frame, so all images have to be there.
  while (film!.until! < Infinity) await new Promise((done) => setTimeout(done, 5))
  animation.resize(width, height, 1)
  return (frame: number) => {
    animation.command(Cmd.Seek, frame)
    animation.draw()
  }
}
