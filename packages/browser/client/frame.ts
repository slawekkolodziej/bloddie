/**
 * lottie-web in a frame without an origin, since expressions in files are scripts that it runs. The page hands over one end
 * of a channel and the animation, and everything else goes through that.
 */
declare const lottie: any

type Order = { load: string; renderer: string } | { seek: number } | { play: number } | { pause: true }

const stage = document.getElementById('stage')!

addEventListener('message', ({ ports: [port] }) => {
  if (!port) return
  const say = (what: object) => port.postMessage(what)
  let animation: any
  let busy = 0
  let frames = 0
  /** Counts what lottie-web's script takes. What the browser then does with an SVG is not in it. */
  const measured = (work: () => void) => {
    const start = performance.now()
    work()
    busy += performance.now() - start
    frames++
  }
  port.onmessage = ({ data }: MessageEvent<Order>) => {
    try {
      if ('load' in data) {
        animation = lottie.loadAnimation({ container: stage, renderer: data.renderer, animationData: JSON.parse(data.load), loop: true, autoplay: false, rendererSettings: { preserveAspectRatio: 'xMidYMid meet' } })
        const render = animation.renderFrame.bind(animation)
        animation.renderFrame = () => measured(render)
        animation.addEventListener('DOMLoaded', () => say({ ready: true }))
        animation.addEventListener('data_failed', () => say({ error: 'lottie-web cannot load it' }))
        animation.addEventListener('error', (event: any) => say({ [event.type === 'configError' ? 'error' : 'warning']: `${event.nativeError?.message ?? event.type}` }))
        // Told a few times a second, for the slider.
        setInterval(() => say({ frame: animation.currentFrame, busy, frames }), 100)
      } else if ('seek' in data) animation.goToAndStop(data.seek, true)
      else if ('play' in data) {
        animation.setSpeed(data.play)
        animation.play()
      } else animation.pause()
    } catch (error) {
      say({ error: (error as Error).message })
    }
  }
  port.start()
  say({ here: true })
})
addEventListener('error', ({ message }) => console.warn(message))
