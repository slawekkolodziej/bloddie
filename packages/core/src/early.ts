/** The head start of what is urgent. Runs in build tools and on servers. */
import type { Attributes } from './elements.ts'

const early = (urls: Set<string | undefined>) => JSON.stringify([...urls].filter(Boolean)).replace(/</g, '\\u003c')

/**
 * Starts the downloads of what is urgent. See `bloddieEarly` in the player's page.ts.
 * `name`: players for .riv files have one of their own. `restful`: there is nothing urgent for who wants less motion; see `rest` in element.ts.
 */
export function hurry(urgent: Set<string | undefined>, modules: Set<string | undefined>, worker: string | undefined, restful: boolean, name = 'bloddieEarly') {
  const first = worker ? `worker:fetch(${JSON.stringify(worker)}).then(r=>r.arrayBuffer())` : ''
  // The worker finds modules in the HTTP cache. Safari does not while they are still on their way, and would
  // download them again; it has no requestIdleCallback.
  const late = modules.size ? `;if(self.requestIdleCallback)for(let u of${early(modules)})fetch(u)` : ''
  const start = `${name}={${first}};for(let u of${early(urgent)})${name}[new URL(u,document.baseURI).href]=fetch(u)${late}`
  // A page that is swapped into another one, as Astro does it, runs it again. Its player is there by then.
  return `if(!self.${name}${restful ? "&&!matchMedia('(prefers-reduced-motion:reduce)').matches" : ''}){${start}}`
}

/** Whether the picture is all there is to see for who wants less motion. */
export const isRestful = (still: boolean, attributes: Attributes) => still && 'autoplay' in attributes && attributes['reduced-motion'] !== 'ignore'
