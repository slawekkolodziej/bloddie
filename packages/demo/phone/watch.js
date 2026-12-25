/** Notes when the worker hands a frame to the browser. */
const shown = []
const { prototype } = OffscreenCanvasRenderingContext2D
const put = prototype.putImageData
prototype.putImageData = function (...args) {
  put.apply(this, args)
  shown.push(performance.now())
}

const channel = new BroadcastChannel('probe')
// The clocks of page and worker start at different times, so every answer says what time it is here.
channel.onmessage = ({ data }) => channel.postMessage({ id: data.id, now: performance.now(), shown: data.take ? shown.splice(0) : [] })
