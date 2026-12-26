/** The plugin for Bun: that for esbuild, and HTML. */
import type { BloddieOptions } from '../../core/src/choice.ts'
import { pages } from './pages.ts'
import { plugin } from './plugin.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

const make = (options: BloddieOptions = {}) => plugin(options, pages)
/** For `plugins`, as `bloddie()`. In bunfig.toml there is no place for a call, so it is a plugin itself, too. */
const bloddie: { (options?: BloddieOptions): { name: string; setup(build: any): void | Promise<void> }; setup(build: any): void | Promise<void> } = Object.assign(make, { setup: make().setup })
export default bloddie
