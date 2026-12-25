/**
 * Puts the phone test into one folder of static files: `node phone.ts FOLDER`, after `pnpm build` and fetching the
 * corpus. The animations are not ours to publish, so neither is that folder. Serve it over HTTPS, or the phone may not
 * keep its screen on; with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`,
 * Safari's clock is finer than a millisecond.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FILES = [
  ['light', 'templafy.com-Yelllow-4.json'],
  ['light', 'arc.io-6aabe4513be55d2c0c5e20ba_hero-bg-dots.json', '#1b1d2a'],
  ['typical', 'elementor.com-Editor-Atom-UPDT-2.json'],
  ['typical', 'truemeds.in-HomePageBannerLottieNew_web.json'],
  ['heavy', 'media6degrees.com-home-hero/data.json'],
  ['heavy', 'quickbooks.com-Prospects-evaluating-QB-1200x679-QBO-us-en.json'],
] as const

const here = fileURLToPath(new URL('.', import.meta.url))
const corpus = process.env.CORPUS ?? join(here, '../../corpus')
const out = process.argv[2]
if (!out) throw new Error('usage: node phone.ts FOLDER')

mkdirSync(out, { recursive: true })
cpSync(join(here, 'phone'), out, { recursive: true })
cpSync(join(here, '../player/dist'), join(out, 'player'), { recursive: true, filter: (path) => !/\.d\.ts$|whole/.test(path) })
cpSync(join(here, '../visual/node_modules/lottie-web/build/player/lottie.min.js'), join(out, 'lottie.min.js'))

const list = FILES.map(([kind, file, background = '#fff']) => {
  const from = join(corpus, 'real/website', file)
  const { w, h, assets = [] } = JSON.parse(readFileSync(from, 'utf8'))
  const name = file.split(/\.(com|io|in)-/)[0]!
  const src = `files/${name}/data.json`
  const images = assets.filter((a: any) => a.p && !a.e && !a.p.startsWith('data:')).map((a: any) => (a.u ?? '') + a.p)
  for (const [path, to] of [[from, src], ...images.map((p: string) => [join(dirname(from), p), `files/${name}/${p}`])]) {
    mkdirSync(dirname(join(out, to)), { recursive: true })
    cpSync(path, join(out, to))
  }
  return { name, kind, src, more: images.map((p: string) => `files/${name}/${p}`), w, h, background }
})
writeFileSync(join(out, 'files.json'), JSON.stringify(list))
const build = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: here, encoding: 'utf8' }).trim()
writeFileSync(join(out, 'build.js'), `window.BUILD = '${build}'\n`)
