# Architecture

One goal decides everything: **an animation must not cost the page anything it can notice.** The main thread only
observes and forwards. One worker owns one WebAssembly engine, written in Blood. This engine parses, animates and
rasterizes every animation on the page.

```
main thread                    worker                                 wasm (Blood)
-----------                    ------                                 ------------
<bloddie-player> / Player      fetch, decode images                   parse   JSON / .lottie -> model.Comp
IntersectionObserver     --->  one requestAnimationFrame loop   --->  playback clock, loops, events
ResizeObserver                 visible, playing animations only       eval    Comp + frame -> dlist.List
transferControlToOffscreen     putImageData(damage rect)        <---  raster  List -> pixels, damage only
```

*Damage* is the rectangle of the canvas that changed since the last frame.

## Why a software rasterizer

- There is one implementation of masks, mattes, blends, blur and gradients. Browsers can't differ, and golden tests
  run natively without a browser.
- Chromium allows 16 WebGL contexts on a page, and only 4 in a worker. A page can have any number of these canvases.
- Most Lotties are small. With SIMD coverage and damage tracking they take well under a millisecond.
- `dlist`, the display list, is the interface between the engine and the rasterizer. A GPU backend can replay the same
  list later. See [the decision](decisions/0001-render-backend.md), and [what a GPU would gain](decisions/0009-gpu-fill.md).

The cost grows with the number of pixels. Three things keep large canvases affordable: damage rectangles, a limit for the
pixels of each canvas, and skipping frames whose display list is the same as before.

## Packages (`blood/`)

| Package | Turns | Into |
|---|---|---|
| `geom` | vectors, paths | flattened, stroked, trimmed, offset, merged paths |
| `model` | | the immutable composition: flat pools, `u32` indices |
| `parse` | Lottie JSON, dotLottie | `model.Comp` |
| `expr` | After Effects expressions + frame | the values of their properties; see [expressions.md](expressions.md) |
| `eval` | `Comp` + frame + view matrix | `dlist.List` |
| `dlist` | | the display list contract |
| `raster` | `dlist.List` | straight RGBA8, plus the damaged rectangle |
| `playback` | clock ticks, commands | current frame, events |
| `engine` | the C ABI in [abi.md](abi.md) | calls into all of the above; the only package with FFI |
| `still` | `dlist.List` | SVG; build time only |
| `sheets` | the lists of all frames | elements and their CSS; build time only |
| `tween` | samples of numbers | keyframes that stay close to them; build time only |
| `flat` | the lists of all frames | a compiled file: drawings with keyframed numbers; build time only |
| `font` | TrueType, CFF, WOFF and WOFF2 files, text | its outline; build time only |
| `precompile` | Lottie | all of these, checked against the engine, as wasm for Node; build time only |
| `tiny` | a compiled file + frame | `dlist.List`, and pixels with `raster`; a wasm of its own instead of `engine` |
| `prog` | a program: arithmetic on numbered registers and paths | `dlist.List`; knows no format |
| `states` | a state machine as a table, inputs, time | which animations play, and how much of each |
| `rive` | a `.riv` file | a program and a table |
| `reel` | a program + time | `dlist.List`, and pixels with `raster`; a wasm of its own with the exports of `tiny` |
| `rive_compile` | a `.riv` file | a program, a compiled file, SVG or CSS, as wasm for builds and servers |
| `cli` and `rive_cli` | a file and a frame | PNG, timings; developer tool, never shipped |

Dependencies only point down: `geom <- dlist <- raster`, `model <- {parse, expr}`, `{geom, dlist, model, expr} <- eval`,
everything `<- engine`. At build time: `dlist <- still <- sheets`, `tween <- {sheets, flat}` and
`{engine, still, sheets, flat, tiny} <- precompile`.

### Compiled files

The Vite plugin turns most animations into files that need no engine ([what is in them](compiled-files.md), [why](decisions/0003-flat-files.md)). Pages with
compiled files run the same element, `Player`, `Stage`, pacing and clock as all others. So a change to the worker reaches
them too.

- `packages/tiny/build.ts` bundles the worker of the player, but replaces `engine.ts` with a file that calls `blood/tiny`.
  For the 2D canvas it also replaces `animation.ts`.
- Code that only the engine can run is behind `ENGINE`, which is `false` there.
- State machines are behind `ACTS`. It is `true` for the engine and for `page-acts.js` and `raster-acts.js`, which a page gets if one of
  its compiled files has a state machine. That worker loads `acts.js` and `rig.wasm` when the first such file starts
  ([0013](decisions/0013-compiled-state-machines.md)). In all other scripts for compiled files it is `false`, and the bundler removes the code.
  Only pages that need sound get the page and worker scripts with `COMPILED_SOUND`. They share the engine's timing and Web Audio code.
