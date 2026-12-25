import { rspack } from '@rspack/core'
import { BloddiePlugin } from '../dist/index.js'

export default {
  context: import.meta.dirname,
  entry: './main.js',
  output: { path: `${import.meta.dirname}/dist`, clean: true },
  plugins: [new rspack.HtmlRspackPlugin({ template: './index.html' }), new BloddiePlugin()],
}
