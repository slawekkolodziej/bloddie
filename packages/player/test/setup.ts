import { build } from 'esbuild'

export default async function setup() {
  await build({
    entryPoints: { worker: 'test/fake-worker.ts', parts: 'test/parts.ts', images: 'src/worker/images.ts', clock: 'src/worker/clock.ts' },
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outdir: 'test/.build',
    define: { FINISHED: 'false', ENGINE: 'true', ACTS: 'true', MAIN: 'true' },
  })
}
