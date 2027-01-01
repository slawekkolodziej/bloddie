/**
 * Runs in a page of its own for each player, so that none finds what another has left behind. Every player is used as its documentation
 * says, with its own clock, at the same size and with the same number of pixels.
 */
export type Format = 'lottie-css' | 'lottie' | 'lottie-full' | 'rive'
/** A file as it is, and the tag that Bloddie's build makes of it. `machine` is its state machine that plays it, or empty if none does. */
export interface Film { name: string; file: string; tag: string; machine?: string; head?: string; firstTag?: string; playerTag?: string; playerHead?: string; playerFirstTag?: string }
export type Shown = Record<Format, Film[]>

/** What the stage needs to steer a player, where the player has it. `part` is 0 at the first frame and 1 at the last. */
export interface Steer {
  run?(on: boolean): void
  seek?(part: number): void
  at?(): number
  /** An input of a state machine. A trigger or an event has no value. */
  set?(name: string, value?: boolean | number | string): void
}
/** CSS can keep moving between page callbacks. The browser has no frame counter for it. */
type Running = Steer & { drawn?(): number | Promise<number>; among?(): Promise<number> }
/** Starts one animation in each cell. Ends when all have loaded. */
type Start = (cells: HTMLElement[], films: Film[]) => Promise<Running>

/** No player gets more than this: three pixels for one would triple the work of those that take all they can get. */
const ratio = Math.min(devicePixelRatio, 2)
/** A first visit has a path of its own, so that nothing is in the cache. */
const home = /^\/bench\/(fresh\/\w+\/)?/.exec(location.pathname)?.[0] ?? '/bench/'
const canvasIn = (cell: HTMLElement) => cell.appendChild(document.createElement('canvas'))
const load = (url: string) => import(/* @vite-ignore */ url)
const script = (src: string) => new Promise<void>((done, lost) => document.head.append(Object.assign(document.createElement('script'), { src, onload: () => done(), onerror: () => lost(new Error(`${src} cannot be loaded`)) })))
const each = <T>(cells: HTMLElement[], films: Film[], one: (cell: HTMLElement, film: Film) => Promise<T> | T) => Promise.all(cells.map((cell, i) => one(cell, films[i % films.length]!)))

type Ours = import('bloddie').Player
function ours(all: Ours[]): Steer {
  const span = ({ info }: Ours) => [info!.firstFrame, info!.lastFrame - info!.firstFrame || 1] as const
  let frame: number | undefined
  return {
    run: (on) => all.forEach((it) => on ? it.play() : it.pause()),
    seek: (part) => all.forEach((it) => it.seek(span(it)[0] + part * span(it)[1])),
    at() {
      // The worker only reports its frames to somebody who asks.
      if (frame === undefined) all[0]!.on('frame', (now) => (frame = now))
      return ((frame ??= span(all[0]!)[0]) - span(all[0]!)[0]) / span(all[0]!)[1]
    },
  }
}

const bloddie: Start = async (cells, films) => {
  const { Player, stats } = await load(`${home}bloddie/index.js`)
  const all = await each(cells, films, (cell, { file }) => new Promise<Ours>((done, lost) => {
    const player = new Player(canvasIn(cell), { src: file, autoplay: true, loop: true, adaptiveResolution: false, reducedMotion: 'ignore' })
    player.on('ready', () => done(player))
    player.on('error', lost)
  }))
  return { drawn: async () => (await stats()).renders, among: async () => (await stats()).playing, ...ours(all) }
}

const built: Start = async (cells, films) => {
  const cssCells: HTMLElement[] = [], wasmCells: HTMLElement[] = []
  const all = each(cells, films, (cell, { tag }) => {
    if (tag) cell.innerHTML = tag
    const el = cell.firstElementChild! as HTMLElement & { player?: Ours; past?: Map<string, unknown> }
    if (el.hasAttribute('data-css')) {
      cssCells.push(el)
      return Promise.resolve()
    }
    wasmCells.push(el)
    return new Promise<void>((done, lost) => {
      if (el.player?.info || el.past?.has('ready')) return done()
      el.addEventListener('ready', () => done())
      el.addEventListener('error', (event) => lost((event as unknown as CustomEvent).detail))
    })
  })
  // Pure CSS animations need no player script at all.
  let stats: (() => Promise<{ renders: number; playing: number }>) | undefined
  if (wasmCells.length) {
    // Single-animation pages already have the build plugin's own page script in <head>; reuse that exact module instead of loading optimized.js.
    const plugin = document.querySelector<HTMLScriptElement>('script[data-bloddie],script[data-bloddie-riv]')
    ;({ stats } = await load(plugin ? plugin.src : `${home}bloddie/optimized.js`))
  }
  await all
  const wasmPlayers = wasmCells.map((el) => (el as unknown as { player: Ours }).player)
  const wasmSteer = wasmPlayers.length ? ours(wasmPlayers) : undefined
  const cssAnims = () => cssCells.flatMap((el) => el.getAnimations({ subtree: true }))
  // A partial count would also give the wrong average for a mix of CSS and worker animations.
  const count = cssCells.length ? undefined : stats
  return {
    drawn: count && (async () => (await count()).renders),
    among: count && (async () => (await count()).playing),
    run(on) {
      wasmSteer?.run?.(on)
      cssAnims().forEach((a) => (on ? a.play() : a.pause()))
    },
    seek(part) {
      wasmSteer?.seek?.(part)
      cssAnims().forEach((a) => {
        const dur = Number(a.effect?.getComputedTiming().duration || 0)
        if (dur > 0) a.currentTime = part * dur
      })
    },
    at() {
      if (wasmSteer?.at) return wasmSteer.at()
      const a = cssCells[0]?.getAnimations({ subtree: true })[0], dur = Number(a?.effect?.getComputedTiming().duration || 0)
      return dur > 0 ? ((Number(a!.currentTime) || 0) % dur) / dur : 0
    },
  }
}

