/** All players behind one face. Each is downloaded when somebody first chooses it. */
import { builtOf, detailsOf, flatOf, formatOf, urlOf, type Entry, type Format, type Made, type Setup, type Way } from './data.ts'
import type { BloddiePlayer } from 'bloddie/element'
import type { Machine, Value } from './machine.ts'

export const PLAYERS = {
  engine: 'Bloddie engine',
  build: 'Bloddie build: its choice',
  css: 'Bloddie build: CSS',
  raster: 'Bloddie build: raster',
  canvas: 'Bloddie build: 2D canvas',
  'lottie-svg': 'lottie-web SVG',
  'lottie-canvas': 'lottie-web canvas',
  thorvg: 'dotlottie-web (ThorVG)',
  skottie: 'Skottie',
  'rive-canvas': 'Rive canvas',
  'rive-webgl2': 'Rive WebGL2',
} as const
export type PlayerName = keyof typeof PLAYERS

/** Bloddie plays both formats, and everybody else only one. */
export const formatFor = (name: PlayerName): Format | undefined => (name.startsWith('rive-') ? 'rive' : name === 'engine' || name === 'build' ? undefined : 'lottie')
export const playersFor = (format: Format) => (Object.keys(PLAYERS) as PlayerName[]).filter((name) => (formatFor(name) ?? format) === format)

/** What a player has done so far. `where` it draws decides what else has to wait for it. */
export interface Work {
  frames: number
  /** Unknown of a player that does not wait to be told what to draw. */
  busy?: number
  where: 'worker' | 'page' | 'browser'
}

export interface Playing {
  /** Frames are those of the file, starting with its first. */
  seek(frame: number): void
  /** Goes on by its own clock, over and over. */
  play(speed: number): void
  pause(): void
  /** Where it is now. */
  frame(): number
  work(): Promise<Work | undefined>
  warnings: string[]
  /** What the build has made of it, if it had a part in this. */
  made?: Made
  /** For the state machine that plays it. */
  set?(name: string, value: Value): void
  fire?(name: string): void
  destroy(): void
}

/** Those that can play state machines. */
export const MACHINISTS: readonly PlayerName[] = ['engine', 'thorvg']

export type MachineEvent =
  | { type: 'started' | 'stopped' }
  | { type: 'went'; from: string; to: string }
  | { type: 'entered' | 'left'; state: string }
  | { type: 'input'; name: string; old: Value; now: Value }
  | { type: 'fired' | 'custom'; name: string }
  | { type: 'error'; text: string }
  | { type: 'url'; url: string }

/** A state machine that plays the file. */
export interface Run {
  machine: Machine
  /** If it is not as in the file: the whole archive, and the machine in it. */
  copy?: { bytes: ArrayBuffer; text: string }
  told(event: MachineEvent): void
}

export interface Place {
  /** An empty element with a size, which the player fills. */
  host: HTMLElement
  entry: Entry
  signal: AbortSignal
  /** Something went wrong after it had started. */
  failed(error: Error): void
  /** More has come to `warnings`. */
  warned?(): void
  run?: Run
  /** Hears of the state machine of a .riv file. */
  heard?: Run['told']
}

let setup: Setup
export const prepare = (it: Setup) => void (setup = it)

const npm = (name: keyof Setup['versions'], file: string) => `/npm/${name}@${setup.versions[name]}/${file}`
/** Loads a module or a script once, but asks again after it has failed. */
function once<T>(load: () => Promise<T>) {
  let it: Promise<T> | undefined
  return () => (it ??= load().catch((error) => ((it = undefined), Promise.reject(error))))
}

function canvasIn(host: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  host.append(canvas)
  return canvas
}

/** Several players need a canvas in the size that it has on the screen. */
function sized(canvas: HTMLCanvasElement, changed: () => void) {
  /** Even the same size again would clear it. */
  const fit = () => {
    const ratio = Math.min(devicePixelRatio, 2)
    const [width, height] = [canvas.clientWidth, canvas.clientHeight].map((it) => Math.max(1, Math.round(it * ratio))) as [number, number]
    if (width === canvas.width && height === canvas.height) return false
    Object.assign(canvas, { width, height })
    return true
  }
  fit()
  const observer = new ResizeObserver(() => fit() && changed())
  observer.observe(canvas)
  return observer
}

