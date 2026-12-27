/** Supplied by build.ts. */
declare module 'players' {
  export function create(stream?: boolean): typeof import('../../player/src/index.ts')
  export const files: Record<string, () => import('../../player/src/index.ts').Config>
}
