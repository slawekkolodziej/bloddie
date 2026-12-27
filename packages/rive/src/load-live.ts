/** For `bloddie/riv`: its wasm is next to it. */
import { instantiate as from } from './load.ts'

import * as images from '../../tiny/src/images.ts'

export * from './load.ts'
export const loadImages = async () => images
const near = /* @__PURE__ */ new URL('./riv.wasm', import.meta.url)
export const instantiate = (wasmUrl: string | undefined) => from(wasmUrl ?? near.href)
