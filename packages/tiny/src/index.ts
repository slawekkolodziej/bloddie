/** `<bloddie-tiny src="file.fl" loop="false">`: all of it that runs on the page's own thread. */
import type { Message } from './worker.ts'

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
const ids = new WeakMap<Element, number>()
let last = 0
const tell = (e: Element, message: Omit<Message, 'id'>, move: Transferable[] = []) => worker.postMessage({ id: ids.get(e), ...message }, move)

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

export class BloddieTiny extends HTMLElement {
  connectedCallback() {
    if (!ids.has(this)) {
      ids.set(this, ++last)
      const root = this.attachShadow({ mode: 'open' })
      root.innerHTML = '<style>:host{display:block}canvas{display:block;width:100%;height:100%}</style><canvas>'
      const canvas = (root.lastChild as HTMLCanvasElement).transferControlToOffscreen()
      tell(this, { canvas, src: new URL(this.getAttribute('src')!, document.baseURI).href, loop: this.getAttribute('loop') != 'false', playing: this.getAttribute('autoplay') != 'false', calm: calm.matches }, [canvas])
      calm.addEventListener('change', () => tell(this, { calm: calm.matches }))
    }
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
    tell(this, { visible: false })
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
