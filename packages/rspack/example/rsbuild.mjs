import { createRsbuild } from '@rsbuild/core'
import { BloddiePlugin } from '../dist/index.js'
const pages = { cssonly: 'main', mixed: 'reach', prio: 'main', imports: 'imports' }
const r = await createRsbuild({ cwd: import.meta.dirname, rsbuildConfig: { source: { entry: Object.fromEntries(Object.entries(pages).map(([n, c]) => [n, `./${c}.js`])) }, html: { template: ({ entryName }) => `./${entryName}.html` }, output: { distPath: { root: 'out-rsbuild' } }, tools: { rspack: { plugins: [new BloddiePlugin()] } } } })
await r.build()
