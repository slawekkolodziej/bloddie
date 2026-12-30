import { compile } from '../../player/src/download.ts'
import { compiled, once, coreAt } from '../../player/src/worker/files.ts'
import { address } from './load-live.ts'
export * from './load-live.ts'

// Literal URLs let bundlers copy the unified engine and wasm-split modules.
const parts = {
  engine: /* @__PURE__ */ new URL('./engine.wasm', import.meta.url),
  lines: /* @__PURE__ */ new URL('./lines.wasm', import.meta.url),
  drawings: /* @__PURE__ */ new URL('./drawings.wasm', import.meta.url),
  images: /* @__PURE__ */ new URL('./images.wasm', import.meta.url),
  fx: /* @__PURE__ */ new URL('./fx.wasm', import.meta.url),
  reel: /* @__PURE__ */ new URL('./reel.wasm', import.meta.url),
  acts: /* @__PURE__ */ new URL('./acts.wasm', import.meta.url),
}

export type Part = Exclude<keyof typeof parts, 'engine'>

let told = false
export async function instantiate(url?: string) {
  if (!told) {
    told = true
    console.info('bloddie: For smaller downloads, compile .riv files with a plugin or optimize().')
  }
  const base = address(url)
  const loadPart = (name: keyof typeof parts) => {
    const path = url ? new URL(`./${name}.wasm`, base).href : parts[name].href
    return once(compiled, path, () => compile(path))
  }
  const module = await coreAt(base)
  let shared: Promise<{ exports: WebAssembly.Exports; extend(part: Part): Promise<unknown> }> | undefined
  const engine = () => (shared ??= (async () => {
    const core = await loadPart('engine')
    const { exports } = await WebAssembly.instantiate(core)
    const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
    const loaded = new Map<Part, Promise<unknown>>()
    return {
      exports,
      extend: (part: Part) => once(loaded, part, async () => WebAssembly.instantiate(await loadPart(part), { [build]: exports })),
    }
  })())
  return { module, engine }
}
