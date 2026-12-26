# Architecture

One goal decides everything: **an animation must not cost the page anything it can notice.** The
main thread only observes and forwards; one worker owns one WebAssembly engine, written in Blood,
that parses, animates and rasterizes every animation on the page.

```
main thread                    worker                                 wasm (Blood)
-----------                    ------                                 ------------
<bloddie-player> / Player      fetch, decode images                   parse   JSON / .lottie -> model.Comp
IntersectionObserver     --->  one requestAnimationFrame loop   --->  playback clock, loops, events
ResizeObserver                 visible, playing animations only       eval    Comp + frame -> dlist.List
transferControlToOffscreen     putImageData(damage rect)        <---  raster  List -> pixels, damage only
```

## Why a software rasterizer

- One implementation of masks, mattes, blends, blur and gradients: no per-browser differences, and
  golden tests run natively without a browser.
- Browsers cap WebGL contexts at about 16; a page can hold any number of these canvases.
- Most Lotties are small. SIMD coverage plus damage tracking fits them in well under a millisecond.
- `dlist` is the seam: a GPU backend can replay the same list later. See [the decision](decisions/0001-render-backend.md).

Cost grows with pixels. Large canvases are kept affordable by damage rectangles, a device-pixel
budget per canvas, and skipping frames that evaluate to the same display list.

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
| `rive_compile` | a `.riv` file | a program, a compiled file, SVG or CSS, as wasm for Node; build time only |
| `cli` and `rive_cli` | a file and a frame | PNG, timings; developer tool, never shipped |

Dependencies only point down: `geom <- dlist <- raster`, `model <- {parse, expr}`, `{geom, dlist, model, expr} <- eval`,
everything `<- engine`. At build time `dlist <- still <- sheets`, `tween <- {sheets, flat}` and
`{engine, still, sheets, flat, tiny} <- precompile`.

**Compiled files.** The Vite plugin turns most animations into files that need no engine ([0003](decisions/0003-flat-files.md)). Pages
with them run the same element, `Player`, `Stage`, pacing and clock as all others: `packages/tiny/build.ts` bundles the player's worker
with `engine.ts` replaced by one that calls `blood/tiny`, and for the 2D canvas also `animation.ts`. So a change to the worker reaches them, too. What only the engine can do is behind `ENGINE`, which is `false` there: state machines
and sound fall out, but for the methods of `Player`, of which `stateMachineStart()` says what to write instead.
Files with images get a worker that also plays them before all images are there ([0006](decisions/0006-images-while-playing.md)).

**Rive files.** `.riv` files have players of their own, so that pages without such a file download nothing for them ([0008](decisions/0008-rive.md)). The build turns one that only plays an
animation into CSS or a compiled file, like a Lottie file. One with a state machine becomes a program, and `packages/rive` plays it: the same `Player` and worker again, with `blood/reel` behind them.
`bloddie/riv` does the translation in the browser instead.

A page can have both kinds. There is one `<bloddie-player>` for them, and `static Player` of its class says who plays. `packages/rive` puts a function there that picks a player by the file (`teach.ts`). Each player has its own worker.
If a page has another player anyway, only `gate.ts` (1.1 KB) is in its head, and loads the rest when a `.riv` file comes near the viewport. Until then such a tag has `data-css`, which keeps the other player off, and `data-rivb` with the URL.

**Components.** Those for React, Vue and Svelte (`packages/components`, built into the package `bloddie`) only write a `<bloddie-player>`: options are attributes, so the framework itself
changes just those that differ, and no code of ours runs after a render. What goes into the element is written once, because the player hides the picture in it. They import the engine by way
of `engine.js`, a file with nothing else, and the plugins replace it with nothing: there each import brings the player it needs, and the build knows from the imports alone which one that is.

