import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { compile } from '../../vite/src/compile.ts'

const corpus = new URL('../../../corpus/', import.meta.url)
const out = new URL('./.build/', import.meta.url)

export default async function setup() {
  await build({
    entryPoints: { worker: 'test/fake-worker.ts', images: 'src/worker/images.ts' },
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outdir: 'test/.build',
  })
  mkdirSync(out, { recursive: true })
  for (const [name, file] of Object.entries({ plain: 'android/lottiefiles/clock.json', cut: 'android/lottiefiles/a_mountain.json' })) {
    const source = readFileSync(new URL(file, corpus))
    writeFileSync(new URL(`${name}.blo`, out), (await compile(source)).data)
    const { data } = await compile(source, { pack: false })
    data[3]!-- // The version.
    writeFileSync(new URL(`${name}-old.blo`, out), data)
  }
}
