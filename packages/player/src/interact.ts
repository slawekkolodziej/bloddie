import type { Clicked, Told } from './protocol.ts'

/** In the order the engine has for them. */
const kinds = ['pointerdown', 'pointerup', 'pointermove', 'pointerenter', 'pointerleave', 'click'] as const

/** A state machine's hands and ears: what it cannot do from the worker. Loaded only once an animation has one that needs this. */
export function serve(port: MessagePort, canvas?: HTMLCanvasElement) {
  // The animation can be gone by now.
  if (!canvas) return port.close()
  const { style } = canvas
  const { background } = style
  const stop = new AbortController()
  port.onmessage = ({ data }: MessageEvent<Told | null>) => {
    if (!data) {
      stop.abort()
      style.background = background
      return port.close()
    }
    if (data.cues) {
      kinds.forEach((kind, i) => {
        if (!(data.cues! & (1 << i))) return
        const send = ({ offsetX, offsetY }: MouseEvent) => port.postMessage([i, offsetX / canvas.clientWidth, offsetY / canvas.clientHeight] satisfies Clicked)
        canvas.addEventListener(kind, send, { signal: stop.signal, passive: true })
      })
    }
    if (data.background !== undefined) style.background = data.background || background
    if (data.url) open(data)
  }
}

function open({ url, target, allowed }: Told) {
  let why = 'the option `openUrls` does not allow it'
  try {
    const { href, protocol, host } = new URL(url!, document.baseURI)
    // Not every `true` is one: an attribute in a page that others write is not either.
    if (!/^https?:$/.test(protocol)) why = 'it is not a web page'
    else if (allowed === true || (Array.isArray(allowed) && allowed.includes(host))) {
      // The user has to have done something just now. A machine can also come here by itself.
      if (navigator.userActivation?.isActive) return void window.open(href, target || '_self', /^_(self|top|parent)$/.test(target || '_self') ? '' : 'noopener')
      why = 'nobody clicked'
    }
  } catch {
    why = 'it is not a URL'
  }
  console.warn(`bloddie: ${url} was not opened: ${why}`)
}
