import { createStaticVNode, defineComponent, h, onMounted, shallowRef, type DefineSetupFnComponent, type HTMLAttributes, type PublicProps } from 'vue'
import type { Player } from '../../player/src/player.ts'
import type { PlayerEvents } from '../../player/src/types.ts'
import { inside, mounted, sort, typeOf, type Acts, type BloddiePlayer, type BuiltAnimation, type Options } from './component.js'
import './engine.js'

export type { BloddiePlayer, BuiltAnimation }

/** `@ready`, `@loop` and so on. They get what the player says, not an event. */
export interface Events extends Acts {
  onReady?(info: PlayerEvents['ready']): void
  onLoop?(loops: number): void
  onComplete?(): void
  /** Costs a message per frame, but only where it is there. */
  onFrame?(frame: number): void
  onError?(error: Error): void
}

export interface BloddieProps extends Options, Events, Omit<HTMLAttributes, keyof Options | keyof Events | 'innerHTML'> {}

const tell = (handlers: any) => (...details: unknown[]) => [handlers].flat().forEach((handler) => handler(...details))

/** A Lottie animation. A template ref has the `Player` in `player`, and the `<bloddie-player>` in `$el`. */
export const Bloddie = defineComponent(
  (_, { attrs, expose }) => {
    const element = shallowRef<BloddiePlayer>()
    let known: { key?: string | undefined; content: ReturnType<typeof createStaticVNode>[] } | undefined
    expose({
      get player() {
        return element.value?.player
      },
    })
    onMounted(() => mounted(element.value!, attrs.onReady ? tell(attrs.onReady) : undefined))
    return () => {
      const { src } = attrs as { src?: BuiltAnimation }
      const { key, attributes, handlers, rest } = sort(attrs)
      if (known?.key !== key || !known) {
        const html = inside(src, attributes)
        // As something that never changes, Vue leaves it alone when it takes over the page of a server.
        known = { key, content: html ? [createStaticVNode(html, src?.elements ? 2 : 1)] : [] }
      }
      for (const name in handlers) {
        const told = tell(handlers[name])
        delete handlers[name]
        // Without the colon Vue would write names of several words with dashes.
        handlers[`on:${typeOf(name)}`] = (event: CustomEvent) => told(event.detail)
      }
      return h('bloddie-player', { ...rest, ...attributes, ...handlers, key, ref: element }, known.content)
    }
  },
  { name: 'Bloddie', inheritAttrs: false },
) as unknown as new (props: BloddieProps & PublicProps) => InstanceType<DefineSetupFnComponent<BloddieProps>> & { readonly player: Player | undefined }