type Bloddie = typeof import('bloddie')
type Runtime = Pick<Bloddie, 'Player' | 'stats'>
const bloddie = (file: string) => `/bloddie/${setup.bloddie.id}/${file}`

const engine = once((): Promise<Runtime> => import(/* @vite-ignore */ bloddie('index.js')))
/** The one for the results of `bloddie/optimize`. It brings the tag, and has to do so before anybody else. */
const optimized = once((): Promise<Runtime> => import(/* @vite-ignore */ bloddie('optimized.js')))
/** .riv files as they are. */
const riv = once((): Promise<Runtime> => optimized().then(() => import(/* @vite-ignore */ bloddie('riv.js'))))
/** The player for compiled files, in the build that can play all of them, as Bloddie has it while one develops. */
const compiled = Object.fromEntries((['raster', 'canvas'] as const).map((backend) => [backend, once(async (): Promise<Runtime> => {
  const it: Bloddie = await import(/* @vite-ignore */ bloddie(`plugins/compiled/page.js?${backend}`))
  const files = { raster: ['raster-images-slots.js', 'all-slots.wasm'], canvas: ['canvas-images-slots.js', 'clock.wasm'] }[backend]
  it.configure({ workerUrl: bloddie(`plugins/compiled/${files[0]}`), wasmUrl: bloddie(`plugins/compiled/${files[1]}`) })
  return it
})])) as Record<'raster' | 'canvas', () => Promise<Runtime>>
/** Those that run, and how many animations each has. */
const runtimes = new Map<Runtime, number>()

/** One of them has one worker for all of its animations, so its numbers are for all of them together. */
export async function workers() {
  const all = await Promise.all([...runtimes.keys()].map(({ stats }) => stats()))
  const some = all.filter((it) => it !== undefined)
  return { busy: some.reduce((sum, it) => sum + it.busy, 0), renders: some.reduce((sum, it) => sum + it.renders, 0), memory: some.reduce((sum, it) => sum + it.memory, 0) }
}

/** Whoever is told what a machine wants to open. No page is ever opened for one. */
const readers = { engine: new Set<(url: string) => void>(), thorvg: new Set<(url: string) => void>() }
const watchUrls = once(async () => {
  // Bloddie has no event for it, and says it here.
  const { warn } = console
  console.warn = (...args) => {
    const [, url] = /^bloddie: (.*) was not opened: /s.exec(String(args[0])) ?? []
    if (url === undefined) warn(...args)
    else readers.engine.forEach((it) => it(url))
  }
  // dotlottie-web asks nobody.
  window.open = (url) => {
    readers.thorvg.forEach((it) => it(String(url)))
    return null
  }
})
function readUrls(player: keyof typeof readers, { told }: Run, signal: AbortSignal) {
  void watchUrls()
  const read = (url: string) => told({ type: 'url', url })
  readers[player].add(read)
  signal.addEventListener('abort', () => readers[player].delete(read))
}

/** Both players have the same names and details for these. */
function follow(on: (type: any, handler: (it: any) => void) => void, told: Run['told']) {
  on('stateMachineStart', () => told({ type: 'started' }))
  on('stateMachineStop', () => told({ type: 'stopped' }))
  on('stateMachineTransition', ({ fromState, toState }) => told({ type: 'went', from: fromState, to: toState }))
  on('stateMachineStateEntered', ({ state }) => told({ type: 'entered', state }))
  on('stateMachineStateExit', ({ state }) => told({ type: 'left', state }))
  on('stateMachineCustomEvent', ({ eventName }) => told({ type: 'custom', name: eventName }))
  on('stateMachineInputFired', ({ inputName }) => told({ type: 'fired', name: inputName }))
  on('stateMachineError', ({ error }) => told({ type: 'error', text: String(error) }))
  for (const type of ['Boolean', 'Numeric', 'String']) on(`stateMachine${type}InputValueChange`, ({ inputName, oldValue, newValue }) => told({ type: 'input', name: inputName, old: oldValue, now: newValue }))
}