**The package.** npm gets one, `bloddie`, whose `package.json` is that of `packages/player`. The other packages stay private and build into its `dist/`: the components next to the player, and
all plugins into `dist/plugins/` (`packages/release/build.ts`), in one go so that they share their code and the one copy of `packages/core/dist`. `packages/release` also has the README for npm and
the notices of others' work. `pnpm release` builds everything, packs it, and tests the packed file: publint, attw, and a page for each bundler and framework in projects outside of the
repository, with npm and pnpm. `test.ts` there says how to try other versions of a bundler or of Node, which is where the ranges in `peerDependencies` and `engines` come from. It publishes nothing, and `private: true` keeps others from it.

## Rules that keep it fast

- **No allocation per frame** once warm. Buffers are cleared and reused.
- **Same list, no work.** `raster` reduces every op to a hash of all that decides its look, and keeps
  those of the last frame. Equal lists skip the frame; otherwise only the union of changed op bounds is
  cleared, redrawn and uploaded.
- **Layers are the expensive op.** `eval` emits `Push` only when opacity, blend, matte or effects
  need isolation, and uses `PushClip` for plain masks.
- **The page pays nothing up front.** The worker and wasm load only when the first animation nears
  the viewport.

- **What lies still is drawn once.** Where that saves drawing half a canvas in every frame, the ops at the bottom
  that do not change are kept as a finished picture and copied. It takes as much memory as the canvas, which is given
  back on a new size, a pause, at the end, and when nobody looks. No frame draws more than it would without, so it
  takes about a second until the picture is ready. Over 352 website files at 1000 px that saves 5.1% of all drawing
  once they loop and 3.5% on the first play (up to 4 seconds). It is a few expensive files that gain: 27 by more than
  5%, some of them half. It costs 0.9 KB.
