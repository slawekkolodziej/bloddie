import { createElement, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type HTMLAttributes, type Ref } from 'react'
import type { PlayerEvents } from '../../player/src/types.ts'
import { inside, mounted, sort, type BloddiePlayer, type BuiltAnimation, type Options } from './component.js'
import './engine.js'

export type { BloddiePlayer, BuiltAnimation }

/** They get what the player says, not an event. */
export interface Events {
  onReady?(info: PlayerEvents['ready']): void
  onLoop?(loops: number): void
  onComplete?(): void
  /** Costs a message per frame, but only where it is there. */
  onFrame?(frame: number): void
  onError?(error: Error): void
}

export type BloddieProps = Options & Events & Omit<HTMLAttributes<BloddiePlayer>, keyof Options | keyof Events | 'children' | 'dangerouslySetInnerHTML'> & { [data: `data-${string}`]: unknown }

/** React 18 warns about the other one on servers. */
const useAttached = globalThis.document ? useLayoutEffect : useEffect

type Sorted = Omit<ReturnType<typeof sort>, 'key'>

function Animation({ src, attributes, handlers, rest: { className, ...rest }, to }: Sorted & { src: BuiltAnimation | string; to: Ref<BloddiePlayer> }) {
  const element = useRef<BloddiePlayer>(null)
  // The first one stays: another would show the picture again that the player has hidden.
  const [html] = useState(() => ({ __html: inside(src, attributes) }))
  const heard = useRef(handlers)
  // Not in an effect, which would run on every render.
  heard.current = handlers
  const names = Object.keys(handlers).join()

  useImperativeHandle(to, () => element.current!, [])
  // React itself does not listen to an element that comes from a server.
  useAttached(() => {
    if (!names) return
    const it = element.current!
    const stops = names.split(',').map((name) => {
      const type = name.slice(2).toLowerCase()
      const tell = (event: Event) => heard.current[name]?.((event as CustomEvent).detail)
      it.addEventListener(type, tell)
      return () => it.removeEventListener(type, tell)
    })
    return () => stops.forEach((stop) => stop())
  }, [names])
  useAttached(() => mounted(element.current!, heard.current.onReady), [])
  // In development React would complain about the hidden picture.
  return createElement('bloddie-player', { ...rest, ...attributes, class: className, ref: element, dangerouslySetInnerHTML: html, suppressHydrationWarning: true })
}

/** A Lottie animation. `ref` is its `<bloddie-player>`, with `play()`, `pause()` and `stop()`, and the `Player` in `player`. */
export const Bloddie = forwardRef<BloddiePlayer, BloddieProps>(function Bloddie(props, to) {
  const { key, ...sorted } = sort(props)
  return createElement(Animation, { key, src: props.src, ...sorted, to })
})
