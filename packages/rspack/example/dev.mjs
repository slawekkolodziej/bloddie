/** `rspack dev` without its command line, which this package has no other use for. */
import { rspack } from '@rspack/core'
import { RspackDevServer } from '@rspack/dev-server'
import config from './rspack.config.mjs'

if (process.argv[2] === 'build') rspack({ ...config, mode: 'production' }, (error, stats) => console.log(error ?? stats.toString({ colors: true })))
else await new RspackDevServer({ open: true }, rspack({ ...config, mode: 'development' })).start()
