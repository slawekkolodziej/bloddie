/** Says what is missing before anything else runs. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PLAYER } from '../server/paths.ts'

const missing = ['index.js', 'engine.wasm', 'riv.js', 'optimized.js', 'plugins/vite.js', 'plugins/optimize.js', 'plugins/compiled/page.js', 'plugins/rive-compile.wasm'].filter((name) => !existsSync(join(PLAYER, name)))
if (missing.length) {
  console.error(`packages/player/dist lacks ${missing.join(', ')}. Run: pnpm build && pnpm build:plugins`)
  process.exit(1)
}