- Files with images get a worker that also plays them before all images have arrived
  ([0006](decisions/0006-images-while-playing.md)).
  The compiler records the largest width and height it sees for each image as it checks frames.
  The worker applies the canvas scale and halves the bitmap as in [Images](#images).
  It keeps the old pixels until the new ones arrive after a resize. Both drawing backends use the same sizes.
  Copies of a URL at the same scale share a decode in progress. Each raster surface owns its pixels after that.
  Rive programs can change with user input, so they keep the full resolution.
- `bloddie/optimized` creates a player for each kind of compiled file, program or engine that the page needs. The components without
  a plugin load it ([0010](decisions/0010-optimize.md)).
- It can't know which files come. So it starts with a base, the player for solid shapes, and makes each larger player of the base and a patch
  ([0012](decisions/0012-patches.md)). `scripts/build-levels.sh` makes them from one build, and `packages/tiny/levels.ts` lists them.
- A page of a plugin with compiled Lottie files and `.riv` programs gets its two players the same way. A page with one kind keeps its finished build.

### Rive files

`.riv` files have their own players, so pages without such files download nothing for them ([0008](decisions/0008-rive.md)).

- The build turns a file that only plays an animation into CSS or a compiled file, like a Lottie file.
- A file with a state machine becomes a program. `packages/rive` plays it with the same `Player` and worker, but with `blood/reel` behind them.
- `bloddie/riv` runs the program writer in the worker. It copies out the program and embedded images,
  releases the translator instance, then loads the smallest raster player that fits.
  The worker keeps one player per build and caches compiled wasm modules across translations.
  Texts, layouts, data and artboards inside of others are modules, such as `riv-text.wasm`. Each loads for files that have some. `rive.parts_for` says which.
  `scripts/split-wasm.sh` cuts them off, by the rules in `scripts/riv-modules.txt`.

A page can have both kinds of files. There is one `<bloddie-player>` for both, and `static Player` of its class says who plays. `packages/rive` puts a
function there that picks a player by the file (`teach.ts`). Each player has its own worker.

If a page has another player anyway, its head only gets `gate.ts` (1.1 KB). It loads the rest when a `.riv` file comes near the viewport. Until then the tag
has `data-css`, which keeps the other player away, and `data-rivb` with the URL.

### Components

The components for React, Vue and Svelte are in `packages/components` and are built into the package `bloddie`. They only
write a `<bloddie-player>`.

- Options are attributes. The framework itself changes the ones that differ, and none of our code runs after a render.
- The content of the element is written only once, because the player hides the still in it.
- The components import the engine through `engine.js`, a file that contains nothing else. The plugins replace this file with
  an empty one. With a plugin, each import brings the player it needs, so the build knows from the imports alone which player
  that is.

### The package

We publish one package to npm, `bloddie`. Its `package.json` is the one in `packages/player`. The other packages stay private
and build into its `dist/`:

- The components go next to the player.
- All plugins go into `dist/plugins/` (`packages/release/build.ts`). They are built together, so that they share their code and
  one copy of `packages/core/dist`.

`packages/release` also has the README for npm and the notices for other people's work. `pnpm release` builds everything, packs
it and tests the packed file. It runs publint and attw, and builds a page for each bundler and framework, in projects outside
the repository, with npm and pnpm. `test.ts` in that folder says how to try other versions of a bundler or of Node. The ranges
in `peerDependencies` and `engines` come from such runs. `pnpm release` publishes nothing. `private: true`
stays in all folders and is missing only in the packed file, so nobody can publish a folder by accident.
`packages/player/.npmignore` says what stays out of the package.

## Rules that keep it fast

### Do no work that isn't needed

- **No allocation per frame** once the engine is warm. Buffers are cleared and reused.
- **Same list, no work.** `raster` reduces every op to a hash of everything that decides how it looks. It keeps the hashes of
  the last frame. If the lists are equal, it skips the frame. Otherwise it clears, redraws and uploads only the union of the
  bounds of the changed ops.
- **Layers are the expensive op.** `eval` only emits `Push` if opacity, a blend mode, a matte or an effect needs isolation. For
  plain masks it uses `PushClip`.
- **The page pays nothing at the start.** The worker and the wasm only load when the first animation comes close to the
  viewport.
- **A file downloads only what it uses.** See [Modules](#modules).
- **What stands still is drawn once.** The ops at the bottom of the list that don't change are kept as a finished picture, and
  copied. This only happens if it saves drawing half a canvas in every frame.
  - The picture takes as much memory as the canvas. The engine frees it when the size changes, on a pause, at the end, and
    when nobody sees the animation.
  - No frame draws more than it would without the picture. That is why it takes about a second until the picture is ready.
  - Over 352 website files at 1000 px, this saves 5.1% of all drawing once they loop, and 3.5% on the first play (up to 4
    seconds). A few expensive files gain most: 27 save more than 5%, some of them half.
  - It costs 0.9 KB.

### Fewer pixels before fewer frames

If frames take too long for 60 a second, or for every refresh of a slower display, the worker draws the most expensive
animations smaller: first at 0.84 of each side, then at 0.7. The browser scales them up. This takes half of the time, and you
only see it in fine text and hard edges ([measured](../packages/visual/README.md#on-a-desktop)). Frames must take too long
twice in a row, about a second, so single expensive frames change nothing.

- **Large canvases** can have 8.3 megapixels, which is 4K.
  - Canvases with more than 2 megapixels get more of these steps, up to six, so that all of them can go down to about 1
    megapixel. The high limit is for fast devices, and slow devices must not pay for it.
  - For the same reason, a moving animation starts with 2 megapixels. It gets the others after half a second, when the worker
    knows what frames cost. So the first frame takes no longer than on a small canvas.
  - At 8.3 megapixels, a canvas takes 32 MB in the engine. Layers and the picture of what stands still come on top. Of the
    files we looked at, the one with the most layers takes 250 MB, and 105 MB at 2 megapixels.
  - Phones stay below 2 megapixels, because they get at most 2 pixels per CSS pixel.
  - Compiled files that are drawn by the browser's canvas stay at 2 megapixels. Their [cost](decisions/0003-flat-files.md#large-canvases)
    shows too late, and in another place.
- **The clock of the worker doesn't see what presenting costs.** After each frame, Safari copies the whole canvas twice while the
  worker waits, no matter how much changed.
  - A CPU canvas (`willReadFrequently`) is best for small canvases. But at 6.5 megapixels a Mac shows only 33 frames a second
    with it, and 74 with the default kind ([measured](../packages/visual/README.md#in-safari)).
  - So in Safari, canvases that have more than 2 megapixels at full size get the default kind. They keep it when their size
    changes.
  - The kind of a canvas can't change later. So in Safari, a small canvas that is enlarged, for example by a card that opens, stays
    at 2 megapixels, also when it stands still.
  - WebKit on Linux always gets CPU canvases, because the others crash in workers there.
  - We also tried to reduce pixels when refreshes are missed. On that Mac it did nothing. The page was held up too, so the
    worker took the rhythm of the page for that of the display, and saw no missed refresh.
- **Back to more pixels:** only trying shows what more pixels cost. The worker goes back one step at a time, the first time after
  4 seconds. After each failure it waits twice as long, up to 2 minutes. If frames have become cheap, it waits an eighth of that.
- **Sharp when still:** an animation gets all its pixels at once if it is paused, at its end, or was drawn for half a second
  without a change. Time without a frame doesn't count. Otherwise an animation whose frames take longer than that would seem to
  stand still, get more pixels, and take even longer.
- **Nothing jumps:** of the sizes close to the wanted one, the worker takes one with the same shape in whole pixels. The canvas
  gets its new size and its new picture in the same step. Images are not decoded again.
- **If that is not enough,** or if the pixels are not what takes the time, the animation is sharp again and draws on every other
  refresh. It only gives up pixels again if that is still too much.
- The small player that draws with the browser's canvas does none of this, because nothing tells it what a frame costs there.

### An even rhythm before a high rate

If fewer pixels are not enough, as on slow phones, the most expensive animations draw on every 2nd, 3rd or 4th refresh. The worker
takes the fastest rhythm that it can keep.

- Displays with more than 60 Hz go down to 60 first, before anything loses pixels.
- Work may take nine tenths of a refresh.
- The cost of a frame is a moving mean that rises faster than it falls. Its speed is a compromise. In one file, frames cost four times
  as much from the third second on, and stutter until the worker notices. But if it reacted to every expensive stretch at once, other
  files would run at half the rate they could have.
- A single expensive frame doesn't count.
- Processors make frames more expensive when there are fewer of them. So a slowed animation tries the faster rhythm early. After each
  failure it tries half as often.

We tuned this on [a real phone](../packages/visual/README.md#on-a-phone).

### Frames follow the display

Chromium and Firefox call `requestAnimationFrame` of a worker for each refresh. WebKit uses a timer of 15 ms there, which doesn't
follow the display ([bug 232918](https://bugs.webkit.org/show_bug.cgi?id=232918), open since 2021). So some refreshes get no frame and
others get two.

- **How the worker finds out:** only the timer passes the current time to its callback. On sites that aren't cross-origin isolated,
  clocks have whole milliseconds, and the display can look like that too. So the worker also compares its own calls with those of the
  page: a timer drifts through them. If WebKit follows the display one day, this code never starts, or it ends after one look on such
  sites.
- **What it does with a timer:** the page notes when `requestAnimationFrame` calls it, 20 times at first, then 4 times every other
  second. It does no work in these calls. There are no calls while nothing plays or nobody looks.
- `clock.ts` finds the refreshes from these times and sets its own timer. Frames are then done in the middle between two calls of the
  page. The display takes a frame shortly before a call, so the middle is the safest moment.
- It also follows a change to another display.
- **Once the refreshes are known,** calls at other times don't move them. Safari calls the page at other times for seconds after its
  layers were late once. The worker only looks for the refreshes again if this lasts 6 seconds, or if the calls come at another pace.

### A busy page does not change the pace of the worker

The browser can only call a page late, and at most once for each refresh. It calls a busy page in pairs, or with any gap between two
calls. For example, gaps of 35, 5 and 33 ms once looked like a display with 110 refreshes a second. So the worker learns nothing about
the display from a busy page:

- If it knows the display, it keeps its pace.
- If it doesn't, it draws 62 frames a second. With exactly 60, all frames could come too late for their refresh, because the worker
  doesn't know yet when the refreshes are.
- It asks again every 0.3 seconds. When the page has time again, everything is right within about half a second.

A page is busy if one of these is true:

- **Something had to wait for more than 12 ms.** The page reports how late it received the question, and how long a timeout took after
  each of the calls. In WebKit, timeouts run before other tasks. There, only the question shows a delay, and it counts twice.
- **The calls were uneven.** One of the gaps was more than a fifth longer or shorter than the average.

A page that is busy from the beginning hides that a display has more than 60 refreshes. Until the page has time, such displays get about
60 frames a second.

#### Low Power Mode does not slow down the worker

In Low Power Mode, Safari calls the page less often. The worker still draws 60 frames a second, for these reasons:

- **Safari only slows down the page.** Frames of a worker's canvas reach the screen without the page. On an iPhone in Low Power Mode, two
  balls moved side by side, drawn 60 and 30 times a second by a worker. The one with 60 looked smoother.
- **The worker can't know the mode.** It could only guess it from the calls. The source of WebKit says 30 a second, but the iPhone (Safari 27.2)
  called the page 24 times, every 41.7 ms. We once followed 30 calls a second, and the frame rate changed between 30 and 60 at random.

This costs battery: the worker draws twice as many frames as with 30. So few calls still show *when* the display has a refresh, and the worker
uses that. They don't show *how many* refreshes there are. A display with only 30 refreshes a second looks the same, and also gets 60 frames.

### Frames are drawn ahead

At each refresh, the worker first shows the frame it drew last time, and then draws the next one. So frames appear at the same early
moment, whatever they cost. A frame may take nearly a whole refresh, or longer now and then.

- It is one frame ahead, never more. The picture is not later than before, because a frame is drawn for the time when it is shown.
- Any change to the animation takes the frame back (command 11), including the clock. The worker then draws a new one and shows it at once.
- While something changes in every frame, for example during scrolling, nothing is drawn ahead.
- Events are sent with the frame that is on the screen.
- It takes no more work and no more memory, because the framebuffer exists anyway. It costs 0.4 KB.
- `ahead.spec.ts` runs random pages with and without it. Every refresh must look the same.
- The small player on the browser's canvas doesn't do this. It only gives orders, in under 1 ms, and the browser runs them later in
  both cases. A second canvas would cost memory and a copy, and save nothing.

## Modules

The [linked build](abi.md#link-both-readers) gives both readers one renderer, one allocator and one memory.
The original reader parses and evaluates Lottie. The compiled reader walks the tape. Each hands the renderer
a `dlist.List` in that memory. No frame crosses a JavaScript boundary as a display list.
The build keeps functions that both readers call in `engine.wasm`. It moves lines and gradients into
`outlines.wasm`, which either reader can use. The page asks for it together with the original reader, since nine in ten files need it. See [the split rules](../scripts/linked.txt).
Pages that only play compiled files keep the finished builds and [base with patches](decisions/0012-patches.md).
The worker loads `film.js` and `film.wasm` for compiled files on mixed pages. A new `src` selects its own reader.

One Blood build is cut into a core, `engine.wasm`, and modules that only some files need. After loading a file, the engine says which
modules the file needs ([abi.md](abi.md#modules)). The worker downloads them in parallel and shows the first frame when they have arrived.

- **[`scripts/modules.txt`](../scripts/modules.txt) has the rules.** For each module it lists the functions through which the module is
  entered. `blood/split` walks the call graph and moves everything that only these functions reach.
  If a reader and its extensions share a helper, the build tries closing all entry points to that reader.
  If no other export or table entry reaches the helper, it goes with the reader. Both readers can call the same core functions. The
  build fails if an entry doesn't exist any more, or if a function that must be fast for every file ends up outside the core.
- **To add a module,** add a line there and run `scripts/modules.sh`. It generates the bits and URLs for Blood and the worker. Then return
  the module's bit in `eval.needs`, and check this bit before every call into the module. A module under about 2 KB is not worth a request.
- **Constants stay in the core,** no matter who reads them. A line that starts with `>` moves a long text into the module above it, if
  nothing else reads that text.
- **A failed download** leaves features out of the animations that need them, with one warning. The next animation tries again.

**Why the core checks a mask, and doesn't load a module at the first call:** loading at that moment would have to be synchronous. That
would stall every animation on the page, and a failed download would leave a call half done.

### The module `rare`

Anything that hardly any file has goes into `rare`, even if it helps few files. Nobody else pays for it.

- The core only knows that an effect is not one of the common ones (`EffectKind.Rare`). The module looks at the name.
- The module drops effects that do nothing, such as a glow of strength 0.
- Each effect takes from the budget of the frame, by the area it covers. So a file full of them loses some effects instead of blocking the
  worker. Above 2 megapixels it loses the same ones as at 2.
- At 2 megapixels most effects take 1 to 15 ms a frame. A blur along a line, fractal noise and CC Sphere take 40 to 65 ms.
- Skottie draws these three, CC Toner and Sharpen, so we compare them with Skottie. For the others, neither Skottie nor lottie-web is a
  reference. `pnpm visual` counts files with them as wrong when they are right. Look at them yourself.

**Motion blur** is in `rare` too (`eval/motion.blood`, `raster/shutter.blood`). As in After Effects, a layer gets it if its own switch and the
switch of the composition are on (`mb` in both). No file from real use has both, and there is no option to turn it on.

- The blur is the mean of up to 64 pictures of the layer, from the moment when the shutter opens to the moment when it closes, both
  included. They are added up in 16 bits.
- The number of pictures is the number of pixels that the layer moves, but at most what the file says. A layer that stands still is drawn
  once, as without motion blur.
- If it is too much for the frame, a layer gets fewer pictures and then none. It is then sharp, but not missing.
- A device that is too slow gets a smaller canvas, as always. On a smaller canvas a movement covers fewer pixels, so it needs fewer pictures.
- A precomposition is blurred by its own movement, not by what moves inside. The layers inside have their own switches.
- CSS and compiled files can't do it, so a build leaves such a file to the engine.
- Only CanvasKit up to 0.39 can be compared with it. It draws 16 pictures in 6 ms, where one takes 0.7 ms (a star that fills a canvas of 500
  pixels).

## The first animation

On a slow connection, the order of downloads matters more than their size. `node test/load-cost.ts` in `packages/player` measures this with
4x slower CPUs, 1.6 Mbps and round trips of 150 ms, from creating the player to the first frame. For the median file from a website
(see [corpus.md](corpus.md)):

| The file | First frame after |
|---|---|
| needs only the core | 0.7 s, of which 0.6 s are the core itself |
| needs a module, or is an archive | 0.8 s |
| has 150 KB of embedded images | 1.8 s |

- **The page downloads the core and the first animations. At the same time, the worker gets its own code.** The page only starts the downloads
  and passes on what arrives. Compiling and parsing happen on other threads. If a download fails, the worker tries again. Chromium loads
  the scripts of workers after everything else, including photos, so nothing else may wait for `worker.js`.
- **Every download asks to come last** (`priority: 'low'`). On servers that respect this, a page with a photo has its largest paint 370 ms
  earlier than with an engine that loads first. The animation starts no later, because it waits for `worker.js` anyway.
- **Only the worker waits for idle time.** The downloads don't, so a busy page doesn't delay them.
- **Modules start from a guess.** As soon as the file has arrived, the worker looks for a few words in it, while the core is still loading.
  These are the lines with `?` in `scripts/modules.txt`. The engine decides in the end: it loads a missing module later, and doesn't use a
  wrong guess.

Each of these saves a round trip. Of 178 website files that need a module, the guess finds all modules for 149. The others are archives. Their text
can't be searched before the module that unpacks them has arrived.

### When a download breaks off or is refused

A download that breaks off gets two more tries, each after half a second (`insist` in `download.ts`). An answer from the server is final. If the
page made the first request, the worker asks once more in both cases. After that, the element fires `error`. If a plugin added a still, it stays
visible.

| File | Requests if it always breaks off | Requests if it is always refused |
|---|---|---|
| `element.js`, `index.js`, `page.js` of the small players | 1 | 1 |
| Script of the worker | 3, with `priority` or from the head 4 | the same |
| Engine, or the wasm of a small player | 4 | 2 |
| Animation | 4, in the small players 3 | 2 |

- **Scripts of the page** are loaded by the browser. Chromium, Firefox and WebKit all ask once. If that fails, none of our code runs: there is no
  player and no `error` from the element, and the still stays. Only the `<script>` gets an `error`. A reload tries again.
- **A worker doesn't say what is wrong** with its script. So a script that is refused is tried again like one that broke off. The worker also loses
  everything that was sent to it, and a canvas can be sent only once. So the page keeps everything until the first message from the worker. This
  costs no measurable time, except on a page with one long task after the other. There, the first frame can come one task later.

### An animation that is the first thing to see

By default the rest of the page loads first. On a page with many photos, that can take seconds. If an animation at the top is as important as the
photos, give it `priority`. The page then downloads the engine, the animation and `worker.js` before the photos, and the worker starts from the HTTP
cache.

- The early request for `worker.js` is what helps, because browsers download the script of a `new Worker` after all photos.
- Only the bundler knows the URL of `worker.js`. So `script()` in `page.ts` takes it out of the expression that bundlers rewrite.
- We tried loading only `worker.js` early. It was not worth it: 85 ms sooner after one photo, and nothing after seven, where the engine is what
  arrives last.
- A `blob:` worker that imports `worker.js` would need no cache. But Vite's workers find their files with `self.location`.

It is even faster to start the downloads in the `<head>`, before any stylesheet or script:

```html
<script>
  bloddieEarly = { worker: fetch('/dist/worker.js').then((response) => response.arrayBuffer()) }
  for (const url of ['/dist/engine.wasm', '/dist/original.wasm', '/hero.json'])
    bloddieEarly[new URL(url, document.baseURI)] = fetch(url)
</script>
```

- The player takes over these responses, so Chromium, Firefox and WebKit download each file once.
- Only `worker.js` must come out of the HTTP cache, so it needs a `Cache-Control` that allows this.
- Use the exact URLs. With a bundler, use the ones it has made. A URL that nobody asks for later is a wasted download.
- Don't use `<link rel="preload" as="fetch">`. WebKit doesn't give these downloads to `fetch()`. Safari would download the engine and the file again
  if they are still loading.

Both are a trade. Measured from navigation, on a page with its own code and one photo or seven, with 4x CPU, 1.6 Mbps and 150 ms:

| | largest paint | first motion |
|---|---|---|
| one photo | 816 ms | 1287 ms |
| one photo, `priority` | 1208 | 1083 |
| one photo, with the script | 1204 | 920 |
| seven photos | 2280 | 3480 |
| seven photos, `priority` | 2700 | 1099 |
| seven photos, with the script | 2692 | 927 |

These numbers are for servers that send urgent files first. If all downloads share the connection evenly, the script makes the first paint 180 ms
later and gains nothing. On a page with little else to download, it gains 175 ms. `PRELOAD=1 node test/load-cost.ts` compares both on an empty page.

## Images

A file says how large an image is. That is often many times what the canvas shows. So images are decoded for the size of the canvas, and we keep their
files for later.

The engine plans this in its own module (`album.blood`, `pictures.blood`), which also has the code that draws images. The worker (`images.ts`)
downloads and decodes them, and gives them to the engine. Emoji are drawn as images too, so text with emoji asks for this module. Without it, emoji get
the color of the text.

- **When:** the first frame only waits for its own images. After that, the engine evaluates up to three of the coming frames with each frame it draws,
  until it knows all of them. Images are decoded a second before they are visible. If one is late, the clock stands still, so no frame is drawn without
  it. An image that is still being downloaded doesn't stop the clock.
- **Size:** the size in the file, halved until it is just enough for the largest size on the canvas in the frames known so far. So an image has one to
  two times the pixels per side that are shown, and most changes of the canvas need nothing new. If they do, the old version stays until the sharper one
  arrives. Smaller versions wait 5 seconds.
- **Quality:** the rasterizer makes the same halves from a full image, so nothing looks different. Decoding at the exact size would save more, but the
  image is blurred again when it is drawn. The browser halves in steps at its default quality, which averages four pixels in every browser. `high` in
  Firefox and WebKit does not, and WebKit on Linux skips most pixels if it is done in one step. An image that doesn't have the shape that the animation
  says is cropped, as in lottie-web.
- **Memory:** there is one limit for the whole page, 12 million pixels. That is 64 MB with the smaller copies that the rasterizer makes. Above the limit,
  the images that are needed last go first, and those of animations out of view before all others. If the visible frames alone need more, all their images
  are decoded smaller, at exact sizes. No image is left out.
- **Sharing:** animations with equal images have their pixels once.
- **Failures:** a phone that is short of memory, or whose screen turns off, can fail to decode a good image, never answer, or break off a download.
  - The worker tries again at once, or after 2 s of silence.
  - If that fails too, the animation continues without the image. The worker keeps trying, and waits twice as long each time. Only a refusal by the
    server is final.
  - The file, the engine and its modules get two more tries when a download breaks off. A module gets 3 s three times, because after a sleep all timers
    end at once.
  - `faults.spec.ts` causes all of these failures and puts the worker to sleep.

Firefox and Safari need the main thread of the page for decoding. So a busy page delays images there.

**SVG images** are drawn by the page, because no browser decodes them in a worker. Of 3757 files in the corpus, 1 has any. So the page only loads the
script for it (`svg.ts`, 0.4 KB) when the worker meets one, see [below](#scripts-for-the-page).

- The script draws an `<img>` at the size that the engine asks for, up to 4 million pixels. So SVG images are sharp at every size. Nothing in them runs
  or loads anything.
- It uses a `data:` URL. With a blob, Chromium and Safari let nobody read the pixels of an SVG with HTML in it.
- A `Content-Security-Policy` must allow `data:` in `img-src`. If it doesn't, the image is left out with a warning.
- An image is drawn once, and again when it is needed at twice the size.

This is how long one drawing keeps the main thread busy in Chromium, and the same with a CPU that is four times slower. Firefox and WebKit take about as long.

| | 400 px a side | 1500 px |
|---|---|---|
| the icon in the corpus | 2 ms, 6 | 22 ms, 83 |
| 100 shapes | 3, 10 | 13, 50 |
| 2000 shapes | 23, 94 | 76, 454 |

## Sound

The [compiled player](compiled-files.md#play-sound) gets its score from the build.
See [compiled sound](decisions/0014-compiled-sound.md) for first-frame times, transfer sizes and the audio inventory.
The engine waits until a page
sets `sound`. Then the page loads `sound.ts` (3.3 KB), and the worker loads `score.ts` (1.9 KB) and the module `sound` (3.6 KB). A page that never sets it
pays 0.2 KB of the core, 0.15 KB of `index.js` and 0.06 KB of the worker.

- **The worker** asks the engine for a score, see [abi.md](abi.md#sounds). It gets the sound files and sends both to the page through a `MessagePort`. After
  that, it reports where the picture is, `{ frame, time, speed }`, and which frames repeat how often. It only does so if this is not what the page expects
  from the last report: after a start, a seek, a change of speed, or a delay of more than 60 ms. While an animation plays or loops normally, there are no
  messages.
- **The page** plans notes on the clock of the audio hardware, with Web Audio. Each run of joined notes gets one source. One `AudioContext` serves all players.
  It is suspended after a second of silence.
- **Ahead:** the page plans 8 seconds, also across the ends of loops. It plans more when half of that is over. So sound survives a page that is busy for 4
  seconds. Planning everything at once would be simpler, but with 3500 sources the audio thread of Chromium falls to 36% of real time, and Firefox to 89%. A
  piece of 4000 notes now has at most 135 open sources, and takes the main thread 1 ms per second.
- **A change of speed** keeps the sources that play and changes their `playbackRate`. Sources that have not started are planned again. A page can call
  `set({ speed })` for every frame, for example to stop a record slowly. Then only half a second is planned, and the rest when the changes end. The same applies
  to states of a state machine whose picture continues where it was. Any other change of the position fades out what plays, in 30 ms, and starts there.
- **In step:** the time of the picture is that of the display refresh. The latency of the audio output is subtracted.
  - We measured with a sound whose pitch tells the position in it. It is 25 to 57 ms from the picture in the three browsers. This was measured before the audio
    output, because a page can't check its latency.
  - A sound that starts with the picture is heard from its beginning if it is less than 100 ms late. A short sound without its attack is not the same sound.
  - If sound and picture are more than 8 ms apart, the sound plays 1% faster or slower until they are together, or 2% after a change of speed. This also
    corrects clocks that differ.
- **Wireless headphones** often add about 200 ms.
  - If a start would be more than 100 ms late because of that, the sound starts in its middle, where the picture is. Only a sound that is so short that little
    would be left, such as a drum on a pad, is played whole and late. What comes after it is on time.
  - If the difference grows to more than 120 ms during playback, for example when somebody puts on headphones, there is one jump with a fade of 30 ms, within half a
    second.
  - Browsers report 0 while they don't know the latency. Chrome does so for 100 ms after every pause. Until then, the last known latency counts.
- **Blocked** by the browser until a visitor clicks or types: the picture never waits. The first such event anywhere on the page starts the audio hardware, and
  the sound starts where the picture is. Safari must start it in the event itself. So `set({ sound: true })` doesn't wait for anything once `sound.js` has loaded.
  An explicit `sound: false` loads it ahead.
- **Silent** while the animation is paused, waits for an image, plays backwards, or isn't visible. That includes a hidden tab. `offscreen` and `hiddenTab` only
  change the clock, not this.
- **Speed** changes the pitch, as in After Effects and lottie-web.

## Scripts for the page

Some things only the page can do, and few animations need them. They are in separate scripts. The worker sends the event `helper` with the name of a script and one
end of a `MessageChannel`. The page imports the script and calls its `serve(port)`. After that, the worker and the script talk directly.

- To add one, export `serve` from a file in `src`. Then add its name to `Helper` in `protocol.ts`, its import to `helpers` in `page.ts`, and the file to
  `build.ts`, with a budget.
- Messages that are sent before the script has arrived wait in the channel. If the script can't be loaded, the error comes out of the port. Browsers remember this
  for as long as the page is open, so asking again is useless.
- Firefox loses an `ImageBitmap` in a port between a page and a worker. Send pixels.

## State machines

The state machines of a `.lottie` file run in the engine, in the module `machine`. No file asks for this module by itself. It is only loaded when an animation has the
option `stateMachine`, or a manifest that starts with a state machine.

- **`blood/machine` has the rules** and knows nothing about animations: states, guards, inputs, time. Its result is a list of orders.
  `blood/engine/machine.blood` carries them out on the player of the animation. It finds the layers at a point with `Evaluator.under`. This tests the box around what a
  layer draws and around all its paths, painted or not, turned like the layer.
- **Deciding and carrying out are two calls,** because a frame may be drawn ahead. The worker only takes that frame back if there is something to do.
- **A blend** (`eval/tween.blood`) writes the composition a second time, behind the first. Each property has two keys: where it is, and where the next state starts. So
  the drawing code knows nothing about blends, and to undo one, the lists are cut off. A file with more than 200,000 values gets no blend and changes at once.
- **`machine.js`** in the worker tells the engine what happens. It keeps one timer if there are guards on time, and only sends events while somebody listens. If a state shows
  another animation of the archive, it loads that on the same canvas and replaces the first one. `score.js` then uses the sounds of the new one. During a blend there are
  no sounds.
- **`interact.js`** in the page listens only to the kinds of pointer events that the state machine uses. It sends the kind and two numbers. It also sets the CSS background and
  opens links. Links are off by default, only work with `http` and `https`, and only after a click or a key press.
- **An engine that is replaced after a trap** starts its state machines again.
- **A compiled file** has its state machine in `blood/rig`, and `machine.js` talks to that through the same `Rules`
  ([0013](decisions/0013-compiled-state-machines.md)). It can switch solid color themes. Blends and other animations of the archive stay with the engine.

Files are untrusted, so there are limits:

- **Memory:** the text of a state machine can have 8 MB. This also limits the number of states, inputs and transitions. Reading takes time in proportion to the size, because
  names are looked up directly instead of searching through all of them.
- **Time:** an event may look at 100,000 guards and actions (`MAX_WORK`). An event in a score with 5,000 states and as many transitions from each takes 7 µs.
- **Pointer:** it can be on 256 layers.
- A state machine that runs in an endless loop is stopped and reports it. The animation continues.
- Anything over a limit causes a warning or an error. It never fails silently.

## Size budget (gzip)

| Shared worker and page | Limit |
|---|---|
| Main-thread entry | 3.3 KB |
| Worker | 9.2 KB |
| Core | 33 KB |

The first animation also needs a reader. A page with only compiled files can use a finished build instead.

| Loaded on demand | Limit | For |
|---|---|---|
| `original.wasm` | 41 KB | JSON and dotLottie files |
| `film.wasm` | 8.5 KB | compiled Lottie files |
| `film.js` | 4 KB | opening compiled files in the shared worker |
| `acts.js` | 1 KB | compiled rules for a state machine |
| `outlines.wasm` | 6.5 KB | lines and gradients |
| `fonts.js` | 2.25 KB | text without embedded glyphs, in the worker |
| `images.js` | 1.9 KB | files with images, in the worker |
| `machine.js` | 2.55 KB | a state machine that is used, in the worker |
| `score.js` | 2.4 KB | sound, in the worker |
| `sound.js` | 3.1 KB | sound, in the page |
| `svg.js` | 0.5 KB | an SVG among the images, in the page |
| `interact.js` | 0.75 KB | a state machine that listens to the pointer, in the page |

Modules have their limits next to their names in `scripts/modules.txt` and `scripts/linked.txt`. Raise a limit on purpose, or split the module in two. `pnpm build` prints all
sizes, also with brotli. The engine doesn't use `std.json`, because its exact float tables alone are 33 KB.

## Limits

A file of one KB can ask for hours of drawing, because repeaters, compositions, strokes, dashes and mattes multiply each other. So the limits are for a whole frame, not for each
of these features. They are far above what files need. The last column is the highest value in any frame of 8,278 real files (24 frames each, at 2 megapixels), without one test
file that is made to be too much.

| Limit for a frame | Where | At most | Real files |
|---|---|---|---|
| Points that are made, copied and drawn. A layer counts 32, a shape or letter 16, comparing four edges of a boolean 1 | `BUDGET` in `eval` | 4,000,000 | 958,445 |
| Work of the raster, about a nanosecond each, for each pixel of the canvas (and 20,000,000 on top) | `WORK_PER_PIXEL` in `raster` | 1,500 | 824, 628, 411; all others 222 or less |
| Bytes of the layers and masks that are open at one time | `MAX_HELD` in `raster` | 256 MB | 130 MB, the next 64 MB |
| Steps of expressions | `FUEL` in `expr` | 1,048,576 | |
| Pixels of decoded images, for the page | `engine/pictures.blood` | 12,000,000 | see [Images](#images) |

Anything above a limit is left out. It never causes a trap, and `info.warnings` gets "Too much to draw: part of it was left out". From then on, this animation gets a 16th of the time
and points, because it would block all others again and again. How often it draws depends on the budget of the page, as always. The first frame of the worst files takes some tenths of a second at the
size of a card. A file of megabytes can still be slow within the limits: one with 100,000 lines from edge to edge takes seconds for a frame.

A frame is redrawn in up to four parts, and what lies in several of them is drawn for each. If that takes too much time, the engine draws the frame again in one part. So a frame never
loses content only because its changes are far apart.

A boolean gets a quarter of the points that are left. That is 20 times what any of the real files needs. If it takes more, its paths are drawn as if they were not merged, and what
comes after it is still drawn. It still counts as too much, so the next frames get less time.

**Memory** of the engine can grow to 768 MB. This maximum is in the declaration of the core (`scripts/build-wasm.sh`). It starts at 1 MB and grows as needed. iPhones end a page at about
1.5 GB, and Safari needs the old and the new memory at once while it grows. So a larger maximum would not help. The most a real file has taken is 271 MB.

**The small players** play what the build has made. `packages/tiny/src/draw.ts` refuses a file as soon as something in it points outside of it. So a damaged file causes an error, not an
endless loop. `blood/tiny` draws whatever is left of a damaged file.

## Failure

A trap ends one call, not the instance. The worker marks that animation as failed and reports `error`. The others keep playing. If the engine itself is unusable, the worker creates a new
one and reloads the healthy animations, each at the frame where it was.

If there is no more memory, that animation gets the error "The animation needs too much memory". The engine is then always replaced, because the memory of an instance never shrinks. A
trap doesn't say what caused it. If more than 128 MB are in use, we count it as missing memory.
