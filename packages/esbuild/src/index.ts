/** The plugin for esbuild. In Bun, pages need that of bun.ts. */
import type { BloddieOptions } from '../../core/src/choice.ts'
import { plugin } from './plugin.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

/** For `plugins`. Its type is that of esbuild, without a need for it. */
export default function bloddie(options: BloddieOptions = {}): { name: string; setup(build: any): void | Promise<void> } {
  return plugin(options)
}
