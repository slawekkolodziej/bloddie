/**
 * For pages that have another player anyway: loads page.ts only when a .riv file comes near. See `release` for what its element has
 * until then.
 */
import type { PlayerOptions } from '../../player/src/types.ts'
import { later, release, teach, type Element, type Kind } from './teach.ts'

const { page, workerUrl, wasmUrl } = document.querySelector<HTMLScriptElement>('script[data-bloddie-gate]')!.dataset
let loading: Promise<Kind> | undefined
const load = () =>
  (loading ??= import(new URL(page!, document.baseURI).href).then(({ configure, Player }) => {
    configure({ workerUrl, wasmUrl })
    return Player as Kind
  }))

const Near = function (canvas: HTMLCanvasElement, options: PlayerOptions) {
  const it = later()
  const watcher = new IntersectionObserver(
    (all) => {
      if (!all.some(({ isIntersecting }) => isIntersecting)) return
      watcher.disconnect()
      void load().then((Player) => it.start(() => new Player(canvas, options)))
    },
    // As the player does it for its files.
    { rootMargin: options.preload ?? '300px' },
  )
  watcher.observe(canvas)
  return it.player
} as unknown as Kind

// By `window`, as build.ts takes the definitions out of what is imported.
const registry = window.customElements
void registry.whenDefined('bloddie-player').then(() => {
  teach(registry.get('bloddie-player') as unknown as Element, Near, true)
  release()
})
