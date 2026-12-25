/** In development: tells about paths that nothing would find, as the build does. */
import type { MiddlewareHandler } from 'astro'
import { AstroError } from 'astro/errors'
import { attributesOf, TAG } from '../../core/src/attributes.ts'
// @ts-expect-error made by the integration
import { base, folder } from 'virtual:bloddie/where'
import { instead } from './instead.ts'
import { lost } from './lost.ts'

export const onRequest: MiddlewareHandler = async ({ url, routePattern }, next) => {
  const response = await next()
  if (!response.headers.get('content-type')?.startsWith('text/html')) return response
  const html = await response.text()
  for (const [tag, text] of html.matchAll(TAG)) {
    const { src, 'data-astro-source-file': file, 'data-astro-source-loc': place } = attributesOf(text!)
    if (!src || !lost(src, url.pathname, base, folder)) continue
    const shown = tag.replace(/\sdata-astro-[\w-]+(="[^"]*")?/g, '')
    throw new AstroError(...instead(`${shown} in ${file ? `${file}:${place}` : routePattern}`, src))
  }
  return new Response(html, response)
}