async function openBloddie({ host, signal, entry, failed, warned, run, heard }: Place, load: () => Promise<Runtime>, src: string, made?: Made): Promise<Playing> {
  const runtime = await load()
  signal.throwIfAborted()
  const count = (by: number) => runtimes.set(runtime, (runtimes.get(runtime) ?? 0) + by)
  count(1)
  let at = entry.first
  const player = new runtime.Player(canvasIn(host), {
    reducedMotion: 'ignore',
    ...(run ? { src: run.copy?.bytes ?? src, stateMachine: run.machine.id, offscreen: 'continue' } : entry.free ? { src, offscreen: 'pause' } : { src, loop: true, bounce: false, direction: 1, speed: 1, stateMachine: null, offscreen: 'pause' }),
  })
  if (run) {
    readUrls('engine', run, signal)
  }
  const told = run?.told ?? heard
  if (told) follow((type: 'stateMachineStart', handler) => player.on(type, handler), told)
  let there = false
  let gone = false
  const destroy = () => {
    if (gone) return
    gone = true
    count(-1)
    player.destroy()
  }
  signal.addEventListener('abort', destroy)
  await new Promise<void>((done, lost) => {
    player.on('ready', () => {
      there = true
      done()
    })
    player.on('error', (error) => (there ? failed(error) : lost(error)))
    signal.addEventListener('abort', () => lost(signal.reason))
  }).catch((error) => {
    destroy()
    throw error
  })
  // It can add some while it plays.
  if (warned && player.info!.warnings.length) queueMicrotask(warned)
  let listening: (() => void) | undefined
  const { stats } = runtime
  return {
    seek(frame) {
      at = frame
      player.pause()
      player.seek(frame)
    },
    play(speed) {
      if (!run && !entry.free) player.setSpeed(speed)
      player.play()
    },
    pause: () => player.pause(),
    frame() {
      // Frames cost a message each, so only who asks gets them.
      listening ??= player.on('frame', (frame) => (at = frame))
      return at
    },
    async work() {
      const it = await stats()
      const all = runtimes.get(runtime) || 1
      return it && { frames: it.renders / all, busy: it.busy / all, where: 'worker' }
    },
    get warnings() {
      return player.info!.warnings
    },
    ...(made && { made }),
    ...(told && { set: (name, value) => player.stateMachineSetInput(name, value), fire: (name) => player.stateMachineFireEvent(name) }),
    destroy,
  }
}

async function openBuilt(place: Place, way: Way): Promise<Playing> {
  const made = await builtOf(place.entry, way, place.signal)
  if (made.kind === 'css') return openPage(place, made)
  if (made.kind === 'riv') return openRivBuild(place, made)
  return openBloddie(place, made.kind === 'engine' ? engine : compiled[made.kind], made.url, made)
}

/** CSS that the build has made: a page without scripts, whose animations this one can move. */
async function openPage({ host, entry, signal }: Place, made: Made): Promise<Playing> {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.tabIndex = -1
  frame.title = `${entry.name} as CSS`
  frame.src = made.url
  await new Promise<void>((done, lost) => {
    frame.onload = () => done()
    signal.addEventListener('abort', () => lost(signal.reason))
    host.append(frame)
  })
  const page = frame.contentDocument!
  const length = ((entry.last - entry.first) / entry.rate) * 1000
  const all = () => page.getAnimations().filter(({ timeline }) => timeline === page.timeline)
  const timeOf = (frame: number) => ((frame - entry.first) / entry.rate) * 1000
  return {
    seek: (frame) => all().forEach((it) => {
      it.pause()
      it.currentTime = timeOf(frame)
    }),
    play: (speed) => all().forEach((it) => {
      it.playbackRate = speed
      it.play()
    }),
    pause: () => all().forEach((it) => it.pause()),
    frame: () => entry.first + (((Number(all()[0]?.currentTime ?? 0) % length) / 1000) * entry.rate),
    work: async () => undefined,
    warnings: [],
    made,
    destroy: () => frame.remove(),
  }
}

