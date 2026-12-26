/** Says what takes so long, as a bundler itself only says that it is busy, or nothing at all. */

/** How long nobody hears anything. After the first line it doubles each time. */
const SILENCE_MS = 10_000
const MOST_NAMES = 3

/** Gives a function that awaits `work`. `what` says what that does, for a line such as "Still compiling hero.json". */
export function busy(say: (text: string) => void, silence = SILENCE_MS) {
  const all = new Set<{ what: string }>()
  let timer: NodeJS.Timeout | undefined
  function wait(ms: number) {
    timer = setTimeout(() => {
      // The first ones have taken the longest.
      const names = [...all].slice(0, MOST_NAMES).map(({ what }) => what)
      say(`Still ${names.join(', ')}${all.size > MOST_NAMES ? `, and ${all.size - MOST_NAMES} more` : ''}`)
      wait(ms * 2)
    }, ms).unref()
  }
  return async <T>(what: string, work: Promise<T>) => {
    const it = { what }
    all.add(it)
    if (!timer) wait(silence)
    try {
      return await work
    } finally {
      all.delete(it)
      if (!all.size) timer = void clearTimeout(timer)
    }
  }
}
