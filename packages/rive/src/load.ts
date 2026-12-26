/** Stands in for the player's load.ts: as for other compiled files, but there are state machines, and nothing to fetch for them. */
export * from '../../tiny/src/load.ts'
import { run } from './machine.ts'

export const loadMachine = async () => ({ run })
