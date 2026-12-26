# WebAssembly ABI

This page is about `engine.wasm`. The exports `tn_*` of compiled files are in `blood/tiny/abi.blood`, and `blood/reel/abi.blood` has the same for `.riv` files. The exports of the compilers, `bc_*` and `rc_*`, are in
`blood/precompile` and `blood/rive_compile`.

`engine.wasm` has no imports. JS copies bytes in through `blood_alloc(len, align)` /
`blood_free(ptr, len)`. A Blood slice parameter is two arguments, `(ptr, count)`. `h` is the engine
handle (`u64`, a `BigInt` in JS); `id` is an animation. Re-create typed array views after any call
that can allocate, because `memory.grow` detaches them.

Every function answers a negative `i32` on failure: `-1` bad handle or id, `-2` not a Lottie file,
`-4` limits exceeded, `-5` bad argument, `-6` needs the module that unpacks archives.

| Export | Does |
|---|---|
| `bl_engine_new() -> u64` | The engine. One per worker. |
| `bl_have(h, modules: u32) -> i32` | Says that these modules are there, added to earlier ones. |
| `bl_needs(h, id) -> i32` | The modules it takes to draw this animation in full. Ask after `bl_load`, `bl_slot` and `bl_theme`. |
| `bl_load(h, data: [u8]) -> i32` | Parses JSON or a `.lottie` archive. Answers the id. The bytes can be freed after. `-6`: add the module `zip` and call it again. |
| `bl_unload(h, id) -> i32` | Frees it. Ids are reused. |
| `bl_info(h, id, mut out: [f32]) -> i32` | `width, height, fps, in, out, images, markers, fonts, warnings, themes`, then how a `.lottie` archive wants to be played, for the host to follow or not: `autoplay, loops, speed, bounce, background`. `bounce` is 2 more if the archive starts with a state machine. The last is a `u32`, `0xRRGGBBAA`; anything else answers `0, 1, 1, 0, 0`. |
| `bl_string(h, id, kind, index, mut out: [u8], mut nums: [f32]) -> i32` | Byte length of a string, copied if it fits. Kinds: 0 image source (`nums` = width, height, and two `u32`: see below), 1 marker name (`start, duration`), 2 font family (`weight, ascent`), 3 warning, 4 font style, 5 font source, 6 theme |
| `bl_image_want(h, now_ms: f64, mut out: [f32]) -> i32` | What to decode next, over all animations: 1 with `out = id, index, w, height`, then the size in the file; 2 to ask again in `out[0]` milliseconds; 0 nothing. See below. |
| `bl_image(h, id, index, w: u32, height: u32, rgba: [u8]) -> i32` | Supplies a decoded image, straight alpha, or a better version of it. Without pixels it is left out until it is supplied after all. |
| `bl_view(h, id, w: u32, height: u32, fit: u32, ax: f32, ay: f32, unit: f32) -> i32` | Output size in device pixels. Fit: 0 contain, 1 cover, 2 fill, 3 none, 4 scale-down. Alignment 0..1. `unit`: device pixels per CSS pixel, for the last two fits; 1 if it is not above 0. |
| `bl_command(h, id, cmd: u32, a: f32, b: f32) -> i32` | See below. |
| `bl_tick(h, id, now_ms: f64, mut out: [f32]) -> i32` | Advances the clock. Answers event bits: 1 needs a render, 2 looped, 4 completed, 8 still playing, 16 waits for an image. `out` = `frame, loops done`. |
| `bl_render(h, id, fresh: u32, mut px: [u8], mut rect: [i32]) -> i32` | Draws the current frame as straight RGBA8 into `px` (`w * h * 4`), which must hold the previous frame unless `fresh`. Answers bits: 1 anything changed, with `rect = x, y, w, h`; 2 nothing was drawn, because an image is missing; 4 `bl_image_want` has something; 8 part of a frame was left out, this one or one before, since it would have taken too long. |
| `bl_glyph_want(h, id, index: u32, mut out: [u8], mut nums: [f32]) -> i32` | Request `index` for text the last render lacked: byte length of its UTF-8, copied if it fits, with `nums = slot, font, font size, line width` in pixels of the picture. `-5` past the last one. |
| `bl_glyph(h, id, slot: u32, w: u32, height: u32, pixels: [u8], nums: [f32]) -> i32` | Answers a request; `nums = advance, left, top`. Answers 1, or 0 if nobody waits for it any more. See below. |
| `bl_slot(h, id, name: [u8], json: [u8]) -> i32` | Overrides a slot with a Lottie property value (`{"k": ...}`). Empty `json` resets it. |
| `bl_sound(h, data: [u8], name: [u8], mut out: [u32]) -> i32` | What sounds in a file, or a file out of an archive. Byte length of the answer, copied if it fits. See below. |
| `bl_theme(h, id, name: [u8]) -> i32` | Puts on a theme of the archive; empty takes it off. Overrides from `bl_slot` stay on top. `-5` if there is none of that name. |
| `bl_machine(h, id, machine: u64, op: u32, a: f32, b: f32, name: [u8], value: [u8], mut out: [u8]) -> i32` | State machines; see below. Only in the module `machine`. |