const lottieWeb = (renderer: 'svg' | 'canvas', file = 'lottie.min.js'): Start => async (cells, films) => {
  await script(`${home}npm/lottie-web/${file}`)
  let drawn = 0
  const all = await each(cells, films, (container, { file: path }) => new Promise<any>((done, lost) => {
    const it = (window as any).lottie.loadAnimation({ container, renderer, path, loop: true, autoplay: true, ...(renderer === 'canvas' && { rendererSettings: { dpr: ratio } }) })
    // Without a library for sounds it fails at the first one, so it gets silent ones.
    it.audioController?.setAudioFactory(() => ({ play() {}, pause() {}, seek() {}, rate() {}, volume() {}, setVolume() {}, playing: () => true }))
    it.addEventListener('DOMLoaded', () => done(it))
    it.addEventListener('data_failed', () => lost(new Error(`${path} cannot be loaded`)))
    it.addEventListener('enterFrame', () => void drawn++)
  }))
  return {
    drawn: () => drawn,
    run: (on) => all.forEach((it) => on ? it.play() : it.pause()),
    seek: (part) => all.forEach((it) => it.goToAndStop(part * (it.totalFrames - 1), true)),
    at: () => all[0].currentFrame / (all[0].totalFrames - 1 || 1),
  }
}

const dotLottie = (name: 'DotLottie' | 'DotLottieWorker'): Start => async (cells, films) => {
  const at = (file: string) => new URL(`${home}npm/@lottiefiles/dotlottie-web/${file}`, location.href).href
  const { [name]: Player } = await load(at('index.js'))
  Player.setWasmUrl(at('dotlottie-player.simd.wasm'))
  if (name === 'DotLottieWorker') Player.setWorkerUrl(at('dotlottie.worker.js'))
  let drawn = 0
  const all = await each(cells, films, (cell, { file, machine }) => new Promise<any>((done, lost) => {
    const canvas = canvasIn(cell)
    // With a state machine it reports no frames. On the page they can be counted where it draws, in its worker they can't.
    const context = machine && name === 'DotLottie' ? canvas.getContext('2d') : null
    if (context) context.putImageData = (...it: unknown[]) => (drawn++, CanvasRenderingContext2D.prototype.putImageData.apply(context, it as never))
    const player = new Player({ canvas, src: new URL(file, location.href).href, autoplay: true, loop: true, ...(machine && { stateMachineId: machine }), renderConfig: { autoResize: true, devicePixelRatio: ratio } })
    player.addEventListener('load', () => done(player))
    player.addEventListener('loadError', ({ error }: { error: Error }) => lost(error))
    if (!context) player.addEventListener('render', () => void drawn++)
  }))
  return {
    drawn: () => drawn,
    run: (on) => all.forEach((it) => on ? it.play() : it.pause()),
    seek: (part) => all.forEach((it) => it.setFrame(part * (it.totalFrames - 1))),
    set: (name, value) => all.forEach((it) => value === undefined ? it.stateMachineFireEvent(name) : it[`stateMachineSet${({ boolean: 'Boolean', number: 'Numeric' } as Record<string, string>)[typeof value] ?? 'String'}Input`](name, value)),
    at: () => all[0].currentFrame / (all[0].totalFrames - 1 || 1),
  }
}

