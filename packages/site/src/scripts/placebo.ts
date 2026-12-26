/** The control group: the same files in lottie-web, as its documentation says one uses it. Loaded only for who asks. */
import type { AnimationItem, LottiePlayer } from 'lottie-web'

const files = import.meta.glob<string>('../anim/germ-*.json', { query: '?url', import: 'default', eager: true })

export interface Placebo { items: AnimationItem[]; end(): void }

let lottie: LottiePlayer | undefined, texts: Map<string, string> | undefined

/** One next to each of `germs`, in the same place and as large, at the same speed. */
export async function give(germs: HTMLElement[]): Promise<Placebo> {
  lottie ??= (await import('lottie-web')).default
  const { loadAnimation } = lottie
  texts ??= new Map(await Promise.all([...new Set(germs.map((it) => it.dataset.kind!))].map(async (kind) => [kind, await (await fetch(files[`../anim/germ-${kind}.json`]!)).text()] as const)))
  const boxes = germs.map((germ) => {
    const box = document.createElement('div')
    box.className = 'placebo'
    box.style.cssText = germ.style.cssText
    germ.after(box)
    return box
  })
  const items = germs.map((germ, i) => {
    const item = loadAnimation({ container: boxes[i]!, renderer: 'svg', loop: true, autoplay: true, animationData: JSON.parse(texts!.get(germ.dataset.kind!)!), initialSegment: [0, 180] })
    item.setSpeed(Number(germ.getAttribute('speed')))
    return item
  })
  return { items, end: () => { items.forEach((it) => it.destroy()); boxes.forEach((it) => it.remove()) } }
}
