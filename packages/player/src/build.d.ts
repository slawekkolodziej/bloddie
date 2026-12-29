/**
 * Whether the engine plays. The builds put in the answer: packages/tiny/build.ts makes the players for compiled files, which
 * have no state machines. Only builds with a score include the sound hooks.
 */
declare const ENGINE: boolean
declare const COMPILED_SOUND: boolean
/** Whether this is `bloddie` itself. Those made of the same sources are players of their own. */
declare const MAIN: boolean
