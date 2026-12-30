/** Supplied by build.ts. */
declare module 'players' {
  type Config = import('../../player/src/index.ts').Config
  /** `level`: what stands in for the download of the wasm file, see optimized-download.ts. */
  export function create(stream?: boolean, level?: (url: string, priority?: RequestPriority) => Promise<Response>): typeof import('../../player/src/index.ts') & { close(): void }
  /** Worker and finished build by level of ../levels.ts, and by build where the browser draws. */
  export const files: Record<string, () => Config>
  /** The file of each level: the base, and patches to it. */
  export const patches: Record<string, () => URL>
  /** The worker that makes a player of the base and a patch. Some bundlers put a string there. */
  export const patcher: () => URL | string
  export const score: (name: string) => URL
  export const sounding: (name: string) => URL
  export const machine: (sound: boolean) => [URL, URL, URL]
  /** The level for each finished build, which is what the URL of a compiled file names. */
  export const masks: Record<string, number>
  export const levels: Record<string, string>
}
