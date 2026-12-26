/** Cuts Spline Sans Mono (SIL Open Font License) down to the letters of this site. Run it when a new sign appears: `node scripts/font.ts` */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import subset from 'subset-font'

const from = createRequire(import.meta.url).resolve('@fontsource/spline-sans-mono/package.json').replace('package.json', '')
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')
for (const weight of [400, 600]) {
  const data = await subset(readFileSync(`${from}files/spline-sans-mono-latin-${weight}-normal.woff2`), ascii + '·×–’…°', { targetFormat: 'woff2' })
  writeFileSync(new URL(`../src/fonts/spline-${weight}.woff2`, import.meta.url), data)
  console.log(weight, data.length)
}
copyFileSync(`${from}LICENSE`, new URL('../src/fonts/LICENSE.txt', import.meta.url))