/** What `bloddie/optimize` has made of a .riv file: the tag for a page, with or without a player. */
async function openRivBuild({ host, entry, signal, failed, heard }: Place, made: Made): Promise<Playing> {
  const [html, runtime] = await Promise.all([fetch(made.url, { signal }).then((it) => it.text()), optimized()])
  signal.throwIfAborted()
  host.innerHTML = html
  const it = host.querySelector<BloddiePlayer>('bloddie-player')!
  const css = it.hasAttribute('data-css')
  if (heard) follow((type: string, handler) => it.addEventListener(type, (event) => handler((event as CustomEvent).detail)), heard)
  if (!css) {
    await new Promise<void>((done, lost) => {
      let there = false
      it.addEventListener('ready', () => {
        there = true
        done()
      })
      it.addEventListener('error', (event) => {
        const error = (event as unknown as CustomEvent<Error>).detail
        if (there) failed(error)
        else lost(error)
      })
      signal.addEventListener('abort', () => lost(signal.reason))
    })
    runtimes.set(runtime, (runtimes.get(runtime) ?? 0) + 1)
  }
  const { player } = it
  const moving = () => it.getAnimations({ subtree: true })
  const length = ((entry.last - entry.first) / entry.rate) * 1000
  let at = entry.first
  return {
    seek(frame) {
      at = frame
      player?.pause()
      player?.seek(frame)
      for (const one of css ? moving() : []) {
        one.pause()
        one.currentTime = ((frame - entry.first) / entry.rate) * 1000
      }
    },
    play(speed) {
      if (!entry.free) player?.set({ speed, loop: true })
      player?.play()
      for (const one of css ? moving() : []) {
        one.playbackRate = speed
        one.play()
      }
    },
    pause() {
      player?.pause()
      if (css) moving().forEach((one) => one.pause())
    },
    ...(heard && { set: (name, value) => player?.stateMachineSetInput(name, value), fire: (name) => player?.stateMachineFireEvent(name) }),
    frame: () => (css ? entry.first + (((Number(moving()[0]?.currentTime ?? 0) % length) / 1000) * entry.rate) : at),
    async work() {
      const all = css ? undefined : await runtime.stats()
      const many = runtimes.get(runtime) || 1
      return all && { frames: all.renders / many, busy: all.busy / many, where: 'worker' }
    },
    warnings: [],
    made,
    destroy() {
      if (!css) runtimes.set(runtime, (runtimes.get(runtime) ?? 1) - 1)
      it.remove()
    },
  }
}

/** Both have the same script with another renderer, and the same name for it on `window`. */
const rives = Object.fromEntries((['canvas', 'webgl2'] as const).map((renderer) => [renderer, once(() => new Promise<any>((done, lost) => {
  if (renderer === 'webgl2' && !new OffscreenCanvas(1, 1).getContext('webgl2')) return lost(new Error('This browser has no WebGL2'))
  const at = (file: string) => npm(`@rive-app/${renderer}`, file)
  document.head.append(Object.assign(document.createElement('script'), {
    src: at('rive.js'),
    onerror: () => lost(new Error('The Rive player cannot be loaded')),
    onload() {
      const { rive } = window as any
      rive.RuntimeLoader.setWasmUrl(at('rive.wasm'))
      rive.RuntimeLoader.setWasmFallbackUrl(at('rive_fallback.wasm'))
      rive.Rive.suppressDeprecationWarnings = Object.values(rive.DeprecationKeys ?? {})
      done(rive)
    },
  }))
}))])) as Record<'canvas' | 'webgl2', () => Promise<any>>