/** Its own player, whose engine dotlottie-web has, too. */
const thorvg: Start = async (cells, films) => {
  const at = (file: string) => new URL(`${home}npm/@thorvg/lottie-player/${file}`, location.href).href
  // It takes three quarters of what is above 1. With this it has as many pixels as the others.
  Object.defineProperty(window, 'devicePixelRatio', { value: 1 + (ratio - 1) / 0.75 })
  await load(at('lottie-player.esm.js'))
  let drawn = 0
  const all = await each(cells, films, (cell, { file: src }) => new Promise<any>((done, lost) => {
    const player = Object.assign(document.createElement('lottie-player'), { wasmUrl: at('thorvg.wasm'), src, autoPlay: true, loop: true })
    player.addEventListener('load', () => done(player))
    player.addEventListener('error', () => lost(new Error(`${src} cannot be loaded`)))
    player.addEventListener('frame', () => void drawn++)
    cell.append(player)
  }))
  return {
    drawn: () => drawn,
    run: (on) => all.forEach((it) => on ? it.play() : it.pause()),
    seek: (part) => all.forEach((it) => it.seek(part * it.totalFrame)),
    at: () => all[0].currentFrame / (all[0].totalFrame || 1),
  }
}

/** It has no player for the web, only what draws a frame. So the clock is ours. */
const skottie: Start = async (cells, films) => {
  const at = (file: string) => `${home}npm/canvaskit-wasm/${file}`
  await script(at('canvaskit.js'))
  const kit = await (window as any).CanvasKitInit({ locateFile: at })
  // Browsers allow about 16 canvases with WebGL, so all are drawn in one and copied from there, as Rive's player does it.
  const { clientWidth, clientHeight } = cells[0]!, room = Object.assign(document.createElement('canvas'), { width: Math.round(clientWidth * ratio), height: Math.round(clientHeight * ratio) }), { width, height } = room
  const surface = kit.MakeWebGLCanvasSurface(room), to = surface.getCanvas()
  let drawn = 0, time = 0, from = 0, last = 0, on = true, stale = false, length = 1
  const draws = await each(cells, films, async (cell, { file }) => {
    const animation = kit.MakeManagedAnimation(await (await fetch(file)).text()), context = Object.assign(canvasIn(cell), { width, height }).getContext('2d')!
    const [wide, high] = animation.size(), scale = Math.min(width / wide, height / high), x = (width - wide * scale) / 2, y = (height - high * scale) / 2
    const box = kit.LTRBRect(x, y, width - x, height - y)
    length = animation.duration()
    return () => {
      to.clear(kit.TRANSPARENT)
      animation.seek((from + time / 1000 / animation.duration()) % 1)
      animation.render(to, box)
      surface.flush()
      context.clearRect(0, 0, width, height)
      context.drawImage(room, 0, 0)
      drawn++
    }
  })
  const step = (now: number) => {
    requestAnimationFrame(step)
    if (on) time += now - (last || now)
    last = now
    if (!on && !stale) return
    stale = false
    for (const draw of draws) draw()
  }
  requestAnimationFrame(step)
  return {
    drawn: () => drawn,
    run: (now) => void (on = now),
    seek: (part) => void (from = part, time = 0, stale = true),
    at: () => (from + time / 1000 / length) % 1,
  }
}

const rive = (build: 'canvas' | 'webgl2'): Start => async (cells, films) => {
  const at = (file: string) => `${home}npm/@rive-app/${build}/${file}`
  await script(at('rive.js'))
  const { Rive, RuntimeLoader, Layout, Fit, Alignment } = (window as any).rive
  RuntimeLoader.setWasmUrl(at('rive.wasm'))
  RuntimeLoader.setWasmFallbackUrl(at('rive_fallback.wasm'))
  let drawn = 0
  const all = await each(cells, films, (cell, { name, file: src, machine = machines[name] }) => new Promise<any>((done, lost) => {
    const it = new Rive({
      src, canvas: canvasIn(cell), autoplay: true, autoBind: true, layout: new Layout({ fit: Fit.Contain, alignment: Alignment.Center }),
      // Browsers allow about 16 canvases with WebGL. With this, Rive's own answer to that, all share one.
      useOffscreenRenderer: true,
      ...(machine && { stateMachine: machine }),
      onLoad: () => {
        it.resizeDrawingSurfaceToCanvas(ratio)
        done(it)
      },
      onLoadError: () => lost(new Error(`${src} cannot be loaded`)),
      onAdvance: () => void drawn++,
    })
  }))
  const inputs = (it: any): any[] => it.playingStateMachineNames.concat(it.pausedStateMachineNames).flatMap((name: string) => it.stateMachineInputs(name))
  return {
    drawn: () => drawn,
    run: (on) => all.forEach((it) => on ? it.play() : it.pause()),
    set: (name, value) => all.flatMap(inputs).filter((it) => it.name === name).forEach((it) => value === undefined ? it.fire() : (it.value = value)),
  }
}
/** Rive only starts a state machine if one names it. Bloddie takes the first by itself. */
const machines: Record<string, string> = { truck: 'drive', birb: 'birb', apple: 'Apple', jigsaw: 'State Machine 1' }

