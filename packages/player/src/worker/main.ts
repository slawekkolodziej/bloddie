import { instantiate } from './load.ts'
import { Stage } from './stage.ts'

new Stage((url) => instantiate(url ?? new URL('./engine.wasm', import.meta.url).href))
