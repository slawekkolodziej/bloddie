# WebAssembly ABI

`engine.wasm` has no imports. JS copies bytes in through `blood_alloc(len, align)` /
`blood_free(ptr, len)`. A Blood slice parameter is two arguments, `(ptr, count)`. `h` is the engine
handle (`u64`, a `BigInt` in JS); `id` is an animation. Re-create typed array views after any call
that can allocate, because `memory.grow` detaches them.

Every function answers a negative `i32` on failure: `-1` bad handle or id, `-2` not a Lottie file,
`-3` unsupported, `-4` limits exceeded, `-5` bad argument.

| Export | Does |
|---|---|
| `bl_engine_new() -> u64` | The engine. One per worker. |
| `bl_load(h, data: [u8]) -> i32` | Parses JSON or a `.lottie` archive. Answers the id. The bytes can be freed after. |
| `bl_unload(h, id) -> i32` | Frees it. Ids are reused. |
| `bl_info(h, id, mut out: [f32]) -> i32` | `width, height, fps, in, out, images, markers, fonts, warnings` |
| `bl_string(h, id, kind, index, mut out: [u8], mut nums: [f32]) -> i32` | Byte length of a string, copied if it fits. Kinds: 0 image source (`nums` = width, height), 1 marker name (`start, duration`), 2 font family (`weight, ascent`), 3 warning, 4 font style, 5 font source |
| `bl_image(h, id, index, w: u32, height: u32, rgba: [u8]) -> i32` | Supplies a decoded image, straight alpha. |
| `bl_view(h, id, w: u32, height: u32, fit: u32, ax: f32, ay: f32) -> i32` | Output size in device pixels. Fit: 0 contain, 1 cover, 2 fill, 3 none, 4 scale-down. Alignment 0..1. |
| `bl_command(h, id, cmd: u32, a: f32, b: f32) -> i32` | See below. |
| `bl_tick(h, id, now_ms: f64, mut out: [f32]) -> i32` | Advances the clock. Answers event bits: 1 needs a render, 2 looped, 4 completed, 8 still playing. `out` = `frame, loops done`. |
| `bl_render(h, id, fresh: u32, mut px: [u8], mut rect: [i32]) -> i32` | Draws the current frame as straight RGBA8 into `px` (`w * h * 4`), which must hold the previous frame unless `fresh`. Answers 1 if anything changed, with `rect = x, y, w, h`; else 0. |
| `bl_slot(h, id, name: [u8], json: [u8]) -> i32` | Overrides a slot with a Lottie property value (`{"k": ...}`). Empty `json` resets it. |

Commands: 0 pause, 1 play, 2 stop, 3 seek to frame `a`, 4 speed `a` (negative is reverse), 5 loop
count `a` (0 forever), 6 segment `a..b` (equal values reset), 7 bounce `a != 0`, 8 frame rate cap
`a` (0 follows the display, negative follows the file).

The clock belongs to the caller: a paused or off-screen animation is simply not ticked, and the gap
is not counted when ticking resumes after `play`, or after a jump of more than 250 ms.
