/**
 * Whether the engine plays. The builds put in the answer: packages/tiny/build.ts makes the players for compiled files, which
 * include sound and state machines only on request, so what is only for those falls out. Pages cannot ask for it.
 */
declare const ENGINE: boolean
/** A finished player gets the addresses of its optional scripts from the plugin. */
declare const FINISHED: boolean
/**
 * Whether it can run state machines: the engine, and the players for compiled files that have one. A page without such a file gets a player
 * without this, so it loads nothing for it.
 */
declare const ACTS: boolean
declare const COMPILED_SOUND: boolean
/** Whether this is `bloddie` itself. Those made of the same sources are players of their own. */
declare const MAIN: boolean
