/**
 * Runs in the page. One adapter per player, each driving it the way its own loop does, one given
 * frame at a time. `draw` ends when the player's script is done; the browser may still have work left,
 * which `cpu` in frames.ts accounts for.
 */
import { Engine, type EngineImage } from "../src/engine.ts"

export interface Drawing {
  draw(frame: number): void | Promise<void>
  /** For a player with a clock of its own: plays one frame of the file per display refresh from `frame` on, for `count` of them. */
  play?(frame: number, count: number): Promise<void>
  /** For a player that draws in a worker: ends when it has drawn, and answers what it has done so far. */
  settle?(): Promise<{ wakeups: number; renders: number }>
}

export interface Subject {
  url: string
  /** Frames per second of the file. */
  rate: number
  w: number
  h: number
  /** The file's in point. Players number frames from 0. */
  first: number
  stage: HTMLElement
}

/** Of a browser without a display, and of most displays. */
export const REFRESH = 60

type Adapter = (subject: Subject) => Promise<Drawing>

export const players: Record<string, Adapter> = {
  /** As shipped, in its worker, playing by its own clock. Telling it every frame would wake up the page as well. */
  async bloddie({ url, rate, w, h, first, stage }) {
    const { Player, stats } = await load("/player/index.js")
    const target = canvas(stage, w, h)
    const player = new Player(target, { src: url, loop: true, speed: REFRESH / rate })
    await new Promise((resolve, reject) => {
      player.on("ready", resolve)
      player.on("error", reject)
    })
    return {
      draw: (frame) => player.seek(first + frame),
      async play(frame, count) {
        player.seek(first + frame)
        player.play()
        await new Promise((resolve) => setTimeout(resolve, (count * 1000) / REFRESH))
        player.pause()
      },
      async settle() {
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
        return stats()
      },
    }
  },

  /** The same engine on the page's thread, for what drawing takes there. */
  async "bloddie page"({ url, w, h, first, stage }) {
    const engine = new Engine(await WebAssembly.compileStreaming(fetch("/player/engine.whole.wasm")))
    const animation = engine.load(await bytes(url))
    for (const [index, source] of animation.imageSources().entries()) if (source.startsWith("data:")) animation.supply(index, await decode(source))
    animation.resize({ w, h })
    const context = canvas(stage, w, h).getContext("2d")!
    let fresh = true
    return {
      draw(frame) {
        const px = animation.draw(first + frame, fresh)
        fresh = false
        const [x, y, dw, dh] = animation.damage()
        if (dw) context.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, px.length), w, h), 0, 0, x, y, dw, dh)
      },
    }
  },

  /** Compiled by the build and drawn on a 2D canvas, in its worker. */
  tiny: (subject) => tiny(subject, "worker.js"),
  /** The same, but blood/tiny draws its pixels. */
  "tiny raster": (subject) => tiny(subject, "worker.raster.js"),

  /** The same on the page's thread. */
  async "tiny page"({ w, h, first, stage }) {
    const { read } = await load("/tiny/draw.js")
    if (!(await (await fetch("/fl/info.json")).json()).fits) throw new Error("it does not fit")
    const data = (await fetch("/fl/a.fl")).body!.pipeThrough(new DecompressionStream("deflate-raw"))
    const scene = read(new Uint8Array(await new Response(data).arrayBuffer()))
    await scene.images
    const context = canvas(stage, w, h).getContext("2d")!
    const k = Math.min(w / scene.width, h / scene.height)
    return {
      draw(frame) {
        scene.draw(context, Math.min(first + frame, scene.last - 0.002), [k, 0, 0, k, (w - scene.width * k) / 2, (h - scene.height * k) / 2])
      },
    }
  },

  /** The shipped element, worker and all. Only for page loads: it decides itself when to draw. */
  async "bloddie element"({ url, w, h, stage }) {
    await load("/player/element.js")
    const player = document.createElement("bloddie-player") as any
    player.setAttribute("src", url)
    // A player that stands still reports no frames.
    player.setAttribute("autoplay", "")
    size(player, w, h)
    const drawn = new Promise((resolve, reject) => {
      player.addEventListener("frame", resolve, { once: true })
      player.addEventListener("error", (e: any) => reject(e.detail ?? e))
    })
    stage.append(player)
    await drawn
    return { draw() {} }
  },

  "lottie-web svg": (subject) => lottieWeb(subject, "svg"),
  "lottie-web canvas": (subject) => lottieWeb(subject, "canvas"),
  "skottie cpu": (subject) => skottie(subject, "MakeSWCanvasSurface"),
  "skottie webgl": (subject) => skottie(subject, "MakeWebGLCanvasSurface"),

  async "dotlottie-web"({ url, w, h, stage }) {
    const { DotLottie } = await load("/npm/@lottiefiles/dotlottie-web/dist/index.js")
    DotLottie.setWasmUrl("/npm/@lottiefiles/dotlottie-web/dist/dotlottie-player.simd.wasm")
    const player = new DotLottie({
      canvas: canvas(stage, w, h), data: await (await fetch(url)).text(),
      autoplay: false, renderConfig: { autoResize: false, devicePixelRatio: 1 },
    })
    await new Promise((resolve, reject) => {
      player.addEventListener("load", resolve)
      player.addEventListener("loadError", (e: any) => reject(e.error))
    })
    return { draw: (frame) => player.setFrame(frame) }
  },

  "thorvg sw": (subject) => thorvg(subject, "sw"),
  "thorvg sw-lite": (subject) => thorvg(subject, "sw-lite"),

  /** Nothing, to subtract what an idle page costs. */
  idle: async () => ({ draw() {} }),
}

