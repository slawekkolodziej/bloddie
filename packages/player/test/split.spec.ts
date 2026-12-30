/** The shipped wasm files against the same build in one piece. Needs no page, only the corpus. */
import { readdirSync, readFileSync } from 'node:fs'
import { Engine, type Exports } from '../src/worker/engine.ts'
import { parts as names, type Part } from '../src/worker/load.ts'
import { expect, file, test } from './helpers.ts'

const corpus = new URL('../../../corpus/', import.meta.url)
const FRAMES = 7
const SIDE = 160

/** Without what came to the list after its first batch, which is too much for tests that run all the time, and without caches. */
function corpusFiles() {
  const rows = readFileSync(new URL('../../../scripts/corpus.tsv', import.meta.url), 'utf8').split('\n').slice(1).map((row) => row.split('\t'))
  const later = new Set(rows.filter((columns) => columns[10] || (columns.length > 11 && columns[11] !== '1')).map(([path]) => path))
  return readdirSync(corpus, { recursive: true, encoding: 'utf8' }).filter((name) => /\.(json|lottie)$/.test(name) && !name.startsWith('.') && !later.has(name))
}
const compile = (name: string) => new WebAssembly.Module(readFileSync(new URL(`../dist/${name}.wasm`, import.meta.url)))

function split(core: WebAssembly.Module, parts: Record<Part, WebAssembly.Module>, added: Part[]) {
  const { exports } = new WebAssembly.Instance(core)
  const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
  return new Engine({
    exports: exports as unknown as Exports,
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
  const whole = new Engine({ exports: new WebAssembly.Instance(compile('engine.whole')).exports as unknown as Exports, extend: async () => {} })
  await whole.extend(-1)

  const different: string[] = []
  const used = Object.fromEntries([...names, 'none'].map((name) => [name, 0]))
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
  // Only pages or .riv programs ask for these, never a raw Lottie file.
  const { sound, machine, reel, acts, none, ...rest } = used
  expect([sound, machine, reel, acts]).toEqual([0, 0, 0, 0])
  for (const count of Object.values(rest)) expect(count).toBeGreaterThan(0)
})

test('without the modules every file still draws, only with less in it', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'runs without a browser, so once is enough')
  test.setTimeout(180_000)
  const core = compile('engine')
  const original = compile('original')
  const offline = async () => {
    throw new Error('offline')
  }
  const complaints: string[] = []
  const { warn } = console
  console.warn = (text: string) => complaints.push(text)
  let lacking = 0
  for (const name of corpusFiles()) {
    // One instance per file: a trap in one must not be blamed on the next.
    const { exports } = new WebAssembly.Instance(core)
    const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
    const engine = new Engine({ exports: exports as unknown as Exports, extend: async part => {
      if (part !== 'original') return offline()
      new WebAssembly.Instance(original, { [build]: exports })
    } })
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
  const engine = split(compile('engine'), { original: compile('original') } as Record<Part, WebAssembly.Module>, [])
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
