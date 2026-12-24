# WebAssembly ABI

`engine.wasm` has no imports. JS copies bytes in through `blood_alloc(len, align)` /
`blood_free(ptr, len)`. A Blood slice parameter is two arguments, `(ptr, count)`. `h` is the engine
handle (`u64`, a `BigInt` in JS); `id` is an animation. Re-create typed array views after any call
that can allocate, because `memory.grow` detaches them.

Every function answers a negative `i32` on failure: `-1` bad handle or id, `-2` not a Lottie file,
`-3` unsupported, `-4` limits exceeded, `-5` bad argument, `-6` needs the module that unpacks archives.

| Export | Does |
|---|---|
| `bl_engine_new() -> u64` | The engine. One per worker. |
| `bl_have(h, modules: u32) -> i32` | Says that these modules are there, added to earlier ones. |
| `bl_needs(h, id) -> i32` | The modules it takes to draw this animation in full. Ask after `bl_load` and after `bl_slot`. |
| `bl_load(h, data: [u8]) -> i32` | Parses JSON or a `.lottie` archive. Answers the id. The bytes can be freed after. `-6`: add the module `zip` and call it again. |
| `bl_unload(h, id) -> i32` | Frees it. Ids are reused. |
| `bl_info(h, id, mut out: [f32]) -> i32` | `width, height, fps, in, out, images, markers, fonts, warnings` |
| `bl_string(h, id, kind, index, mut out: [u8], mut nums: [f32]) -> i32` | Byte length of a string, copied if it fits. Kinds: 0 image source (`nums` = width, height), 1 marker name (`start, duration`), 2 font family (`weight, ascent`), 3 warning, 4 font style, 5 font source |
| `bl_images(h, id, frame: f32, mut out: [f32]) -> i32` | Writes the width and height in device pixels of every image in that frame. See below. |
| `bl_image(h, id, index, w: u32, height: u32, rgba: [u8]) -> i32` | Supplies a decoded image, straight alpha, or a better version of it. Without pixels it is taken away. `-4`: there are too many. |
| `bl_image_share(h, id, index, other: u32, other_index: u32) -> i32` | Supplies what image `other_index` of animation `other` has now, without another copy. |
| `bl_view(h, id, w: u32, height: u32, fit: u32, ax: f32, ay: f32) -> i32` | Output size in device pixels. Fit: 0 contain, 1 cover, 2 fill, 3 none, 4 scale-down. Alignment 0..1. |
| `bl_command(h, id, cmd: u32, a: f32, b: f32) -> i32` | See below. |
| `bl_tick(h, id, now_ms: f64, mut out: [f32]) -> i32` | Advances the clock. Answers event bits: 1 needs a render, 2 looped, 4 completed, 8 still playing. `out` = `frame, loops done`. |
| `bl_render(h, id, fresh: u32, mut px: [u8], mut rect: [i32]) -> i32` | Draws the current frame as straight RGBA8 into `px` (`w * h * 4`), which must hold the previous frame unless `fresh`. Answers 1 if anything changed, with `rect = x, y, w, h`; else 0. |
| `bl_glyph_want(h, id, index: u32, mut out: [u8], mut nums: [f32]) -> i32` | Request `index` for text the last render lacked: byte length of its UTF-8, copied if it fits, with `nums = slot, font, font size, line width` in pixels of the picture. `-5` past the last one. |
| `bl_glyph(h, id, slot: u32, w: u32, height: u32, pixels: [u8], nums: [f32]) -> i32` | Answers a request; `nums = advance, left, top`. Answers 1, or 0 if nobody waits for it any more. See below. |
| `bl_slot(h, id, name: [u8], json: [u8]) -> i32` | Overrides a slot with a Lottie property value (`{"k": ...}`). Empty `json` resets it. |

Commands: 0 pause, 1 play, 2 stop, 3 seek to frame `a`, 4 speed `a` (negative is reverse), 5 loop
count `a` (0 forever), 6 segment `a..b` (equal values reset), 7 bounce `a != 0`, 8 frame rate cap
`a` (0 follows the display, negative follows the file).

## Modules

`engine.wasm` is the core. What only some files need is in modules that share its memory and table:

