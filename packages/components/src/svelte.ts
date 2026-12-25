import type { Component } from 'svelte'
import type { HTMLAttributes } from 'svelte/elements'
import type { MachineEvents, PlayerEvents } from '../../player/src/types.ts'
import type { BloddiePlayer, BuiltAnimation, Options } from './component.js'
// @ts-ignore It is compiled where it is used.
import Animation from './Bloddie.svelte'

export type { BloddiePlayer, BuiltAnimation }

type Acts = { [K in keyof MachineEvents as `on${K}`]?: (detail: MachineEvents[K]) => void }

/** They get what the player says, not an event. */
export interface Events extends Acts {
  onready?(info: PlayerEvents['ready']): void
  onloop?(loops: number): void
  oncomplete?(): void
  /** Costs a message per frame, but only where it is there. */
  onframe?(frame: number): void
  onerror?(error: Error): void
}

export interface BloddieProps extends Options, Events, Omit<HTMLAttributes<BloddiePlayer>, keyof Options | keyof Events | 'children'> {
  /** With `bind:`, its `<bloddie-player>`, with `play()`, `pause()` and `stop()`, and the `Player` in `player`. */
  element?: BloddiePlayer | undefined
}

/** A Lottie animation. */
export const Bloddie: Component<BloddieProps, {}, 'element'> = Animation