async function tiny({ w, h, stage }: Subject, script: string): Promise<Drawing> {
  // Counts the frames it takes on, apart from the one that shows a new size. It draws in each of them.
  const code = `let n = 0
    const { requestAnimationFrame: ask } = self
    self.requestAnimationFrame = (f) => ask((t) => { n++; f(t) })
    addEventListener("message", (e) => { if (e.data === "count") { e.stopImmediatePropagation(); postMessage(n) } })
    await import("${location.origin}/tiny/${script}")
    postMessage(-1)`
  const worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), { type: "module" })
  const loaded = new Promise((resolve) => worker.addEventListener("message", (e) => e.data === 1 && resolve(0)))
  const answer = () => new Promise<number>((resolve, reject) => {
    worker.onmessage = (e) => resolve(e.data)
    worker.onerror = (e) => reject(new Error(e.message))
  })
  await answer()
  const target = canvas(stage, w, h).transferControlToOffscreen()
  const { fits } = await (await fetch("/fl/info.json")).json()
  if (!fits) throw new Error("it does not fit")
  worker.postMessage({ id: 1, canvas: target, src: `${location.origin}/fl/a.fl`, playing: false, visible: true, width: w, height: h }, [target])
  const seek = (frame: number, playing: boolean) => worker.postMessage({ id: 1, seek: (frame + 0.001) / REFRESH, playing })
  const count = async () => {
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
    const n = answer()
    worker.postMessage("count")
    const wakeups = await n
    return { wakeups, renders: wakeups }
  }
  await loaded
  return {
    draw: (frame) => seek(frame, false),
    async play(frame, count) {
      seek(frame, true)
      await new Promise((resolve) => setTimeout(resolve, (count * 1000) / REFRESH))
      worker.postMessage({ id: 1, playing: false })
    },
    settle: count,
  }
}

async function lottieWeb({ url, w, h, stage }: Subject, renderer: string): Promise<Drawing> {
  await script(`/npm/lottie-web/build/player/lottie_${renderer}.min.js`)
  size(stage, w, h)
  const animation = (window as any).lottie.loadAnimation({ container: stage, renderer, path: url, loop: false, autoplay: false })
  await new Promise((resolve) => animation.addEventListener("DOMLoaded", resolve))
  return { draw: (frame) => animation.goToAndStop(frame, true) }
}

async function skottie({ url, w, h, stage }: Subject, makeSurface: string): Promise<Drawing> {
  await script("/npm/canvaskit-wasm/bin/full/canvaskit.js")
  const kit = await (window as any).CanvasKitInit({ locateFile: (f: string) => `/npm/canvaskit-wasm/bin/full/${f}` })
  const animation = kit.MakeManagedAnimation(await (await fetch(url)).text())
  const surface = kit[makeSurface](canvas(stage, w, h))
  const target = surface.getCanvas()
  const bounds = kit.LTRBRect(0, 0, w, h)
  return {
    draw(frame) {
      animation.seekFrame(frame)
      target.clear(kit.TRANSPARENT)
      animation.render(target, bounds)
      surface.flush()
    },
  }
}

async function thorvg({ url, w, h, stage }: Subject, build: string): Promise<Drawing> {
  await load(`/npm/@thorvg/lottie-player/dist/${build}/lottie-player.esm.js`)
  const player = document.createElement("lottie-player") as any
  player.wasmUrl = `/npm/@thorvg/lottie-player/dist/${build}/thorvg.wasm`
  size(player, w, h)
  stage.append(player)
  const loaded = new Promise((resolve, reject) => {
    player.addEventListener("load", resolve)
    player.addEventListener("error", () => reject(new Error("thorvg cannot load the file")))
  })
  await player.updateComplete
  await player.load(await (await fetch(url)).json())
  await loaded
  return { draw: (frame) => player.seek(frame) }
}

async function decode(source: string): Promise<EngineImage> {
  const bitmap = await createImageBitmap(await (await fetch(source)).blob())
  const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!
  context.drawImage(bitmap, 0, 0)
  const { width, height, data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
  return { w: width, h: height, rgba: new Uint8Array(data.buffer) }
}

function canvas(stage: HTMLElement, width: number, height: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement("canvas"), { width, height })
  stage.append(c)
  return c
}

function size(element: HTMLElement, w: number, h: number): void {
  Object.assign(element.style, { display: "block", width: `${w}px`, height: `${h}px` })
}

const bytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer())
/** Keeps the type checker from resolving paths that only exist on the server. */
const load = (path: string): Promise<any> => import(path)

function script(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    document.head.append(Object.assign(document.createElement("script"), { src, onload: () => resolve(), onerror: reject }))
  })
}