| Bit | File | Has |
|---|---|---|
| 1 | `shapes.wasm` | boolean merges, shape modifiers except trims, repeaters, mask expansion, 3D, cameras, auto-orient |
| 2 | `fx.wasm` | common effects, layer styles, the rarer blend modes |
| 4 | `text.wasm` | text |
| 8 | `zip.wasm` | `.lottie` archives |
| 16 | `warp.wasm` | rare effects: wipes, strokes along masks, gradients and those that move pixels |

To add one, instantiate it once per core and then tell the engine:

```js
const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
await WebAssembly.instantiate(module, { [build]: coreInstance.exports })
coreInstance.exports.bl_have(h, bit)
```

- A module fits only the core of its own build: the names it imports are short and change meaning. The
  namespace is the name of the build, so instantiating a module from another one fails.
- Without a module everything still works, with the features in it left out. The engine looks at the
  mask before each call into a module, so nothing can trap.
- After `bl_have` render `fresh`: the previous frame may lack something.
- `engine.whole.wasm` is the same build in one piece, for tests and profilers. It is not published, and
  it needs `bl_have(h, 15)` too.

## Playback

- Frames are the file's own numbers, `in` to `out`. The out point is exclusive: a loop lasts
  `out - in` frames, but the last loop ends, and stays, on `out - 1`, as in lottie-web.
- Reverse is forward backwards in time: `stop` goes to the last frame and playback ends on the first.
  Changing direction on the way keeps the frame.
- With bounce one loop is there and back, so a single loop ends where it began.
- `play` after the end starts over. A seek, or turning around, continues from the current frame.
- Seeking clamps to the segment. Loop counts are whole numbers; speed is clamped to 1000.
- Fit `none` is one composition unit per device pixel. Scale the view for a CSS-pixel meaning.

The clock belongs to the caller: a paused or off-screen animation is simply not ticked, and the gap
is not counted when ticking resumes after `play`, or after a jump of more than 250 ms.

## Images

The host decodes images, at any size: the engine stretches whatever it gets to the size that the file
declares. So supply them at the size at which they are seen, which `bl_images` tells for any frame, drawn or
not, without changing anything that `bl_render` does.

- `out` holds two numbers per image, `bl_info` has the count. They are the largest if an image is there
  more than once, and 0 if it is not to be seen in that frame. A NaN for `frame` is the current one.
- -1 is an image without a size in the file. It takes the size that is supplied first, and before that
  nothing is known about it.
- An image that was not supplied is left out of the picture. Supplying or replacing one changes only the part
  of the next frame where it is.
- Animations that share pixels are independent otherwise: replacing the image of one leaves it to the others,
  and it is freed with its last user.
- What `bl_string` tells about an image from an archive is gone once it was supplied.

## Text without embedded glyphs

The engine lays text out and draws it, but only the browser can read fonts. So `bl_render` leaves out
text whose glyphs are not in the file and lists what it needs: single characters or, where nothing
moves inside them, whole words. Supply all of the list, then render again before showing the frame;
that render can ask for more once everything is measured.

- `font` is an index for `bl_string` kinds 2, 4 and 5. A line width above 0 asks for the outline
  alone, stroked that wide with miter joins (limit 4); 0 asks for a filled glyph.
- `pixels` is one byte of coverage each (`w * height`), or straight RGBA8 (`w * height * 4`) for glyphs
  with colors of their own, such as emoji. Those are drawn as they are and never stroked.
- `advance` is how far the text moves the pen. `left` and `top` go from the origin on the baseline to
  the corner of the picture, so `top` is usually negative.
- An empty picture (`w = height = 0`) is an answer: spaces need their advance, and a request without an
  answer comes back with every render.
- Sizes are about twice the size on the canvas and are reused while text grows or shrinks, so an
  animated scale asks a few times, not every frame.

## Traps

A trap surfaces in JS as `WebAssembly.RuntimeError`. There is no unwinding, so what the call had in
hand is lost: that animation answers `-1` from then on. Unload it, which frees its id. The others
are not affected, and shared buffers are replaced on the next call.

Its memory and the stack space of the trapped call are not recovered. Start a new instance after a
handful of traps, or at once if a trap comes with "memory access out of bounds" or if a healthy
animation starts to fail.
