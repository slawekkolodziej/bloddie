/**
 * Whether the engine plays. The builds put in the answer: packages/tiny/build.ts makes the players for compiled files, which
 * have no state machines and no sound, so what is only for those falls out. Pages cannot ask for it.
 */
declare const ENGINE: boolean