What follows the end of a `.lottie` archive in `data` is the id of the animation to load from it, instead of the one it
starts with.

An image that is embedded in the JSON as a `data:` URI has an empty source. It can take megabytes, so the
engine does not copy it: the `u32` say at which byte of what `bl_load` got it starts, and how long it is, or 0
for other images. JSON escapes such as `\/` are still in it. Embedded in a packed file, it is a source like any other.

Commands: 0 pause, 1 play, 2 stop, 3 seek to frame `a`, 4 speed `a` (negative is reverse), 5 loop
count `a` (0 forever), 6 segment `a..b` (equal values reset), 7 bounce `a != 0`, 8 frame rate cap
`a` (0 follows the display, negative follows the file), 9 leave: nobody ticks
for a while, 10 seek to a part of the segment, 0..1, 11 take back the last tick, which does nothing when another
command came since, 12 the next `bl_view` is `a` times (0.1..1) as large as it should be, for a while: images
are asked for as if it were not. `b != 0`: apart from that it is the same as the last one.

## Modules

`engine.wasm` is the core. What only some files need is in modules that share its memory and table.
[`scripts/modules.txt`](../scripts/modules.txt) says what is in which. Their bits are 1, 2, 4... in the
order of that list, and can change with it: use the constants generated from it, in
`blood/dlist/modules.blood` and `packages/player/src/worker/modules.ts`.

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
  it needs `bl_have(h, -1)` too.

## Playback

- Frames are the file's own numbers, `in` to `out`. The out point is exclusive: a loop lasts
  `out - in` frames, but the last loop ends, and stays, on `out - 1`, as in lottie-web.
- Reverse is forward backwards in time: `stop` goes to the last frame and playback ends on the first.
  Changing direction on the way keeps the frame.
- With bounce one loop is there and back, so a single loop ends where it began.
- `play` after the end starts over. A seek, or turning around, continues from the current frame.
- Seeking clamps to the segment. Loop counts are whole numbers; speed is clamped to 1000.
- With fit `none` a composition unit is `unit` device pixels, so a CSS pixel as with `object-fit`; `scale-down` is
  never larger than that.

The clock belongs to the caller: a paused or off-screen animation is simply not ticked. The gap is not
counted when ticking resumes after `play`, or when it is longer than 250 ms: then the page was asleep.
Command 9 decides about the next gap: with `a != 0` it counts in full, loops and all, else not at all.

## Images

The host decodes images, and the engine says which, when and how large. This takes the module `images`;
without it they are left out. Ask `bl_image_want` until it answers 0 or 2: after `bl_view` on a new
animation, when `bl_render` answers bit 4, and after each `bl_image`. Every 1 is a request, which has to be
answered with `bl_image`, now or later, and is not repeated. A host that never asks gets everything drawn
without images, at once.

- Each image is asked for at its size in the file, halved until it is just enough for the canvas, shortly
  before it is seen, and again when that size has changed for good. The old version is drawn until the new
  one is there. A width of 0 is an image without a size in the file: decode what there is.
- Never supply more pixels than the file of the image has, unless it is a drawing without pixels of its own: then as many
  as asked for. Fewer means that there are no more.
- The picture is stretched to the size in the file, so crop what has another shape.
- `bl_render` does not draw a frame while one of its images is missing, and the clock stands still. If it
  takes long, `bl_image` without pixels has it drawn without that image, and it can still be supplied then.
  If there is an older version of it, that one stays.
- Decoded pixels are limited to 12 million for all animations together. To stay within that, `bl_image_want`
  asks for less at a time, takes back what is needed last, and in the end asks for smaller versions. What a
  render waited for is not taken back before it is drawn, not even after command 9.
- Equal pixels are kept once, whichever animations they are for.
- What `bl_string` tells about an image from an archive is gone once it was supplied.

## Sounds

The engine only knows when which sound plays; loading, decoding and playing them is up to the host. `bl_sound` looks at the
bytes of a file again and keeps nothing, so an animation costs nothing more until somebody wants to hear it. It takes the
module `sound` for JSON and `zip` for an archive or gzip, and answers `-5` without. `bl_needs` never asks for `sound`.