const builtPlayer: Start = (cells, films) => built(cells, films.map((f) => ({ ...f, tag: f.tag ? (f.playerTag ?? f.tag) : '' })))

const contestants = {
  bloddie, built, 'built-player': builtPlayer, 'lottie-svg': lottieWeb('svg'), 'lottie-canvas': lottieWeb('canvas'), 'lottie-light': lottieWeb('svg', 'lottie_light.min.js'), dotlottie: dotLottie('DotLottie'), 'dotlottie-worker': dotLottie('DotLottieWorker'), thorvg, skottie, 'rive-canvas': rive('canvas'), 'rive-webgl2': rive('webgl2'),
} satisfies Record<string, Start>
export type Name = keyof typeof contestants

export interface Measured {
  /** Times a second that the page could draw. */
  page: number
  /** Average frames per second per animation, or null when the browser doesn't report frames. */
  frames: number | null
  /** Milliseconds of each second in which the page has no time for anything else: scripts, styles, layout and painting. */
  busy: number
  /** The longest time without a new picture, in milliseconds. */
  gap: number
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
/** What comes after the browser has drawn: the first message that the page gets. */
const { port1, port2 } = new MessageChannel()
let began = 0, spent = 0, calls = 0, ticks = 0, last = 0, gap = 0
port1.onmessage = () => { spent += performance.now() - began }
/** Asked first, before any player, so it is also called first each time. */
function meter(now: number) {
  requestAnimationFrame(meter)
  began = performance.now()
  calls++
  ticks++
  gap = Math.max(gap, now - last)
  last = now
  port2.postMessage(0)
}
requestAnimationFrame(meter)

let running: Running = { drawn: () => 0 }, many = 1

/** For CSS we can wait for a rendering opportunity, but we can't count what the compositor presents. */
async function started({ drawn }: Running, n: number) {
  if (!drawn) await new Promise(requestAnimationFrame)
  else while (await drawn() < n) await new Promise(requestAnimationFrame)
}

/** In ms, from when the page was asked for. */
export interface First { seen: number; moves: number }
/** For a page that has its one animation already. */
async function first(name: Name, film: Film): Promise<First> {
  const one = await contestants[name]([document.querySelector<HTMLElement>('body > div')!], [{ ...film, file: film.file.replace('/bench/', home) }])
  await started(one, 1)
  await new Promise(requestAnimationFrame)
  const moves = performance.now()
  // There is nothing else on the page, so this is the picture in the HTML. What draws on a canvas is not always in it.
  return { seen: document.querySelector('img,svg') && performance.getEntriesByName('first-contentful-paint')[0]?.startTime || moves, moves }
}
const { player, film } = document.body.dataset

const contest = {
  first: player ? first(player as Name, JSON.parse(film!)) : undefined,
  /** Fills the page with `n` animations, and says how long that took, until the last one has drawn. */
  async start(name: Name, films: Film[], n: number): Promise<number> {
    // As many across as leaves the least room empty. In the square of the benchmark that is the root of `n`.
    const across = Math.round(Math.sqrt(n * innerWidth / innerHeight)) || 1, down = Math.ceil(n / across), from = performance.now()
    document.body.style.cssText = `grid-template:repeat(${down},minmax(0,1fr))/repeat(${across},minmax(0,1fr))`
    const cells = Array.from({ length: n }, () => document.body.appendChild(document.createElement('div')))
    many = n
    running = await contestants[name](cells, films)
    await started(running, n)
    return performance.now() - from
  },
  async measure(ms: number): Promise<Measured> {
    const { drawn } = running, before = await drawn?.(), from = performance.now()
    spent = calls = gap = 0
    last = from
    await pause(ms)
    const seconds = (performance.now() - from) / 1000, page = calls / seconds, busy = spent / seconds
    return { page, busy, gap, frames: drawn && before !== undefined ? (await drawn() - before) / many / seconds : null }
  },
  /** For the stage, which shows what the visitor chooses and never measures like the benchmark. */
  steer: () => running,
  /** Times that the display has called this page so far. */
  ticks: () => ticks,
  /** How many frames each animation draws while the page works for so long. */
  async block(ms: number): Promise<number | null> {
    if (!running.drawn) return null
    const drawn = await running.drawn(), until = performance.now() + ms
    while (performance.now() < until);
    // What a worker has said in the meantime is still on its way.
    for (let i = 0; i < 3; i++) await pause(0)
    return (await running.drawn() - drawn) / many
  },
}
export type Contest = typeof contest
Object.assign(window, { contest })
