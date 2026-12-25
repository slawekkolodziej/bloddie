import { createRequire } from 'node:module'
import { BloddiePlugin } from '../dist/index.js'
const require = createRequire(import.meta.url)
const { rspack } = require('@rspack/core'); const { RspackDevServer } = require('@rspack/dev-server')
const pages = { cssonly: 'main', mixed: 'reach', prio: 'main', imports: 'imports' }
const c = rspack({ mode: 'development', context: import.meta.dirname, entry: { main: './main.js', reach: './reach.js', imports: './imports.js' }, plugins: [...Object.entries(pages).map(([n, c]) => new rspack.HtmlRspackPlugin({ template: `./${n}.html`, filename: `${n}.html`, chunks: [c] })), new BloddiePlugin()], watchOptions: { ignored: /./ } })
const s = new RspackDevServer({ host: '127.0.0.1', port: 4488, hot: false, liveReload: false, webSocketServer: false, client: false, static: false }, c)
await s.start(); setTimeout(() => process.exit(), 200000)