/** Plays what the file starts with, as Bloddie does: its state machine, or else its first animation. */
async function openRive(place: Place, renderer: 'canvas' | 'webgl2'): Promise<Playing> {
  const { host, entry, signal, heard } = place
  const [{ Rive, Layout, Fit, Alignment }, buffer, { machine, clip }] = await Promise.all([rives[renderer](), fetch(urlOf(entry), { signal }).then((it) => it.arrayBuffer()), detailsOf(entry)])
  signal.throwIfAborted()
  const canvas = canvasIn(host)
  let frames = 0
  const player = await new Promise<any>((done, lost) => {
    const it = new Rive({
      canvas, buffer, autoplay: false, autoBind: true, enableRiveAssetCDN: false, layout: new Layout({ fit: Fit.Contain, alignment: Alignment.Center }),
      // Browsers allow about 16 pages of WebGL. Like this all share one.
      useOffscreenRenderer: true,
      ...(entry.free ? { stateMachine: machine } : clip !== undefined && { animations: clip }),
      onLoad: () => done(it),
      onLoadError: () => lost(new Error('Rive cannot load it')),
    })
    signal.addEventListener('abort', () => lost(signal.reason))
  })
  signal.throwIfAborted()
  if (entry.free && heard) {
    const entered = (states: string[]) => states.forEach((state) => heard({ type: 'entered', state: state === 'unknown' ? 'blend' : state }))
    heard({ type: 'started' })
    // It goes to the first ones while it loads, and never tells of that.
    entered(player.animator?.stateMachines?.flatMap((it: any) => it.statesChanged) ?? [])
    player.on('statechange', ({ data }: { data: string[] }) => entered(data))
  }
  player.on('advance', () => void frames++)
  const fit = () => player.resizeDrawingSurfaceToCanvas(Math.min(devicePixelRatio, 2))
  fit()
  const observer = new ResizeObserver(fit)
  observer.observe(canvas)
  const work = async (): Promise<Work> => ({ frames, where: 'page' })
  const destroy = () => {
    observer.disconnect()
    player.cleanup()
  }
  if (entry.free || clip === undefined) {
    const inputs: { name: string; value: Value; fire(): void }[] = (entry.free && player.stateMachineInputs(machine)) || []
    const input = (name: string) => inputs.find((it) => it.name === name)
    if (heard) {
      const values = new Map(inputs.map(({ name, value }) => [name, value]))
      // It does not tell of inputs, which the pointer can change, too.
      player.on('advance', () => {
        for (const { name, value } of inputs) {
          const old = values.get(name)
          if (old === value || value === undefined) continue
          values.set(name, value)
          heard({ type: 'input', name, old: old!, now: value })
        }
      })
    }
    return {
      seek() {}, play: () => player.play(), pause: () => player.pause(), frame: () => entry.first, work, warnings: [], destroy,
      set(name, value) {
        const it = input(name)
        if (it) it.value = value
      },
      fire(name) {
        input(name)?.fire()
        heard?.({ type: 'fired', name })
      },
    }
  }
  const clock = clocked(place, (at) => player.scrub(clip, (entry.first + at) / entry.rate))
  clock.render()
  return {
    ...clock,
    work,
    destroy() {
      clock.stop()
      destroy()
    },
  }
}

async function openLottieWeb({ host, entry, signal, failed, warned }: Place, renderer: 'svg' | 'canvas'): Promise<Playing> {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.tabIndex = -1
  frame.title = `${entry.name} in lottie-web`
  frame.src = '/frame'
  const text = flatOf(entry, signal)
  text.catch(() => {})
  await new Promise<void>((done) => {
    frame.onload = () => done()
    host.append(frame)
  })
  signal.throwIfAborted()
  const { port1: port, port2 } = new MessageChannel()
  const warnings: string[] = []
  let now = { frame: 0, busy: 0, frames: 0 }
  const say = (what: object) => port.postMessage(what)
  let there = false
  const ready = new Promise<void>((done, lost) => {
    const timer = setTimeout(() => lost(new Error('lottie-web does not answer')), 20_000)
    port.onmessage = ({ data }) => {
      if ('ready' in data) {
        there = true
        done()
      } else if ('error' in data) (there ? failed : lost)(new Error(data.error))
      else if ('warning' in data) {
        if (!warnings.includes(data.warning) && warnings.length < 20) warnings.push(data.warning)
        warned?.()
      } else if ('frame' in data) now = data
      if (there || 'error' in data) clearTimeout(timer)
    }
    signal.addEventListener('abort', () => (clearTimeout(timer), lost(signal.reason)))
  })
  ready.catch(() => {})
  frame.contentWindow!.postMessage(null, '*', [port2])
  say({ load: await text, renderer })
  await ready
  const end = entry.last - entry.first
  return {
    // It clears the canvas at the very end.
    seek: (frame) => say({ seek: Math.min(frame - entry.first, end - 0.01) }),
    play: (speed) => say({ play: speed }),
    pause: () => say({ pause: true }),
    frame: () => entry.first + now.frame,
    work: async () => ({ frames: now.frames, busy: now.busy, where: 'page' }),
    warnings,
    destroy() {
      port.close()
      frame.remove()
    },
  }
}

type DotLottieModule = typeof import('@lottiefiles/dotlottie-web')
const dotlottie = once(async () => {
  const it: DotLottieModule = await import(/* @vite-ignore */ npm('@lottiefiles/dotlottie-web', 'dist/index.js'))
  it.DotLottie.setWasmUrl(npm('@lottiefiles/dotlottie-web', 'dist/dotlottie-player.simd.wasm'))
  return it
})

