/**
 * Which compiled file to play for which file of the project. Scripts and servers only know the second: what plays an import that
 * does not say it is up to the build for browsers. films.ts has this before page.ts, which may start at once.
 */
import type { PlayerOptions } from '../../player/src/types.ts'
import { BloddiePlayer } from '../../core/src/element.ts'

const films = new Map<string, string>()
const absolute = (url: string) => new URL(url, document.baseURI).href

/** The same player, which looks its file up. */
const knowing = (Player: typeof BloddiePlayer.Player) =>
  function (canvas: HTMLCanvasElement, options: PlayerOptions) {
    const { src } = options
    const film = typeof src === 'string' && films.get(absolute(src))
    return new Player(canvas, film ? { ...options, src: film } : options)
  } as unknown as typeof BloddiePlayer.Player

/** `all`: a file and what is compiled of it, and so on, with a `|` in between, which no URL has. */
export function know(all: string) {
  const urls = all.split('|')
  for (let i = 0; i < urls.length; i += 2) films.set(absolute(urls[i]!), urls[i + 1]!)
  // An element of `bloddie/riv` may have waited for this player.
  BloddiePlayer.Player = knowing(BloddiePlayer.Player)
  // A tag, `bloddie/riv` or `bloddie/optimized` may have brought the element, and the last may still put its own player there. build.ts takes `customElements` out.
  const it = (window.customElements.get('bloddie-player') as typeof BloddiePlayer | undefined) ?? BloddiePlayer
  ;(it as { films?: Map<string, string> }).films = films
  let Player = it.Player
  Object.defineProperty(it, 'Player', { get: () => knowing(Player), set: (other) => (Player = other) })
}

const { films: given, compiledOnly } = globalThis.document?.querySelector<HTMLScriptElement>('script[data-films]')?.dataset ?? {}
if (given) {
  know(given)
  if (compiledOnly !== undefined) BloddiePlayer.compiled = true
}
