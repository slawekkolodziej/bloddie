/** The plugin for Rsbuild, named as those are: the one for Rspack, in each environment. */
import type { RsbuildPlugin } from '@rsbuild/core'
import type { BloddieOptions } from '../../core/src/choice.ts'
import { BloddiePlugin } from './index.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

export const pluginBloddie = (options: BloddieOptions = {}): RsbuildPlugin => ({
  name: 'bloddie',
  setup: (api) => api.modifyRspackConfig((_, { appendPlugins }) => appendPlugins(new BloddiePlugin(options))),
})
