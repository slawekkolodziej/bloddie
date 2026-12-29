/**
 * What compiled files look like. A build makes files and player together, but what `optimize()` gives may be kept for long, and shown with a player of another
 * version. So this has to go up with every change after which an old player cannot play a new file, or a new player an old one. Then add a file of the new
 * version to packages/core/test/formats, which optimized.spec.ts plays.
 */
export const FORMAT = 1

/** Smallest player level. Keep the table of build budgets out of the browser. */
export const BASE = 'base'

/** Whether a URL is one of a compiled file. `optimize()` adds the ending behind a `#` where it is missing. */
export const isCompiled = (url: string) => /^data:application\/octet-stream|\.bin([?#]|$)/.test(url)
