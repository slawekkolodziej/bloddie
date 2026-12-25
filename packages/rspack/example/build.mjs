import { createRequire } from 'node:module'
import { rmSync, readdirSync, statSync } from 'node:fs'
import { BloddiePlugin } from '../dist/index.js'
const require = createRequire(import.meta.url)
const which = process.argv[2] ?? 'rspack', mode = process.argv[3] ?? 'production'
const { rspack } = require('@rspack/core'), webpack = require('webpack')
const pack = which === 'webpack' ? webpack : rspack
const Html = which === 'rspack' ? rspack.HtmlRspackPlugin : require('html-webpack-plugin')
const out = `${import.meta.dirname}/out-${which}`; rmSync(out, { recursive: true, force: true })
const pages = { cssonly: 'main', mixed: 'reach', prio: 'main', imports: 'imports' }
pack({ mode, context: import.meta.dirname, entry: { main: './main.js', reach: './reach.js', imports: './imports.js' }, output: { path: out, filename: '[name].[contenthash:8].js' }, plugins: [...Object.entries(pages).map(([n, c]) => new Html({ template: `./${n}.html`, filename: `${n}.html`, chunks: [c] })), new BloddiePlugin()] }, (e, stats) => { if (e) throw e; console.log(stats.toString({ all: false, errors: true, warnings: true })); for (const f of readdirSync(out)) console.log(f, statSync(out + '/' + f).size) })