/** For players that draw where they are told to: a clock of our own, which also sees what a frame takes. */
function clocked({ entry, failed }: Place, draw: (at: number) => void) {
  const length = entry.last - entry.first
  let at = 0
  let speed = 1
  let last = 0
  let timer = 0
  const work = { frames: 0, busy: 0, where: 'page' as const }
  const render = () => {
    const start = performance.now()
    try {
      draw(at)
    } catch (error) {
      cancelAnimationFrame(timer)
      failed(error as Error)
    }
    work.busy += performance.now() - start
    work.frames++
  }
  const step = (now: number) => {
    timer = requestAnimationFrame(step)
    at = (at + (Math.max(0, now - last) / 1000) * entry.rate * speed) % length
    last = now
    render()
  }
  const stop = () => cancelAnimationFrame(timer)
  return {
    render,
    stop,
    seek(frame: number) {
      stop()
      at = Math.min(frame - entry.first, length - 0.01)
      render()
    },
    play(wanted: number) {
      stop()
      speed = wanted
      last = performance.now()
      timer = requestAnimationFrame(step)
    },
    pause: stop,
    frame: () => entry.first + at,
    work: async (): Promise<Work> => ({ ...work }),
    warnings: [],
  }
}

/** It says nothing about some archives that it cannot read. */
const MOST_MS = 5000

async function openDotLottie(place: Place): Promise<Playing> {
  const { host, entry, signal, run } = place
  const load = async (data: string | ArrayBuffer) => {
    const { DotLottie } = await dotlottie()
    signal.throwIfAborted()
    host.replaceChildren()
    const player = new DotLottie({ canvas: canvasIn(host), data, loop: true, autoplay: false, renderConfig: { autoResize: true, devicePixelRatio: Math.min(devicePixelRatio, 2) } })
    let timer = 0
    await new Promise<void>((done, lost) => {
      player.addEventListener('load', () => done())
      player.addEventListener('loadError', ({ error }) => lost(error))
      // Before that it is still on its way.
      player.addEventListener('ready', () => (timer = window.setTimeout(() => lost(new Error('dotlottie-web cannot load it, and does not say why')), MOST_MS)))
      signal.addEventListener('abort', () => lost(signal.reason))
    }).catch((error) => {
      player.destroy()
      throw error
    }).finally(() => clearTimeout(timer))
    return player
  }
  const warnings: string[] = []
  const unpacked = () => flatOf(entry, signal).then(load)
  const player = await (entry.path.endsWith('.lottie')
    ? fetch(urlOf(entry), { signal }).then((it) => it.arrayBuffer()).then(load).catch((error: Error) => {
        signal.throwIfAborted()
        warnings.push(`It cannot open the archive, so this is the JSON in it: ${error.message}`)
        return unpacked()
      })
    : unpacked())
  player.addEventListener('renderError', ({ error }) => place.failed(error))
  if (run) return runDotLottie(player, place, run, warnings)
  const clock = clocked(place, (at) => player.setFrame(at))
  clock.render()
  return {
    ...clock,
    warnings,
    destroy() {
      clock.stop()
      player.destroy()
    },
  }
}

function runDotLottie(player: InstanceType<DotLottieModule['DotLottie']>, { entry, signal }: Place, run: Run, warnings: string[]): Playing {
  follow((type: 'stateMachineStart', handler) => player.addEventListener(type, handler), run.told)
  readUrls('thorvg', run, signal)
  let frames = 0
  player.addEventListener('render', () => void frames++)
  const { id, raw } = run.machine
  if (!player.stateMachineLoadData(run.copy?.text ?? JSON.stringify(raw))) {
    player.destroy()
    throw new Error(`dotlottie-web refuses the state machine ${id}`)
  }
  if (!player.stateMachineStart()) run.told({ type: 'error', text: 'It has not started' })
  return {
    seek: (frame) => player.setFrame(frame - entry.first),
    play: () => player.play(),
    pause: () => player.pause(),
    frame: () => entry.first + player.currentFrame,
    work: async () => ({ frames, where: 'page' }),
    warnings,
    set(name, value) {
      if (typeof value === 'boolean') player.stateMachineSetBooleanInput(name, value)
      else if (typeof value === 'number') player.stateMachineSetNumericInput(name, value)
      else player.stateMachineSetStringInput(name, value)
    },
    fire: (name) => player.stateMachineFireEvent(name),
    destroy: () => player.destroy(),
  }
}

