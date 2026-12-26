/** For `bloddie/riv`: its wasm is next to it. */
import { instantiate as from } from './load.ts'

export * from './load.ts'
const near = /* @__PURE__ */ new URL('./riv.wasm', import.meta.url)
export const instantiate = (wasmUrl: string | undefined) => from(wasmUrl ?? near.href)
