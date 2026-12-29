/** Says what takes so long, as a bundler itself only says that it is busy, or nothing at all. */

/** Wait longer between lines when nothing changes. */
const SILENCE_MS = 10_000
const MOST_NAMES = 3

/** Gives a function that awaits `work`. `what` says what that does, for a line such as "Still compiling hero.json". */
export function busy(say: (text: string) => void, silence = SILENCE_MS) {
  const all = new Set<{ what: string; detail: string }>()
  let timer: NodeJS.Timeout | undefined
  let previous = ''
  function wait(ms: number) {
    timer = setTimeout(() => {
      // The first ones have taken the longest.
      const current = [...all].slice(0, MOST_NAMES)
      const names = current.map(({ what, detail }) => detail ? `${what}, ${detail}` : what)
      const line = `Still ${names.join(', ')}${all.size > MOST_NAMES ? `, and ${all.size - MOST_NAMES} more` : ''}`
      say(line)
      wait(line !== previous && current.some(it => it.detail) ? silence : ms * 2)
      previous = line
    }, ms).unref()
  }
  return async <T>(what: string, work: Promise<T> | ((progress: (share: number, detail: string) => void) => Promise<T>)) => {
    const it = { what, detail: '' }
    all.add(it)
    if (!timer) wait(silence)
    try {
      return await (typeof work === 'function' ? work((_, detail) => { it.detail = detail }) : work)
    } finally {
      all.delete(it)
      if (!all.size) {
        timer = void clearTimeout(timer)
        previous = ''
      }
    }
  }
}
