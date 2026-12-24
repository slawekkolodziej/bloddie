/**
 * `<bloddie-tiny src="file.fl" loop="false" autoplay="false">`: all of it that runs on the page's own thread.
 * It sends `ready` when its first picture is drawn.
 */
import type { Message } from './worker.ts'

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
const elements = new Map<number, BloddieTiny>()
let last = 0
const tell = (e: Element, message: Omit<Message, 'id'>, move: Transferable[] = []) => worker.postMessage({ id: (e as BloddieTiny).id_, ...message }, move)
worker.onmessage = ({ data }) => elements.get(data)?.dispatchEvent(new Event('ready'))

const sizes = new ResizeObserver((all) => {
  for (const { target, devicePixelContentBoxSize: exact, contentRect: r } of all) {
    const [box] = exact ?? []
    tell(target, {
      width: box ? box.inlineSize : Math.round(r.width * devicePixelRatio),
      height: box ? box.blockSize : Math.round(r.height * devicePixelRatio),
    })
  }
})
const sight = new IntersectionObserver((all) => {
  for (const e of all) tell(e.target, { visible: e.isIntersecting })
}, { rootMargin: '10%' })
const calm = matchMedia('(prefers-reduced-motion:reduce)')
calm.addEventListener('change', () => elements.forEach((e) => tell(e, { calm: calm.matches })))

export class BloddieTiny extends HTMLElement {
  id_ = 0
  connectedCallback() {
    elements.set((this.id_ = ++last), this)
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' })
    root.innerHTML = '<style>:host{display:block}canvas{display:block;width:100%;height:100%}</style><canvas>'
    const canvas = (root.lastChild as HTMLCanvasElement).transferControlToOffscreen()
    const not = (name: string) => this.getAttribute(name) != 'false'
    tell(this, { canvas, src: new URL(this.getAttribute('src')!, document.baseURI).href, loop: not('loop'), playing: not('autoplay'), calm: calm.matches }, [canvas])
    try {
      sizes.observe(this, { box: 'device-pixel-content-box' })
    } catch {
      // Safari
      sizes.observe(this)
    }
    sight.observe(this)
  }
  disconnectedCallback() {
    sizes.unobserve(this)
    sight.unobserve(this)
    tell(this, { gone: true })
    elements.delete(this.id_)
  }
  play() {
    tell(this, { playing: true })
  }
  pause() {
    tell(this, { playing: false })
  }
  seek(seconds: number) {
    tell(this, { seek: seconds })
  }
}
customElements.define('bloddie-tiny', BloddieTiny)
