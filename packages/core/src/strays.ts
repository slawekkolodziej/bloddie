/**
 * Only in development. Imports that do not say what plays them have the engine there, which plays any other URL, too. The player that a build
 * chooses may only know what is imported, so this says what is missing while somebody can still see why.
 */
const known = new Set<string>()
const absolute = (src: string) => new URL(src, document.baseURI).href
let engine = false
let timer: ReturnType<typeof setTimeout> | undefined

/** The app brings the engine by itself, and so does its build. */
export const own = () => void (engine = true)

/** For the URL of an import. `islands`: in Astro, everything else gets what it needs. */
export function imported(src: string, islands = false) {
  if (!known.size) new MutationObserver(() => soon(islands)).observe(document, { subtree: true, childList: true, attributeFilter: ['src'] })
  known.add(absolute(src))
  soon(islands)
}

/** Later, as the next import may bring the file or the engine. */
const soon = (islands: boolean) => void (timer ??= setTimeout(() => look(islands), 1000))

function look(islands: boolean) {
  timer = undefined
  if (engine) return
  for (const it of document.querySelectorAll('bloddie-player[src]')) {
    const src = it.getAttribute('src')!
    // Only imports have a still. On the page of a server they may be there before their script.
    if (/^(data|blob):|\.(bin|rivb?)([?#]|$)/.test(src) || known.has(absolute(src)) || it.querySelector(':scope>img[data-still]')) continue
    if (islands && it.closest('astro-island,astro-slot')?.localName !== 'astro-island') continue
    known.add(absolute(src))
    console.error(`bloddie: ${src} plays in development, but may not play in a build. A build can choose a small player that only knows imported files. To play URLs, add this line to your app: import 'bloddie/element'`)
  }
}
