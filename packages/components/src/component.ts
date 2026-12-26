/** What the components for all frameworks share: which attributes and what content a `<bloddie-player>` gets. Runs on servers, too. */
import type { Attributes } from '../../core/src/elements.ts'
import { attributesFor, content, type BuiltAnimation } from '../../core/src/markup.ts'
import type { BloddiePlayer } from '../../player/src/element.ts'
import type { MachineEvents, PlayerOptions } from '../../player/src/types.ts'

export type { BloddiePlayer, BuiltAnimation }

/** The options of the player. All but `src`, `autoplay`, `preload` and `priority` change an animation while it plays. */
export interface Options extends Omit<PlayerOptions, 'src' | 'priority'> {
  /** What `import hero from './hero.json?bloddie&render=raster'` gives, or the URL of a `.json` or `.lottie`. */
  src: BuiltAnimation | string
  /** Downloads before the photos of the page. */
  priority?: boolean | 'high' | 'low'
  /** With `height` the aspect ratio, without which a URL has no place until its file is there. The size comes from CSS. */
  width?: number | string
  height?: number | string
  /** Of the first picture, as on an `<img>`. */
  loading?: 'lazy' | 'eager'
}

/** What a state machine does: `onStateMachineTransition` and so on. */
export type Acts = { [K in keyof MachineEvents as `on${Capitalize<K>}`]?: (detail: MachineEvents[K]) => void }

/** Vue has them with dashes, too. */
const OPTION = /^(autoplay|loop|speed|direction|bounce|segment|theme|fit|align|frame-?rate|offscreen|hidden-?tab|reduced-?motion|max-?pixel(s|-?ratio)|adaptive-?resolution|state-?machine|open-?urls|sound|volume|preload|priority|width|height|loading)$/i
/** Vue adds `Once`. */
const EVENT = /^on(ready|loop|complete|frame|error|stateMachine\w+)(once)?$/i
/** The event that a handler is for. */
export const typeOf = (name: string) => name[2]!.toLowerCase() + name.slice(3)

/** Sorts what a component is given. */
export function sort({ src, ...props }: Record<string, any>) {
  const given: Attributes = {}
  const handlers: Record<string, any> = {}
  const rest: Record<string, any> = {}
  for (const name in props) {
    const value = props[name]
    if (EVENT.test(name)) {
      if (value) handlers[name] = value
    } else if (!OPTION.test(name)) rest[name] = value
    // For all others `false` is not the same as nothing: a .lottie can have a wish of its own.
    else if (value != null && !(value === false && name === 'autoplay')) given[name.replace(/[A-Z]/g, '-$&').toLowerCase()] = value === true ? '' : `${value}`
  }
  if (src && typeof src !== 'string' && src.src === undefined) throw new Error('bloddie: "src" is the content of a file. Add "?bloddie" to its import')
  const attributes = src?.width ? attributesFor(src, given) : { ...(src && { src }), ...given }
  return {
    /** Another one takes another element. With CSS that is so whenever it plays differently, as no player is there to change it. */
    key: src?.elements ? src.elements.css + JSON.stringify(given) : attributes.src,
    attributes, handlers, rest,
  }
}

/** What goes into the element. It may only be written once, as the player hides the picture in it. */
export const inside = (src: any, attributes: Attributes) => (src?.width && content(src, attributes)) || room(attributes)

/** Keeps the place of an animation without a picture. */
const room = ({ width, height }: Attributes) =>
  width && height ? `<svg width="${+width}" height="${+height}" style="display:block;width:100%;height:100%;aspect-ratio:${+width}/${+height}"><style>:where(bloddie-player:not([hidden])){display:block}</style></svg>` : ''

function tell(element: any, type: string, handler: any, detail: unknown) {
  // Once is enough, also where a framework listens first and mounts later, or mounts twice.
  element.past?.delete(type)
  // Vue has lists of them.
  for (const it of [handler].flat()) it(detail)
}

/** What listens to the element for a handler, which gets the value itself. */
export const hear = (handler: any) => ({ currentTarget, type, detail }: any) => tell(currentTarget, type, handler, detail)

/** For an element that is in the page now, and listened to. */
export function mounted(element: BloddiePlayer, handlers: Record<string, any>) {
  if (element.hasAttribute('data-css')) return
  const check = () => customElements.get('bloddie-player') || console.error(`bloddie: No player for ${element.getAttribute('src')}. For a URL, add import 'bloddie/element'. Import a file in code that runs in the browser.`)
  // Another script of the page may bring it, and none of those comes later.
  document.readyState === 'complete' ? check() : addEventListener('load', check)
  // Where a server wrote the page, the animation did not wait for the framework.
  for (const [type, detail] of element.past ?? [])
    for (const name in handlers) if (typeOf(name).startsWith(type)) tell(element, type, handlers[name], detail)
}
