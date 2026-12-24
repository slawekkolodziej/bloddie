/**
 * Whether this is the player for pages with compiled animations, which plays all others as well. build.ts
 * makes both; the usual one has nothing of what follows this word in it.
 */
declare const COMPILED: boolean

/**
 * Downloads that a script in the head of a page has started before the player was there, by URL. The worker has
 * its own, which the page hands over. Not `<link rel="preload">`: Safari downloads those files again.
 */
declare var bloddieEarly: Record<string, Promise<Response>> | undefined
