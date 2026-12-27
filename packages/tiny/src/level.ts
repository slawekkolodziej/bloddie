/**
 * For pages of the plugins that have compiled Lottie files and programs of .riv files: see docs/decisions/0012-patches.md. The build writes this into
 * the page, or into the module that starts a player. It puts the player that the base and a patch make where the page looks for an early download of
 * its finished build: `bloddieEarly` in the player's page.ts. So the page's script and the workers are what they are without patches.
 */
import { bytesAt, patched } from './patched.ts'

declare global {
  var bloddieLevel: typeof lend | undefined
}

let base: Promise<ArrayBuffer> | undefined
/** The kinds of players that this page has. */
const kinds = new Set<string>()
/** One of them has taken its finished build. */
let whole = false

/**
 * `name`: `bloddieEarly`, or `bloddieEarlyRiv` for programs. `whole`: the finished build, which the page takes if the patch fails. `patch` is empty
 * for the base itself. `script`: the worker of patch-worker.ts. The downloads start when the page asks, which is when an animation comes near, or now
 * if `eager`. `alone`: the other kind plays with the base alone. If it has asked for the base already, the patch waits until the base is there.
 *
 * A bundler knows what a build has, not what a page has. So this only does something when both kinds of players are on the page before the first one
 * starts. Else each takes its finished build, which is smaller for a page with one kind.
 */
function lend(name: 'bloddieEarly' | 'bloddieEarlyRiv', finished: string, from: string, patch: string, script: string, eager: boolean | number, alone: boolean | number) {
  const early = ((globalThis as Record<string, unknown>)[name] ??= {}) as Record<string, Promise<Response>>
  const key = new URL(finished, document.baseURI).href
  kinds.add(name)
  const priority = eager ? 'high' : 'low'
  let made: Promise<Response> | undefined
  const make = () => {
    const waits = alone && base
    const first = (base ??= bytesAt(from, priority))
    const rest = () => bytesAt(patch, priority)
    return patched(first, patch ? (waits ? first.then(rest) : rest()) : undefined, script, finished, priority)
  }
  // A page that is swapped into another one, as Astro does it, runs this again.
  Object.defineProperty(early, key, { configurable: true, get: () => ((whole ||= kinds.size < 2) ? undefined : (made ??= make())) })
  // After the other kind is known, where one script names both.
  if (eager) queueMicrotask(() => early[key])
  return finished
}

globalThis.bloddieLevel ??= lend