- **Fewer pixels before fewer frames.** Where frames take too long for 60 a second, or for every refresh of a slower
  display, the most expensive animations are drawn at 0.84 and then 0.7 of each side, and the browser scales them up.
  That takes a half of the time and shows in fine text and hard edges only
  ([measured](../packages/visual/README.md#on-a-desktop)). It has to be too much twice in a row, about a second, so
  single dear frames change nothing.
  - *Large canvases* may have 8.3 megapixels, which is 4K. Those with more than 2 get more such steps, up to six, so that
    all of them can get down to about 1 megapixel: a device that is too slow must not pay for a limit that is there for
    fast ones. For the same reason what moves begins with 2 megapixels and gets the others after half a second, once it
    is known what frames cost. So the first frame takes no longer than on a small canvas. At 8.3 megapixels a canvas takes 32 MB in the engine, and layers and the picture of what lies still come
    on top: the file with the most of them that was looked at takes 250 MB, and 105 at 2 megapixels. Phones stay
    below 2 megapixels, since they get at most 2 pixels per CSS pixel. Compiled files that the browser's canvas draws stay
    at 2: [what they cost](decisions/0003-flat-files.md#large-canvases) shows too late, and elsewhere.
  - *What showing them takes* no clock in the worker sees. After each frame Safari copies the whole canvas twice while the
    worker waits, whatever has changed. Of a CPU canvas (`willReadFrequently`), which is the best for small ones, a Mac
    shows only 33 frames a second at 6.5 megapixels, and 74 of the default kind
    ([measured](../packages/visual/README.md#in-safari)). So in Safari those that have more than 2 megapixels with all their
    pixels get that kind. They keep it when their size changes. So a small canvas that is enlarged, as by a card that opens, stays at 2
    megapixels in Safari, also when it stands still. WebKit on Linux always gets CPU canvases, since others crash in workers. Giving up pixels for refreshes that are lost was tried as well, and did nothing on that Mac: the page
    was held up, too, so the worker took its rhythm for that of the display and missed no refresh.
  - *Back*: what more pixels cost only trying can tell. It takes one step back at a time, the first after 4 seconds, and
    after each failure it waits twice as long, up to 2 minutes, or an eighth of that where frames became cheap.
  - *Sharp when still*: what is paused, at its end, or was drawn for half a second without a change gets all its pixels at
    once. Time that goes by without a frame does not count: where frames take longer than that, everything would seem to
    stand still, get more pixels, and take longer yet.
  - *Nothing jumps*: of the sizes near by it takes one that has the same shape in whole pixels. The canvas gets its new
    size and its picture in the same step. Images are not decoded again for it.
  - *Where that is not enough*, or it is not the pixels that take the time, it is sharp again and draws on every other
    refresh, and only gives up pixels if that is too much as well.
  - The small player whose canvas the browser draws has no part in it: what a frame costs there nobody tells it.
- **An even rhythm before a high rate.** Where that is not enough, as on slow phones,
  the most expensive animations draw on every 2nd, 3rd or 4th one: the fastest that the worker can keep. Displays with
  more than 60 Hz get down to 60 first, before anything loses pixels. Work may take
  nine tenths of a refresh. What frames cost is a mean that follows what they take, faster up than down. How fast is a compromise: in one file
  frames cost four times as much from the third second on, and stutter until that is noticed, but whoever believes every
  dear stretch at once draws others at half the rate they could have. A dear frame now and then does not count, and because processors make frames dearer
  when there are fewer of them, a slowed animation tries the faster rhythm early, but after each failure half as often.
  Tuned on [a real phone](../packages/visual/README.md#on-a-phone).
- **Frames follow the display.** Chromium and Firefox call `requestAnimationFrame` of a worker for each refresh. WebKit
  has a timer of 15 ms there that knows nothing of the display
  ([bug 232918](https://bugs.webkit.org/show_bug.cgi?id=232918), open since 2021), so some refreshes get no frame and
  others two. The worker tells by behaviour: only the timer passes the current time. Sites that aren't cross-origin
  isolated have clocks with whole milliseconds, where the display can look like that too. So the worker also compares
  its own calls with those of the page: a timer drifts through them. Once WebKit follows the display there as well,
  this never starts, or on such sites ends after one look. Where it is a timer, the page notes when `requestAnimationFrame` calls it, 20 times
  at first and then 4 times every other second, with no work in those calls and none at all while nothing plays or
  nobody looks. `clock.ts` finds the refreshes from that and sets its own timer, so that frames are done in the middle
  between two of them: the display takes them shortly before a call, and that is as far from both ends as it gets. It
  goes with other displays. Once the refreshes are known, a page that is called at another time does not move them: Safari
  does that for seconds after its layers were late once. Only when it stays so for 6 seconds, or comes at another pace, are
  they looked for again.
- **A busy page does not slow down the worker.** A page can only be called late, and at most once for each refresh. So when
  it is called less than 57 times a second, or for every second refresh of a known display, it has missed some, and the
  worker goes on. Low Power Mode looks the same from the times, but there the main thread is free. So the page also says how
  long it was busy at worst: how late it heard the question, and how long a timeout took after each of the calls. In WebKit
  timeouts go before other tasks, so there only the question shows those; it counts twice. After 4 looks in a row where that
  was at most 12 ms and the calls came evenly, it is the pace of the system, and the worker follows it. One look at a busy
  page takes back half of that, so a page that is busy now and then in Low Power Mode still gets there. What a busy page says
  is only good for a first guess, and is asked again every 0.3 seconds. When it has time again, all is well within about half
  a second. What cannot be told apart:
  - A page with nothing to do that the browser calls for every second refresh because the GPU is behind looks like Low
    Power Mode. The worker goes along.
  - A page that is busy from the beginning hides how fast a display with more than 60 refreshes is. Until it has time,
    those with 120 may get 60 frames a second.
- **Frames are drawn ahead.** At each refresh the worker first shows what it drew the last time, and then draws the next
  frame. So frames come at the same early moment whatever they cost, and one may take nearly a whole refresh, or longer
  now and then. It is one frame and no more, and the picture is not later than before: a frame is drawn for the time it
  is shown at. Whatever changes the animation takes it back (command 11), clock included, and what is drawn then is shown
  at once. While something changes in every frame, as with scrolling, nothing is drawn ahead. Events come with the frame on
  screen. It takes no more work and no memory, since the framebuffer is there anyway, and 0.4 KB. `ahead.spec.ts` runs
  random pages with and without it, and every refresh has to be the same. The small player on the browser's canvas does
  without: it only gives orders there, in under 1 ms, and the browser carries them out later in either case. A second
  canvas would cost memory and a copy to save nothing.
- **A file downloads only what it uses.** See below.

## Modules

One Blood build is cut into a core, `engine.wasm`, and modules that only some files need. After loading
a file the engine answers which ones it takes ([abi.md](abi.md#modules)); the worker downloads them in
parallel and shows the first frame when they are there.

- **[`scripts/modules.txt`](../scripts/modules.txt) has the rules**: per module the functions through
  which it is entered. `blood/split` walks the call graph and moves everything that only those reach, so
  shared code stays in the core. The build fails if an entry is gone, or if a function that has to be fast
  for every file ends up outside of the core.
- **To add a module**, add a line there and run `scripts/modules.sh`, which generates the bits and URLs
  for Blood and the worker. Then answer its bit in `eval.needs` and look for it before every call into the
  module. Under about 2 KB it is not worth the request.
- **Constants stay in the core**, whoever reads them. A line that starts with `>` moves a long text into the
  module above it, if nothing else reads that text.
- **What hardly any file has goes into `rare`**, however little it is worth for the average: nobody else pays for it.
  The core knows only that an effect is none of the common ones (`EffectKind.Rare`); the module looks at the name.
  One that does nothing, such as a glow of strength 0, is dropped there. Each takes from the budget of the frame by the
  area it covers, so a file full of them loses some instead of blocking the worker, and above 2 megapixels the same ones. At 2 megapixels most take 1 to
  15 ms a frame, a blur along a line, fractal noise and CC Sphere 40 to 65 ms. Skottie draws those three, CC Toner
  and Sharpen, and is what they are compared with. For the others neither Skottie nor lottie-web is a reference, so
  `pnpm visual` counts files with them as wrong when they are right: look at them.
- **Motion blur is in `rare`, too** (`eval/motion.blood`, `raster/shutter.blood`). A layer gets it if its own switch and that of the composition are on (`mb` in both), as in After
  Effects. No file from real use has both, and there is no option to turn it on. It is the mean of up to 64 pictures of the layer, from when the shutter opens to when it closes, both
  included, added up in 16 bits. There are as many as the layer moves by pixels, and no more than the file says; one that stands still is drawn once, as without. Whatever is too much for the
  frame gets fewer pictures and then none, so it is sharp but not missing. A device that is too slow gets a smaller canvas as always, and on that a movement is fewer pixels and so fewer pictures. A
  precomposition blurs by where it is, not by what moves in it: the layers in it have switches of their own. Neither CSS nor compiled files can do it, so a build leaves such a file to the engine.
  Only CanvasKit up to 0.39 has something to compare it with. It draws 16 pictures in 6 ms where one takes 0.7 (a star that fills a canvas of 500 pixels).
- **Gates, not lazy loading.** The core checks a mask before it calls into a module. Loading at the first
  call would have to be synchronous, which stalls every animation on the page, and a failed download would
  leave a call half done.
- A download that fails leaves features out of the animations that wanted them, with one warning. The next
  animation tries again.

## The first animation

On a slow connection the order of downloads matters more than their size. `node test/load-cost.ts` in
`packages/player` measures it with 4x slower CPUs, 1.6 Mbps and round trips of 150 ms, from creating the
player to the first frame. For the median file from a website (docs/corpus.md): 0.7 s if it needs only the
core, of which 0.6 s are the core itself, 0.8 s with a module or as an archive, and 1.8 s with 150 KB of
embedded images.

- **The page gets the core and the first animations, the worker its own code, at the same time.** The page only
  starts the downloads and hands over what arrives; compiling and parsing happen on other threads. If a download
  fails, the worker tries again. Chromium gets the scripts of workers after everything else, photos included, so
  nothing else may wait for `worker.js`.
- **Everything asks to come last** (`priority: 'low'`). On hosts that follow such wishes, a page with a photo has its
  largest paint 370 ms earlier than with an engine that goes first, and the animation starts no later, since it
  waits for `worker.js` anyway.
- **Only the worker waits for idle time**, not the downloads. So a page that is busy delays nothing.
- **Modules start from a guess.** As soon as the file is there the worker looks for a few words in it, the
  lines with `?` in `scripts/modules.txt`, while the core is still arriving. The engine has the last word: a
  module nobody guessed is loaded later, and one guessed wrong is not used.

Each saves a round trip. Of 178 website files that need a module, 149 have all of theirs guessed; the rest
are archives, whose text cannot be searched before the module that unpacks them is there.

### When a file breaks off or is refused

What breaks off gets two more tries, each after half a second (`insist` in `download.ts`). What a server answers is final.
If the page was the first to ask, the worker asks once more in both cases. After that the element fires `error`, and keeps
its first picture if a plugin put one there.

| File | Asked for, if it always breaks off | If it is always refused |
|---|---|---|
| `element.js`, `index.js`, `page.js` of the small players | 1 | 1 |
| Script of the worker | 3, with `priority` or from the head 4 | the same |
| Engine, or the wasm of a small player | 4 | 2 |
| Animation | 4, in the small players 3 | 2 |

- **Scripts of the page** are up to the browser, and Chromium, Firefox and WebKit all ask once. Then none of our code runs: no
  player, no `error` of the element, and the first picture stays. Only the `<script>` gets an `error`. A reload tries again.
- **A worker does not say what is wrong** with its script, so one that is refused is tried again like one that broke off.
  It also loses all it was sent, and a canvas can be sent only once. So the page keeps everything until the worker has
  said its first word. That costs no measurable time, except on a page with one long task after the other, where the
  first frame can come one task later.

### An animation that is the first thing to see

By default the rest of the page goes first. With many photos on a page that can take seconds. If an animation at
the top matters as much as they do, give it `priority`: the page then downloads the engine, the animation and
`worker.js` before the photos, and the worker starts from the HTTP cache. Asking for `worker.js` early is the point
of it, since browsers download the script of a `new Worker` after all photos. Its URL is known to the bundler
alone, so `script()` in `page.ts` takes it out of the expression that bundlers rewrite. (Only `worker.js` early and the
rest late was not worth it: 85 ms sooner after one photo, nothing after seven, where the engine is what waits. A
`blob:` worker that imports it needs no cache, but Vite's workers find their files with `self.location`.)

Stronger still is to start the downloads in the `<head>`, before any stylesheet or script:

```html
<script>
  bloddieEarly = { worker: fetch('/dist/worker.js').then((response) => response.arrayBuffer()) }
  for (const url of ['/dist/engine.wasm', '/hero.json'])
    bloddieEarly[new URL(url, document.baseURI)] = fetch(url)
</script>
```

The player takes over these responses, so each file is downloaded once in Chromium, Firefox and WebKit. Only
`worker.js` has to come out of the HTTP cache, so it needs a `Cache-Control` that allows that. A URL that nobody asks
for later is a wasted download: use the exact ones, and with a bundler those it has made.

Do not use `<link rel="preload" as="fetch">` for this. WebKit does not give those to `fetch()`, so Safari downloads
the engine and the file again if they are still on their way.

It is a trade, from navigation, on a page with its own code and one photo or seven, 4x CPU, 1.6 Mbps and 150 ms:

| | largest paint | first motion |
|---|---|---|
| one photo | 816 ms | 1287 ms |
| one photo, `priority` | 1208 | 1083 |
| one photo, with the script | 1204 | 920 |
| seven photos | 2280 | 3480 |
| seven photos, `priority` | 2700 | 1099 |
| seven photos, with the script | 2692 | 927 |

Those are for hosts that send what is urgent first. Where all downloads share the line evenly, the script makes the
first paint 180 ms later and gains nothing, unless the page has little else to download: then it gains 175 ms.
`PRELOAD=1 node test/load-cost.ts` compares both on an empty page.

## Images

A file says how large an image is, which is often many times what the canvas shows. So images are decoded
for the canvas, and what is kept for later is their files. The engine plans that, in a module of its own
(`album.blood`, `pictures.blood`), which also has the code that draws them; the worker (`images.ts`) downloads,
decodes and hands over. Emoji are drawn as images too, so text with them asks for that module, and without it
gets them in the color of the text.

- **When**: the first frame waits for its own images and no others. After that up to three of the coming frames
  are evaluated with each one drawn, until all are known, and images are decoded a second before they are seen. If one is late, the
  clock stands still instead of drawing a frame without it. Only a download does not hold it up.
- **Size**: the size in the file, halved until it is just enough for the largest it gets on the canvas in the
  frames known so far. So it has one to two times the pixels a side that are shown, and most changes of the
  canvas need nothing new. When they do, the old version stays until the sharper one is there; smaller ones
  wait 5 seconds.
- **Quality**: these halves are the same that the rasterizer makes of a full image, so nothing looks different.
  To decode at the exact size saves more, but is blurred again when it is drawn. The browser halves in steps
  at its default quality, which averages four pixels everywhere; `high` in Firefox and WebKit does not, and in
  one step WebKit on Linux skips most pixels. What does not have the shape the animation says is cropped to
  it, as in lottie-web.
- **Memory**: there is one limit, 12 million pixels for the whole page, so 64 MB with the smaller copies the
  rasterizer makes. Beyond it, what is needed last goes first, and animations out of sight before all others.
  If the frames on display alone need more, all their images are decoded smaller, at exact sizes. None is left out.
- **Sharing**: animations with equal images have their pixels once.
- **Failures**: a phone that is short of memory, or whose screen goes off, can fail to decode an image that is fine, never
  answer, or break off a download. So a second try follows at once, or after 2 s of silence. If that fails, too, the
  animation goes on without the image, and tries again and again, each time after twice as long. Only what a server
  refuses is final. The file, the engine and its modules get two more tries when a download breaks off, and a
  module has three times 3 s, since all timers are due at once after a sleep. `faults.spec.ts` injects all of this and puts the worker to sleep.

Firefox and Safari need the page's main thread for decoding, so there a busy page delays images.

**SVG images** are drawn by the page, since no browser decodes them in a worker. Of 3757 files in the corpus 1 has any, so
the page loads the script for it (`svg.ts`, 0.4 KB) only when the worker meets one, see
[below](#scripts-for-the-page). It draws an `<img>` at the size the engine asks for, up to 4 million pixels, so they are
sharp at every size, and nothing in them runs or loads anything. It takes a `data:` URL: from a blob, Chromium and Safari let
nobody read a drawing with HTML in it, and a `Content-Security-Policy` has to allow the URL in `img-src`. Where it does not,
the image is left out with a warning.

It keeps the main thread busy for so long each time, in Chromium, and with a CPU four times slower:

| | 400 px a side | 1500 px |
|---|---|---|
| the icon in the corpus | 2 ms, 6 | 22 ms, 83 |
| 100 shapes | 3, 10 | 13, 50 |
| 2000 shapes | 23, 94 | 76, 454 |

Firefox and WebKit take about as long. An image is drawn once, and again when it is needed at twice the size.

## Sound

Of 3757 files in the corpus two have a sound layer, and one of those a sound. So nothing of it is loaded, nor looked for, until a page
sets `sound`. Then the page loads `sound.ts` (3.1 KB), and the worker `score.ts` (1.9 KB) and the module `sound` (3.6 KB). A page that never
does pays 0.2 KB of the core, 0.15 KB of `index.js` and 0.06 KB of the worker.

- **The worker** has the engine write a score, see [abi.md](abi.md#sounds), gets the files and sends both to the page through a `MessagePort`.
  From then on it says where the picture is, `{ frame, time, speed }`, and which frames come again how often, but only when that is not what one would
  expect from the last time: after a start, seek or change of speed, or a hiccup of more than 60 ms. While something just plays, or loops, there are no messages.
- **The page** plans notes on the clock of the audio hardware, with Web Audio: one source for each run of joined notes. One `AudioContext`
  serves all players, and is suspended after a second of silence.
- **Ahead**: it plans 8 seconds, across the ends of loops, and goes on when half of that is over, so sound survives a page that is busy for 4 seconds. All at once would be simpler,
  but with 3500 sources the audio thread of Chromium falls to 36% of real time, and Firefox to 89%. A piece of 4000 notes now has at most 135 open, and takes
  the main thread 1 ms per second.
- **A change of speed** goes on with the sources that play: they get another `playbackRate`, and what has not begun is planned anew. A page can call `set({ speed })` for every frame, as
  for a record that is being stopped. Only half a second is planned then, and the rest when it is over. The same goes for states of a machine whose picture goes on where it was.
  Anything else that moves the picture fades out what plays, in 30 ms, and begins there.
- **In step**: the time of the picture is that of the display refresh, and the latency of the audio output is taken off. A sound whose pitch
  tells the place in it is 25 to 57 ms from the picture in the three browsers, measured before the audio output, whose latency nobody can check from a page. What begins with the picture is heard from its beginning if that is less than 100 ms late, since a short sound
  without its attack is not the same sound. If the two are more than 8 ms apart, sound plays 1% faster or slower until they are not, or 2% after a change of speed. That is also how it makes up for clocks that differ.
- **Wireless headphones** often take about 200 ms. When that makes a start later than 100 ms, sound begins in its middle, where the picture is. Only what is so short that little would be left of it,
  such as a drum on a pad, is heard whole and late, and what comes after it in time. More than 120 ms while it plays, as when somebody puts on headphones, is one jump with a fade of 30 ms, within half a second.
  Browsers say 0 while they do not know, Chrome for 100 ms after every pause, so the latency known last is what counts until then.
- **Blocked** by the browser until a visitor clicks or types: the picture never waits. The hardware starts with the first such event anywhere on the page,
  and then sound begins where the picture is. For Safari it has to start in the event itself, so `set({ sound: true })` does not wait
  for anything once `sound.js` is there. An explicit `sound: false` loads it ahead.
- **Silent** while the animation is paused, waits for an image, plays backwards, or cannot be seen: out of view and in a hidden tab, whatever `offscreen` and
  `hiddenTab` say about the clock.
- **Speed** changes the pitch, as in After Effects and lottie-web.

## Scripts for the page

What only the page can do, and few animations need, is in scripts of their own. The worker sends the event `helper`, with the
name of one and an end of a `MessageChannel`. The page imports it and calls its `serve(port)`, and is out of it from then on.

- To add one, export `serve` from a file in `src`, and add its name to `Helper` in `protocol.ts`, its import to `helpers` in
  `page.ts`, and the file to `build.ts`, with a budget.
- What is sent before the script is there waits in the channel. If it cannot be loaded, the error comes out of the port.
  Browsers remember that for as long as the page is open, so there is no point in asking again.
- Firefox loses an `ImageBitmap` in a port between a page and a worker. Send pixels.

## State machines

What a `.lottie` file says about interaction runs in the engine, in the module `machine`. No file asks for that by itself, and
nothing of it is loaded until an animation has the option `stateMachine`, or a manifest that starts with one.

- **`blood/machine` has the rules** and knows nothing about animations: states, guards, inputs, time. What it wants done
  is a list of orders. `blood/engine/machine.blood` carries those out on the animation's player, and finds the layers at a point with
  `Evaluator.under`, which tests the box around what a layer draws and around all its paths, painted or not, turned with it.
- **Deciding and obeying are two calls**, because a frame may be drawn ahead: only if there is something to do does the
  worker take that one back.
- **A blend** (`eval/tween.blood`) writes the composition once more behind itself, with two keys per property: where it is, and
  where the next state begins. So all that draws knows nothing about blends, and to undo one is to cut the lists off.
  A file with more than 200,000 values goes there at once.
- **`machine.js`** in the worker brings the engine what happens, keeps one timer if there are guards on time, and sends events
  only while somebody listens. If a state shows another animation of the archive, it loads that on the same canvas and
  has it take the place of the first. `score.js` follows to the new one's sounds, and there are none during a blend.
- **`interact.js`** in the page listens to those kinds of pointer events that the machine uses, no others, and sends the kind and two
  numbers. It also has the CSS background and links: off by default, only `http` and `https`, only after a gesture.
- **Bounds**, since files are untrusted. Memory: the text of a machine has 8 MB at most, and states, inputs and transitions cannot be more than fit in there;
  reading takes time in proportion, as names are looked up and not searched for. Time: an event may look at 100,000 guards and actions (`MAX_WORK`),
  so one in a score with 5,000 states and as many ways out of each takes 7 µs. The pointer can be on 256 layers.
  A machine that goes in circles is stopped and says so; the animation goes on. What is over a limit becomes a warning or an error, never nothing.
- An engine that is replaced after a trap starts its machines over.

## Size budget (gzip)

Main-thread entry 3.14 KB, worker 8.58 KB, core 76.29 KB. Of those the hooks for state machines are 0.1, 0.2 and 0.25 KB, which pages without one pay, too, but none with compiled files. Modules have their limits next to their names in
`scripts/modules.txt`, about 5% above their size: raise one on purpose, or make two of it. Text without
embedded glyphs loads another 2 KB (`fonts.js`) next to the worker, and files with images
1.9 KB (`images.js`), and those with a state machine that is used 2.55 KB (`machine.js`). The page loads 0.5 KB (`svg.js`) if there is an SVG among them, and 0.75 KB (`interact.js`) if a machine listens to the pointer. For sound it is 3.1 KB (`sound.js`), and 1.9 KB for the worker (`score.js`). `pnpm build` prints all of them, also with brotli. `std.json` is not used in the engine: its
exact float tables alone are 33 KB.

## Limits

A file of one KB can ask for hours of drawing, since repeaters, compositions, strokes, dashes and mattes multiply each other. What a frame may take is limited as a whole, not for each
of them. The limits are far above what files need: the last column is the most of any frame of 8,278 real files (24 frames each, at 2 megapixels), without one test file that is made to be
too much.

| Limit for a frame | Where | At most | Real files |
|---|---|---|---|
| Points that are made, copied and drawn. A layer counts 32, a shape or letter 16, comparing four edges of a boolean 1 | `BUDGET` in `eval` | 4,000,000 | 958,445 |
| Work of the raster, about a nanosecond each, for each pixel of the canvas (and 20,000,000 on top) | `WORK_PER_PIXEL` in `raster` | 1,500 | 824, 628, 411; all others 222 or less |
| Bytes of the layers and masks that are open at one time | `MAX_HELD` in `raster` | 256 MB | 130 MB, the next 64 MB |
| Steps of expressions | `FUEL` in `expr` | 1,048,576 | |
| Pixels of decoded images, for the page | `engine/pictures.blood` | 12,000,000 | see [Images](#images) |

What goes beyond is left out, never a trap, and `info.warnings` gets "Too much to draw: part of it was left out". From then on that animation has a 16th of the time and points, because it
would hold up all others again and again; how often it draws is up to the budget of the page as always. The first frame of the worst files takes some tenths of a second at the size of a
card. A file of megabytes can still be slow without going beyond: one with 100,000 lines from edge to edge takes seconds for a frame.

A boolean gets a quarter of the points that are left, 20 times what any of the real files needs. One that takes more shows its paths as if they were not merged, and what comes after it is
still drawn. It counts as too much all the same, so the next frames have less time for it.

**Memory** of the engine can grow to 768 MB, the maximum in the declaration of the core (`scripts/build-wasm.sh`). It starts at 1 MB and grows as it is needed. iPhones end a page at about
1.5 GB, and Safari has the old and the new memory at once while it grows, so a larger maximum would be none. The most a real file has taken is 271 MB.

**The small players** take what the build has made. `packages/tiny/src/draw.ts` refuses a file as soon as something in it leads out of it, so a damaged one is an error and not a loop without
an end; `blood/tiny` draws whatever is left of it.

## Failure

A trap ends one call, not the instance. The worker marks that animation failed, reports `error`,
and the rest keep playing. If the engine itself is unusable it is instantiated again and the healthy
animations are reloaded, each at the frame where it was.

When there is no more memory, that animation gets the error "The animation needs too much memory", and the engine is always replaced, since the memory of an instance never shrinks. A trap
does not say why it came, so with more than 128 MB in use it counts as that.