- **JSON** gives a score: the number of files and of notes, and the frame rate; for each file four numbers, which say at
  which byte its folder `u` starts, how long that is, and the same for its name `p`, with JSON escapes still in them; and for
  each note `file, joined, from, to, at, rate, gain, gain to`. The first two of a note are `u32`, the others `f32`.
- **A note** is a piece of a sound between two frames that plays at one speed, with a volume that changes evenly. `at` is
  where in the sound it starts, in seconds; a negative `rate` plays backwards from there. One that is `joined` goes on with
  the note before, without a gap. Together they stay within 4 ms and 1% of volume of what the file says.
- **An archive** answers its JSON for an empty `name`, else its file of that name, whatever folder that is in.

What is inside follows lottie-web: a layer of type 6 sounds from `ip` to `op`, inside of those of the precomps around it; `st`,
`sr` and `tm` say where in the sound it is; `au.lv` is the volume in percent, of which the left channel counts. Only where
a level is ever below 0 it is in decibels, as After Effects has it and its plugin can write it. Hidden layers are silent. Where time
stands still or is faster than 8 times, there is silence. A file has up to 64 sounding layers, counted once for each use
of their precomp, and 4096 notes.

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

## State machines

`bl_machine` is in the module `machine`, so nobody may call it before that is there. No file asks for it with `bl_needs`:
whether a machine is used is up to the host. A machine works on one animation; `machine` is its handle.

| `op` | Does |
|---|---|
| 0 open | Reads the machine called `name` out of the archive `value`; "" is the one the manifest starts with, or the first. Writes its handle into `out`, a `u64`. Answers what to listen to, as bits: 1 down, 2 up, 4 move, 8 enter, 16 exit, 32 click, 64 complete, 128 loop, 256 time; and 512 if it has more than 256 layers for the pointer, of which the rest does nothing. `-5` if there is none, `-4` if it has more than 8 MB. |
| 1 free | |
| 2 start | From the first state. `a`: bits of a `u32` that makes the random numbers, 0 for those of dotlottie-rs. `b != 0`: states that play for ever stand still. |
| 3 stop | The animation stays as it is. |
| 4 number, 5 flag, 6 text | Sets the input `name` to `a`, or to the text `value`. `-5` if there is none of that name and type. |
| 7 fire | An event. `-5` if there is none of that name. It happened at `a * 1024 + b`, on the clock of `bl_tick`, which is when a state begins that it leads to; 0 for the next tick. |
| 8 played | `a`: what `bl_tick` answered, once that is seen. |
| 9 time | `a` seconds went by. Only for machines that wait for time. |
| 10 obey | Does what the machine wants. |
| 11 read | The length of what it has said, copied to `out` and forgotten if it fits. |
| 12 finish | Ends the way from one state to the next at once. Before anything but `pause`, `play` and `leave` is done to the animation, or a slot or theme is set. |
| 13 take over | `id` is the animation it asked for; or still the old one, if that cannot be had. |
| 14 wait | Milliseconds until time alone can make a difference, at most 1e9. |
| 16 and more | The pointer went down, up, moved, entered, left or clicked, in this order, at `a`, `b`, from 0 to 1 across the canvas. |

All from 2 to 9, 12, 13 and 16 on answer bits: 1 it wants something done, 2 it has said something. Obeying is a call of its
own, so that the host can take back a tick that it did ahead of time (command 11) if there is something to do.

What it says are JSON arrays, each with a comma before it: a number, then

| | |
|---|---|
| 0 started, 1 stopped | |
| 2 transition | both states |
| 3 entered, 4 left | the state |
| 5 custom event | its text |
| 6 endless | It went in circles, and has stopped. |
| 7 flag, 8 number, 9 text | an input has changed: its name, the value before and the one now; numbers as the bits of an `f32` |
| 10 fired | the event |
| 11 open a URL | URL and target |
| 12 other animation | A state shows the animation with this id. Nothing goes on until 13. |
| 13 background | `0xRRGGBBAA`, or 0 |
| 14 moves | 0 stands still, 1 plays, each followed by loops (0 for ever), bounce (0 or 1), the bits of the speed, and those of the first frame and the one after the last, or of the same number twice for all; 2 is on the way from one state to the next. Then the frames that `bl_tick` answers mean nothing. |

## Traps

A trap surfaces in JS as `WebAssembly.RuntimeError`. There is no unwinding, so what the call had in
hand is lost: that animation answers `-1` from then on. Unload it, which frees its id. The others
are not affected, and shared buffers are replaced on the next call.

Its memory and the stack space of the trapped call are not recovered. Start a new instance after a
handful of traps, or at once if a trap comes with "memory access out of bounds" or if a healthy
animation starts to fail.