/** Skottie has one heap for all animations. A file that breaks it takes the others along, so those open again in a new one. */
interface Kit {
  kit: any
  /** What draws in it, and how each is told that it is gone. */
  users: Map<object, () => void>
}
let current: Promise<Kit> | undefined
const script = once(() => new Promise<void>((done, lost) => {
  document.head.append(Object.assign(document.createElement('script'), { src: npm('canvaskit-wasm', 'bin/full/canvaskit.js'), onload: () => done(), onerror: () => lost(new Error('canvaskit cannot be loaded')) }))
}))
const canvasKit = () => (current ??= script().then(async () => ({ kit: await (window as any).CanvasKitInit({ locateFile: (file: string) => npm('canvaskit-wasm', `bin/full/${file}`) }), users: new Map() })))

async function openSkottie(place: Place): Promise<Playing> {
  const { host, entry, signal, failed } = place
  const [{ kit, users }, text] = await Promise.all([canvasKit(), flatOf(entry, signal)])
  signal.throwIfAborted()
  const me = {}
  /** A trap leaves the heap in a state that nobody knows. */
  const guarded = <T>(work: () => T): T => {
    try {
      return work()
    } catch (error) {
      if (error instanceof WebAssembly.RuntimeError) {
        current = undefined
        users.delete(me)
        const others = [...users.values()]
        users.clear()
        others.forEach((gone) => gone())
      }
      throw error
    }
  }
  const animation = guarded(() => kit.MakeManagedAnimation(withGlyphs(text)))
  if (!animation) throw new Error('Skottie refuses the file')
  const canvas = canvasIn(host)
  let surface: any
  const clock = clocked(place, (at) => guarded(() => {
    surface ??= kit.MakeSWCanvasSurface(canvas)
    const to = surface.getCanvas()
    to.clear(kit.TRANSPARENT)
    animation.seekFrame(at)
    const [w, h] = [canvas.width, canvas.height]
    const scale = Math.min(w / entry.width, h / entry.height)
    const [left, top] = [(w - entry.width * scale) / 2, (h - entry.height * scale) / 2]
    animation.render(to, kit.LTRBRect(left, top, w - left, h - top))
    surface.flush()
  }))
  const observer = sized(canvas, () => {
    surface?.delete()
    surface = undefined
    clock.render()
  })
  const close = () => {
    clock.stop()
    observer.disconnect()
  }
  users.set(me, () => {
    close()
    failed(new Again('Another file has broken Skottie'))
  })
  clock.render()
  return {
    ...clock,
    destroy() {
      close()
      // What is broken cannot be tidied up.
      if (!users.delete(me)) return
      surface?.delete()
      animation.delete()
    },
  }
}

/** It was not this file's fault, and it can be opened once more. */
export class Again extends Error {}

/**
 * Skottie leaves the letters in a file alone unless one of them is a composition, and looks for fonts that are not there.
 * With an empty one of those it takes them.
 */
function withGlyphs(text: string): string {
  const lottie = JSON.parse(text)
  const first = Array.isArray(lottie.chars) && lottie.chars[0]
  if (!first) return text
  lottie.chars.push({ t: 1, ch: '\uFFFE', fFamily: first.fFamily, style: first.style, size: 100, w: 0, data: {} })
  return JSON.stringify(lottie)
}

/** Fails with what the player says. Whatever it has put into the page by then is gone. */
export async function open(name: PlayerName, place: Place): Promise<Playing> {
  try {
    switch (name) {
      case 'engine': return await openBloddie(place, formatOf(place.entry) === 'rive' ? riv : engine, urlOf(place.entry))
      case 'build': return await openBuilt(place, 'auto')
      case 'css': case 'raster': case 'canvas': return await openBuilt(place, name)
      case 'lottie-svg': return await openLottieWeb(place, 'svg')
      case 'lottie-canvas': return await openLottieWeb(place, 'canvas')
      case 'thorvg': return await openDotLottie(place)
      case 'skottie': return await openSkottie(place)
      case 'rive-canvas': return await openRive(place, 'canvas')
      case 'rive-webgl2': return await openRive(place, 'webgl2')
    }
  } catch (error) {
    place.host.replaceChildren()
    throw error instanceof Error ? error : new Error(String(error))
  }
}
