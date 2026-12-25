/** What the compiler has to know about the built components; `pnpm types` runs it. */
import type { BuiltAnimation } from '@bloddie/vite/markup'
import { createElement, createRef, type ComponentPropsWithRef } from 'react'
import { Bloddie as ForReact, type BloddiePlayer } from 'bloddie/react'
import { Bloddie as ForSvelte } from 'bloddie/svelte'
import { Bloddie as ForVue } from 'bloddie/vue'
import type { ComponentProps } from 'svelte'

declare const hero: BuiltAnimation
const ref = createRef<BloddiePlayer>()

type Props = ComponentPropsWithRef<typeof ForReact>
createElement(ForReact, { src: hero } satisfies Props)
export const good: Props = { src: hero, autoplay: true, sound: true, volume: 0.5, loop: 3, segment: [1, 2], ref, className: 'big', onReady: ({ duration }) => duration.toFixed(), onError: ({ message }) => message, onClick: ({ clientX }) => clientX }
ref.current?.player?.seek(3)
// @ts-expect-error
export const bad: Props = { src: hero, fit: 'wrong' }
// @ts-expect-error
export const none: Props = { autoplay: true }

declare const instance: InstanceType<typeof ForVue>
instance.player?.seek(3)
new ForVue({ src: '/a.json', loop: true, onFrame: (frame) => frame.toFixed(), class: 'big', style: { width: '1px' }, onClick: ({ clientX }) => clientX })
// @ts-expect-error
new ForVue({ src: '/a.json', speed: 'fast' })

export const props: ComponentProps<typeof ForSvelte> = { src: hero, autoplay: true, onloop: (loops) => loops.toFixed(), class: 'big', onclick: ({ clientX }) => clientX }
// @ts-expect-error
export const wrong: ComponentProps<typeof ForSvelte> = { src: hero, direction: 2 }
