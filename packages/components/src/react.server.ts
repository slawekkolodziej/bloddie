/** What server components get of `bloddie/react`. CSS needs nothing in browsers, so for that no JavaScript goes there. */
import { createElement } from 'react'
import { inside, sort } from './component.js'
import { Bloddie as Live, type BloddieProps } from './react.js'

export function Bloddie(props: BloddieProps) {
  const { src } = props
  if (typeof src === 'string' || !src?.elements) return createElement(Live, props)
  const { attributes, rest: { className, ...rest } } = sort(props)
  return createElement('bloddie-player', { ...rest, ...attributes, class: className, dangerouslySetInnerHTML: { __html: inside(src, attributes) } })
}
