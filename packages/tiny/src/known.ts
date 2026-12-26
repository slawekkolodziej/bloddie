/**
 * Which compiled file to play for which file of the project. Scripts and servers only know the second: what plays an import that
 * does not say it is up to the build for browsers. films.ts has this before page.ts, which may start at once.
 */
import { BloddiePlayer } from '../../core/src/element.ts'

const films = new Map<string, string>()
const absolute = (url: string) => new URL(url, document.baseURI).href

/** `all`: a file and what is compiled of it, and so on, with a `|` in between, which no URL has. */
export function know(all: string) {
  const urls = all.split('|')
  for (let i = 0; i < urls.length; i += 2) films.set(absolute(urls[i]!), urls[i + 1]!)
  // A tag may have brought a player of its own before. build.ts takes `customElements` out.
  const { prototype } = (window.customElements.get('bloddie-player') as typeof BloddiePlayer | undefined) ?? BloddiePlayer
  const { get, set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(prototype), 'src')!
  Object.defineProperty(prototype, 'src', {
    configurable: true,
    get() {
      const src = get!.call(this)
      return (typeof src === 'string' && films.get(absolute(src))) || src
    },
    set,
  })
}

const { films: given } = globalThis.document?.querySelector<HTMLScriptElement>('script[data-films]')?.dataset ?? {}
if (given) know(given)
