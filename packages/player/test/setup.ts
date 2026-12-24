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
    define: { COMPILED: 'false' },
  })
  mkdirSync(out, { recursive: true })
  for (const [name, file] of Object.entries({ plain: 'android/lottiefiles/clock.json', cut: 'android/lottiefiles/a_mountain.json' })) {
    const source = readFileSync(new URL(file, corpus))
    writeFileSync(new URL(`${name}.blo`, out), (await compile(source)).data)
    const { data } = await compile(source, { pack: false })
    data[3]!-- // The version.
    writeFileSync(new URL(`${name}-old.blo`, out), data)
  }
  // Two by two red pixels, as large as the picture.
  const p = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR42mP4z8AARAwQCgAf7gP9Y167WwAAAABJRU5ErkJggg=='
  const image = {
    v: '5.7.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, assets: [{ id: 'red', w: 100, h: 100, e: 1, u: '', p }],
    layers: [{ ty: 2, refId: 'red', ip: 0, op: 60, st: 0, ks: {} }],
  }
  writeFileSync(new URL('image.blo', out), (await compile(new TextEncoder().encode(JSON.stringify(image)))).data)
}
