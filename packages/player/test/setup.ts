import { build } from 'esbuild'

export default async function setup() {
  await build({
    entryPoints: { worker: 'test/fake-worker.ts' },
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outdir: 'test/.build',
  })
}
