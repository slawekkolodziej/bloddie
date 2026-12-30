/** Run from the repository root after building the plugins. Uses only the open corpus. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync as read } from 'node:fs'
import { createRequire } from 'node:module'
import { instance } from '../core/src/convert.ts'
import { headOf, moreOf } from '../tiny/src/head.ts'
import type { Names, Exports } from './src/acting.ts'

const { chromium } = createRequire(new URL('../core/package.json', import.meta.url))('@playwright/test')
const runtime = 'packages/browser/node_modules/@rive-app/canvas/'
const module = (name: string) => new WebAssembly.Module(read(`packages/${name}.wasm`))
const translator = module('player/dist/riv')
const compiler = module('core/dist/rive-compile')
const player = module('core/dist/riv/acts-full')
const browser = await chromium.launch()
type Start = [frame: number, asset: string, gain: number]
type Input = [name: string, type: number]

// For each recording substitute a short pulse at a distinct sample. The actual mixer
// sees the same asset references, volumes and delays. This also covers nested events
// which reportedEventAt() does not expose. Never connect the mixer to the speakers.
async function reference(source: Buffer, machine?: string) {
  const page = await browser.newPage()
  await page.route('**/*', (route: any) => {
    const path = new URL(route.request().url()).pathname.slice(1)
    if (!path) return route.fulfill({ contentType: 'text/html', body: '<script src="/rive.js"></script>' })
    return /^(rive\.js|rive\.wasm)$/.test(path) ? route.fulfill({ path: runtime + path }) : route.abort()
  })
  await page.goto('http://localhost/')
  try {
    return await page.evaluate(async ({ data, machine }: { data: string; machine?: string }) => {
      const nodes: ScriptProcessorNode[] = []
      const create = AudioContext.prototype.createScriptProcessor
      AudioContext.prototype.createScriptProcessor = function (...args) {
        const node = create.apply(this, args)
        node.connect = () => node
        nodes.push(node)
        return node
      }
      const { RuntimeLoader } = (window as any).rive
      RuntimeLoader.setWasmUrl('/rive.wasm')
      const r = await RuntimeLoader.awaitInstance()
      const assets: Promise<string>[] = [], pending: Promise<void>[] = []
      const loader = new r.CustomFileAssetLoader({
        loadContents(asset: any, bytes: Uint8Array) {
          if (!asset.isAudio) return false
          if (!bytes.length) return true
          const index = assets.length
          assets.push(crypto.subtle.digest('SHA-256', bytes.slice()).then(hash => btoa(String.fromCharCode(...new Uint8Array(hash)))))
          const wav = new Uint8Array(44 + 2048), view = new DataView(wav.buffer)
          for (const [at, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']] as const) wav.set(new TextEncoder().encode(text), at)
          // Mono, 16-bit PCM, 48 kHz.
          for (const [at, n] of [[4, wav.length - 8], [16, 16], [20, 65537], [24, 48000], [28, 96000], [32, 1048578], [40, 2048]] as const) view.setUint32(at, n, true)
          for (let i = 0; i < 5; i++) view.setInt16(44 + 2 * (64 + index * 10 + i), 12000, true)
          pending.push(new Promise(done => r.decodeAudio(wav, (audio: any) => { asset.setAudioSource(audio); done() })))
          return true
        },
      })
      const file = await r.load(Uint8Array.from(atob(data), c => c.charCodeAt(0)), loader, false)
      await Promise.all(pending)
      const ids = await Promise.all(assets)
      const board = file.artboardByIndex(0)
      const sm = board.stateMachineCount() && new r.StateMachineInstance(machine ? board.stateMachineByName(machine) : board.stateMachineByIndex(0), board)
      const animation = !sm && board.animationCount() && new r.LinearAnimationInstance(board.animationByIndex(0), board)
      const vm = file.defaultArtboardViewModel(board)?.defaultInstance()
      if (vm && sm) sm.bindViewModelInstance(vm)
      const inputs: Input[] = [], starts: Start[] = []
      if (sm) for (let i = 0; i < sm.inputCount(); i++) inputs.push([sm.input(i).name, sm.input(i).type])
      for (let frame = 0; frame < 600; frame++) {
        const dt = frame ? 1 / 60 : 0
        if (sm) {
          const x = board.width / 2, y = board.height / 2
          if (frame === 60) sm.pointerMove(x, y, 0)
          if (frame === 61) sm.pointerDown(x, y, 0)
          if (frame === 65) sm.pointerUp(x, y, 0)
          inputs.forEach(([key, type], i) => {
            const input = sm.input(i)
            if (frame === 180 || frame === 360) {
              if (type === 58) input.asTrigger().fire()
              if (type === 59) input.asBool().value = frame === 180
              if (type === 56) input.asNumber().value = +(frame === 180)
            }
            if (type === 56 && key === 'State' && frame >= 400 && frame % 50 === 0) input.asNumber().value = frame / 50 - 6
          })
          sm.advanceAndApply(dt)
        } else if (animation) {
          animation.advance(dt)
          animation.apply(1)
          board.advance(dt)
        }
        // Drain the pending and current block. The frame number is the animation
        // step, independent of how fast this machine runs the test.
        for (let block = 0; block < 2; block++) for (const node of nodes) {
          const outputBuffer = new AudioBuffer({ length: node.bufferSize, numberOfChannels: 2, sampleRate: node.context.sampleRate })
          node.onaudioprocess!({ outputBuffer } as AudioProcessingEvent)
          const samples = outputBuffer.getChannelData(0)
          for (let j = 0; j < samples.length; j++) if (samples[j] && !samples[j - 1]) {
            const id = ids[(j - 64) / 10]
            if (!id) throw Error(`Unexpected pulse at sample ${j}`)
            starts.push([frame, id, samples[j]! * 32768 / 12000])
          }
        }
      }
      return { inputs, starts, width: board.width, height: board.height }
    }, { data: source.toString('base64'), machine }) as { inputs: Input[]; starts: Start[]; width: number; height: number }
  } finally {
    await page.close()
  }
}

function open(module: WebAssembly.Module, bytes: Uint8Array) {
  const x = instance(module) as any
  const ptr = x.blood_alloc(bytes.length, 16)
  new Uint8Array(x.memory.buffer, ptr, bytes.length).set(bytes)
  return { x, ptr }
}

function compile(source: Buffer) {
  const { x, ptr } = open(compiler, source)
  const job = x.rc_open(ptr, source.length, 0, 0)
  const output = (size: number) => {
    const at = x.blood_alloc(size || 1, 16)
    assert.equal(x.rc_out(job, at, size), size)
    return Buffer.from(new Uint8Array(x.memory.buffer, at, size))
  }
  const acts = x.rc_choose(job, 0, 0, 0)
  if (acts < 0) return
  const score = output(x.rc_sound(job))
  const bytes = output(x.rc_program(job))
  const program = new Uint8Array(bytes.subarray(bytes.indexOf(10) + 1))
  const names: Names | undefined = moreOf(program.subarray(headOf(program).streams[4])).machine
  const notes = new Map<number, [string, number]>()
  if (score.length) for (let i = 12 + 16 * score.readUInt32LE(); i < score.length; i += 32) {
    const k = 12 + score.readUInt32LE(i) * 16
    const start = score.readUInt32LE(k), size = score.readUInt32LE(k + 4)
    if (size && score.readFloatLE(i + 24) > 0) {
      const id = createHash('sha256').update(source.subarray(start, start + size)).digest('base64')
      notes.set(score.readFloatLE(i + 8), [id, score.readFloatLE(i + 24)])
    }
  }
  return { names, notes, program }
}

function play({ names, notes, program }: NonNullable<ReturnType<typeof compile>>, { width, height, inputs }: Awaited<ReturnType<typeof reference>>) {
  const starts: Start[] = []
  if (!names) {
    assert.equal(notes.size, 0, 'A standalone timeline needs a reference clock')
    return starts
  }
  const { x, ptr }: { x: Exports; ptr: number } = open(player, program)
  const h = x.tn_load(ptr, program.length)
  assert(h)
  const out = x.blood_alloc(65536, 16)
  const ask = (op: number, a = 0, b = 0) => x.tn_machine(h, op, a, b, out, 16384)
  const w = Math.round(width / 4), hgt = Math.round(height / 4), size = w * hgt * 4
  const pixels = x.blood_alloc(size, 16)
  x.tn_view(h, w, hgt, 0, 0.5, 0.5, 1, out, 6)
  ask(1)
  for (let frame = 0; frame < 600; frame++) {
    if (frame === 60) ask(272, 0.5, 0.5)
    if (frame === 61) ask(260, 0.5, 0.5)
    if (frame === 65) ask(264, 0.5, 0.5)
    for (const [key, type] of inputs) {
      const index = names.inputs.indexOf(key)
      if (index < 0) continue
      if (frame === 180 || frame === 360) ask(3, index, +(type === 58 || frame === 180))
      if (type === 56 && key === 'State' && frame >= 400 && frame % 50 === 0) ask(3, index, frame / 50 - 6)
    }
    const bits = x.tn_tick(h, 100 + frame * 1000 / 60, out, 2)
    // Hit testing uses the paths of the last drawing.
    if (frame === 59) x.tn_render(h, 1, pixels, size, out, 4)
    if (!(bits & 256)) continue
    const count = ask(4), words = new Uint32Array(x.memory.buffer, out, count * 4)
    for (let j = 0; j < words.length; j += 4) {
      const note = notes.get(words[j + 1]!)
      if (words[j] !== 5 || !note) continue
      const [asset, gain] = note
      const same = starts.find(([t, id]) => t === frame && id === asset)
      if (same) same[2] += gain
      else starts.push([frame, asset, gain])
    }
  }
  return starts
}

let openFiles = 0, checked = 0, refused = 0, heard = 0, starts = 0
try {
  for (const row of read('scripts/rive-corpus.tsv', 'utf8').split('\n')) {
    const [id, , , , , , holdout] = row.split('\t')
    if (holdout || !id?.endsWith('.riv') || !existsSync(`corpus/${id}`)) continue
    const source = read(`corpus/${id}`)
    openFiles++
    const { x, ptr } = open(translator, source)
    if (!(x.rc_parts(ptr, source.length) & 16)) continue
    const made = compile(source)
    const ref = await reference(source, made?.names?.name)
    if (!made) { refused++; continue }
    const actual = play(made, ref)
    const order = (a: Start, b: Start) => a[1].localeCompare(b[1]) || a[0] - b[0]
    actual.sort(order)
    ref.starts.sort(order)
    assert.equal(actual.length, ref.starts.length, id)
    actual.forEach(([t, asset, gain], i) => {
      const [at, expected, level] = ref.starts[i]!
      assert(asset === expected && Math.abs(t - at) <= 1 && Math.abs(gain - level) < 0.001, `${id}: frame ${t}, expected ${at}`)
    })
    checked++
    if (actual.length) heard++
    starts += actual.length
  }
  console.log({ openFiles, checked, refused, heard, starts })
} finally {
  await browser.close()
}
