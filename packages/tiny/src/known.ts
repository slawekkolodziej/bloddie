/**
 * Which compiled file to play for which file of the project. Scripts and servers only know the second: what plays an import that
 * does not say it is up to the build for browsers. films.ts has this before page.ts, which may start at once.
 */
import type { PlayerOptions } from '../../player/src/types.ts'
import { BloddiePlayer } from '../../core/src/element.ts'

const films = new Map<string, string>()
const absolute = (url: string) => new URL(url, document.baseURI).href

/** The same player, which looks its file up. An element of `bloddie/riv` may have waited for it, so it is too late to change that. */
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
  // A tag may have brought a player of its own before. build.ts takes `customElements` out.
  const known = window.customElements.get('bloddie-player') as typeof BloddiePlayer | undefined
  const it = known?.compiled ? known : BloddiePlayer
  it.Player = knowing(it.Player)
}

const { films: given } = globalThis.document?.querySelector<HTMLScriptElement>('script[data-films]')?.dataset ?? {}
if (given) know(given)
