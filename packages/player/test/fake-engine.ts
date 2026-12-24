/**
 * A stand-in for engine.wasm that is easy to look through: frame `n` is a solid color with `n` in its
 * red channel, and a file can ask for trouble with `"fake": { ... }`. See `file()` in helpers.ts.
 */
import type { Exports } from '../src/worker/engine.ts'

export interface Trouble {
  /** Traps in this call... */
  trap?: 'load' | 'tick' | 'render'
  /** ...once this frame is reached. */
  at?: number
  /** Takes every other animation down with it. */
  fatal?: boolean
  /** Milliseconds one frame takes to draw. */
  slow?: number
  /** Frames before this one are empty. */
  blankBefore?: number
}

interface Anim {
  json: any
  trouble: Trouble
  lo: number
  hi: number
  frame: number
  speed: number
  loops: number
  done: number
  playing: boolean
  last: number | undefined
  drawn: number
  width: number
  height: number
}

export function fakeEngine(): Exports {
  const memory = new WebAssembly.Memory({ initial: 1, maximum: 16384 })
  const free = new Map<number, number[]>()
  const anims: (Anim | undefined)[] = []
  let top = 16
  let dead = false

  const alloc = (size: number) => {
    const reused = free.get(size)?.pop()
    if (reused) return reused
    const ptr = top
    top = (top + size + 15) & ~15
    const missing = top - memory.buffer.byteLength
    if (missing > 0) memory.grow(Math.ceil(missing / 65536))
    return ptr
  }
  const get = (id: number) => (dead ? undefined : anims[id])
  const bytes = (ptr: number, len: number) => new Uint8Array(memory.buffer, ptr, len)
  const trap = (a: Anim, where: Trouble['trap']) => {
    if (a.trouble.trap !== where || a.frame < (a.trouble.at ?? 0)) return
    dead ||= !!a.trouble.fatal
    throw new WebAssembly.RuntimeError(a.trouble.fatal ? 'memory access out of bounds' : 'unreachable')
  }

  return {
    memory,
    blood_alloc: alloc,
    blood_free: (ptr, len) => void free.set(len, [...(free.get(len) ?? []), ptr]),
    bl_engine_new: () => 1n,
    bl_have: () => 0,
    bl_needs: (_, id) => (get(id) ? 0 : -1),
    bl_load(_, ptr, len) {
      let json: any
      try {
        json = JSON.parse(new TextDecoder().decode(bytes(ptr, len).slice()))
      } catch {
        return -2
      }
      const a: Anim = {
        json,
        trouble: json.fake ?? {},
        lo: json.ip,
        hi: json.op,
        frame: json.ip,
        speed: 1,
        loops: 0,
        done: 0,
        playing: false,
        last: undefined,
        drawn: NaN,
        width: 0,
        height: 0,
      }
      trap(a, 'load')
      return anims.push(a) - 1
    },
    bl_unload(_, id) {
      anims[id] = undefined
      return 0
    },
    bl_info(_, id, out) {
      const a = get(id)
      if (!a) return -1
      const { w, h, fr, ip, op, assets = [], markers = [] } = a.json
      new Float32Array(memory.buffer, out, 9).set([w, h, fr, ip, op, assets.length, markers.length, 0, 0])
      return 0
    },
    bl_string(_, id, kind, index, out, room, nums) {
      const { assets = [], markers = [] } = get(id)!.json
      const [text, x, y] =
        kind === 0
          ? [(assets[index].u ?? '') + assets[index].p, assets[index].w, assets[index].h]
          : [markers[index].cm, markers[index].tm, markers[index].dr]
      const data = new TextEncoder().encode(text)
      if (data.length <= room) bytes(out, data.length).set(data)
      new Float32Array(memory.buffer, nums, 2).set([x, y])
      return data.length
    },
    bl_image(_, id, index, w, height, rgba, len) {
      if (len) console.log(`decoded ${w}x${height}`)
      Object.assign(get(id)!.json.assets[index], { rgba: len ? [...bytes(rgba, 4)] : undefined, decoded: [w, height] })
      get(id)!.drawn = NaN
      return 0
    },
    bl_image_share(_, id, index, other, otherIndex) {
      const from = get(other)!.json.assets[otherIndex]
      Object.assign(get(id)!.json.assets[index], { rgba: from.rgba, decoded: from.decoded })
      return 0
    },
    bl_images(_, id, frame, out, n) {
      // Assets are as large on the canvas as in the file, scaled with it, in frames `from` to before `to`.
      const a = get(id)
      if (!a) return -1
      const { w, assets } = a.json
      const sizes = assets.flatMap((it: any) =>
        frame >= (it.from ?? 0) && frame < (it.to ?? Infinity) ? [(it.w * a.width) / w, (it.h * a.width) / w] : [0, 0])
      new Float32Array(memory.buffer, out, n).set(sizes)
      return 0
    },
    bl_view(_, id, w, height) {
      const a = get(id)
      if (!a) return -1
      a.width = w
      a.height = height
      a.drawn = NaN
      return 0
    },
    bl_command(_, id, cmd, x, y) {
      const a = get(id)
      if (!a) return -1
      if (cmd === 0) a.playing = false
      if (cmd === 1) {
        if (a.done === a.loops && a.loops) [a.frame, a.done] = [a.lo, 0]
        a.playing = true
        a.last = undefined
      }
      if (cmd === 2) [a.playing, a.frame, a.done] = [false, a.lo, 0]
      if (cmd === 3) [a.frame, a.done] = [Math.min(Math.max(x, a.lo), a.hi - 1), 0]
      if (cmd === 4) a.speed = x
      if (cmd === 5) a.loops = x
      if (cmd === 6) [a.lo, a.hi] = x === y ? [a.json.ip, a.json.op] : [x, y]
      if (cmd === 6) a.frame = Math.min(Math.max(a.frame, a.lo), a.hi - 1)
      return 0
    },
    bl_tick(_, id, now, out) {
      const a = get(id)
      if (!a) return -1
      trap(a, 'tick')
      let bits = 0
      const gap = a.last === undefined || now - a.last > 250 ? 0 : now - a.last
      a.last = now
      if (a.playing) {
        a.frame += (gap / 1000) * a.json.fr * a.speed
        while (a.frame >= a.hi && a.playing) {
          a.done++
          if (a.loops && a.done >= a.loops) {
            a.frame = a.hi - 1
            a.playing = false
            bits |= 4
          } else {
            a.frame -= a.hi - a.lo
            bits |= 2
          }
        }
      }
      new Float32Array(memory.buffer, out, 2).set([a.frame, a.done])
      return bits | (a.playing ? 8 : 0) | (Math.floor(a.frame) !== a.drawn ? 1 : 0)
    },
    bl_render(_, id, fresh, px, len, rect) {
      const a = get(id)
      if (!a) return -1
      trap(a, 'render')
      if (a.trouble.slow) for (const end = performance.now() + a.trouble.slow; performance.now() < end; );
      const frame = Math.floor(a.frame)
      if (!fresh && frame === a.drawn) return 0
      a.drawn = frame
      // The first image that is there and in this frame replaces green and blue with those of its first pixel.
      const image = a.json.assets?.find((it: any) => it.rgba && frame >= (it.from ?? 0) && frame < (it.to ?? Infinity))
      const [, g, b] = image?.rgba ?? [0, 100, 200]
      const color = frame < (a.trouble.blankBefore ?? 0) ? 0 : ((255 << 24) | (b << 16) | (g << 8) | (frame & 255)) >>> 0
      new Uint32Array(memory.buffer, px, len >> 2).fill(color)
      new Int32Array(memory.buffer, rect, 4).set([0, 0, a.width, a.height])
      return 1
    },
    bl_glyph_want: () => -5,
    bl_glyph: () => 0,
    bl_slot: (_, id, _name, _nameLen, _json, len) => (!get(id) ? -1 : len > 8 ? -5 : 0),
  }
}
