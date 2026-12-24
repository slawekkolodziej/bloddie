/** The shipped wasm files against the same build in one piece. Needs no page, only the corpus. */
import { readdirSync, readFileSync } from 'node:fs'
import { Engine, type Exports } from '../src/worker/engine.ts'
import { parts as names, type Part } from '../src/worker/load.ts'
import { PARSE } from '../src/worker/modules.ts'
import { compile as compileLottie, UnfitError } from '../../vite/src/compile.ts'
import { expect, file, test } from './helpers.ts'

const corpus = new URL('../../../corpus/', import.meta.url)
const FRAMES = 7
const SIDE = 160

const corpusFiles = () => readdirSync(corpus, { recursive: true, encoding: 'utf8' }).filter((name) => /\.(json|lottie)$/.test(name))
const compile = (name: string) => new WebAssembly.Module(readFileSync(new URL(`../dist/${name}.wasm`, import.meta.url)))

function split(core: WebAssembly.Module, parts: Record<Part, WebAssembly.Module>, added: Part[]) {
  const { exports } = new WebAssembly.Instance(core)
  const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
  return new Engine({
    exports: exports as unknown as Exports,
    has: WebAssembly.Module.customSections(core, 'parse').length ? PARSE : 0,
    async extend(part) {
      added.push(part)
      new WebAssembly.Instance(parts[part], { [build]: exports })
    },
  })
}

/** Frames spread over the animation, each drawn on top of the one before, as when playing. */
function draw(engine: Engine, id: number): Buffer[] {
  const { width, height, firstFrame, lastFrame } = engine.info(id)
  const scale = SIDE / Math.max(width, height)
  const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
  const size = w * h * 4
  const px = engine.alloc(size)
  engine.view(id, w, h, 0, 0.5, 0.5)
  const frames = Array.from({ length: FRAMES }, (_, i) => {
    engine.command(id, 3, firstFrame + ((lastFrame - firstFrame) * i) / FRAMES)
    engine.render(id, i === 0, px, size)
    return Buffer.from(engine.bytes.slice(px, px + size))
  })
  engine.free(px, size)
  engine.unload(id)
  return frames
}

test('files draw the same with only the modules they ask for as with everything', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'runs without a browser, so once is enough')
  test.setTimeout(180_000)
  const files = corpusFiles()
  const core = compile('engine')
  const parts = Object.fromEntries(names.map((name) => [name, compile(name)])) as Record<Part, WebAssembly.Module>
  const whole = new Engine({ exports: new WebAssembly.Instance(compile('engine.whole')).exports as unknown as Exports, has: -1, extend: async () => {} })

  const different: string[] = []
  // The parser is in the core, and compiled animations have a test of their own.
  const used = Object.fromEntries([...names.filter((name) => name !== 'binary' && name !== 'parse'), 'none'].map((name) => [name, 0]))
  for (const name of files) {
    const data = readFileSync(new URL(name, corpus))
    const id = await whole.load(data).catch(() => -1)
    const added: Part[] = []
    // A new instance each time, so that one file's modules cannot hide what the next one forgot to ask for.
    const engine = split(core, parts, added)
    const own = await engine.load(data).catch(() => -1)
    if (own < 0 || id < 0) {
      if (own >= 0 || id >= 0) different.push(`${name}: only one of them loads it`)
      continue
    }
    await engine.extend(engine.needs(own))
    const [a, b] = [draw(whole, id), draw(engine, own)]
    if (a.some((frame, i) => !frame.equals(b[i]!))) different.push(name)
    for (const part of added.length ? added : ['none']) used[part]!++
  }
  console.log(`${files.length} files; needed`, used)
  expect(different).toEqual([])
  expect(files.length).toBeGreaterThan(500)
  for (const count of Object.values(used)) expect(count).toBeGreaterThan(0)
})

test('compiled files draw the same as their source, with the lean core and without the parser', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'runs without a browser, so once is enough')
  test.setTimeout(180_000)
  const parts = Object.fromEntries(names.map((name) => [name, compile(name)])) as Record<Part, WebAssembly.Module>
  const [core, lean] = [compile('engine'), compile('lean')]
  const different: string[] = []
  let compiled = 0
  // One in three, to stay quick.
  for (const name of corpusFiles().filter((_, i) => i % 3 === 0)) {
    const source = readFileSync(new URL(name, corpus))
    const file = await compileLottie(source, { pack: false }).catch((error) => {
      if (!(error instanceof UnfitError)) throw new Error(`${name}: ${error}`)
    })
    if (!file) continue
    compiled++
    const added: Part[] = []
    const [live, own] = [split(core, parts, []), split(lean, parts, added)]
    const [a, b] = [await live.load(source), await own.load(file.data)]
    await live.extend(live.needs(a))
    await own.extend(own.needs(b))
    const [x, y] = [draw(live, a), draw(own, b)]
    if (added.includes('parse') || x.some((frame, i) => !frame.equals(y[i]!))) different.push(name)
  }
  expect(different).toEqual([])
  expect(compiled).toBeGreaterThan(500)
})

test('without the modules every file still draws, only with less in it', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'runs without a browser, so once is enough')
  test.setTimeout(180_000)
  const core = compile('engine')
  const offline = async () => {
    throw new Error('offline')
  }
  const complaints: string[] = []
  const { warn } = console
  console.warn = (text: string) => complaints.push(text)
  let lacking = 0
  for (const name of corpusFiles()) {
    // One instance per file: a trap in one must not be blamed on the next.
    const engine = new Engine({ exports: new WebAssembly.Instance(core).exports as unknown as Exports, has: PARSE, extend: offline })
    let id: number
    try {
      id = await engine.load(readFileSync(new URL(name, corpus)))
    } catch (error) {
      expect(error, name).not.toBeInstanceOf(WebAssembly.RuntimeError)
      continue
    }
    if ((await engine.extend(engine.needs(id))).length) lacking++
    expect(() => draw(engine, id), name).not.toThrow()
  }
  console.warn = warn
  expect(lacking).toBeGreaterThan(100)
  expect(complaints.length).toBeGreaterThanOrEqual(lacking)
})

test('a trap costs one animation, not the engine', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'runs without a browser, so once is enough')
  const engine = split(compile('engine'), {} as Record<Part, WebAssembly.Module>, [])
  const data = new TextEncoder().encode(JSON.stringify(file()))
  const other = await engine.load(data)
  const before = draw(engine, await engine.load(data))
  const outside = 2 ** 32 - 65_536
  for (let i = 0; i < 300; i++) {
    const id = await engine.load(data)
    engine.view(id, 100, 100, 0, 0.5, 0.5)
    // Pixels where there is no memory: the trap comes in the middle of drawing.
    expect(() => engine.render(id, true, outside, 40_000)).toThrow(WebAssembly.RuntimeError)
    expect(() => engine.command(id, 1)).toThrow()
    engine.unload(id)
  }
  expect(engine.info(other).width).toBe(100)
  expect(draw(engine, other)).toEqual(before)
  expect(draw(engine, await engine.load(data))).toEqual(before)
})
