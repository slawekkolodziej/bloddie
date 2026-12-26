# The page for Bloddie

One page about the player, made with it. Static files, built with Astro and [`bloddie/astro`](../astro).

```sh
pnpm animations [NAME...]   # draws src/anim/ anew
pnpm build                  # into dist
pnpm dev
pnpm test                   # the built page in Chromium, Firefox and WebKit
pnpm lighthouse [RUNS]      # the built page against a budget: 100 four times, and no layout shift. Needs an idle machine
node scripts/measure.ts     # what the page says about sizes, times and looks. Needs an idle machine
node scripts/relative.ts FOLDER   # builds it for any folder, with relative URLs only
```

Build the player and the plugins first: `pnpm build && pnpm build:plugins` in the root.

## Where things are

- `animations/` has the scripts that draw. `lottie.ts` and `riv.ts` know the formats, and each other file draws one animation. `look.sh` shows frames as a picture.
- `src/anim/` has what they wrote. A build turns it into CSS or compiled files.
- `src/data/numbers.ts` gets every number that is not measured by the build itself: from the documents in this repository, or from `measured.json`, which `scripts/measure.ts` writes. The build stops if a document does not say it any more, and a test fails if the players have another size than when they were measured. `scripts/weigh.ts` fills in what the build knows.
- `src/data/links.ts` is empty until there is a repository and a package. `src/data/snippets.ts` has all examples, written for the one package `bloddie`.
- `src/pages/try.astro` plays files of visitors, so it is the one with the full engine. Nothing is uploaded.
- `src/pages/inside.astro` is what happens to who holds the drop in the name. The page loads it into a frame only then, since a page has one kind of player.

## The words

Short sentences that somebody understands who has never heard of Bloddie, with capitals where they belong. Labels, tabs, tables and lists are not sentences and stay small. A joke may come after the fact, not instead of it. Each picture means one thing everywhere:

- *pulse*: an animation that moves, so frames per second.
- *flow*: the main thread. A heavy script *clogs* it.
- *medicine* and *placebo*: Bloddie and lottie-web in the trial. The drawings in the dish are *germs*.

Below a chart, in this order: what it shows, what that means for a visitor, and how it was measured. No words that need a second reading, such as *geometric mean* or *median of 7*: those are in `scripts/measure.ts` and the documents.

How early the first frame is seen is measured by itself (`seen` in `src/data/measured.json`), not as FCP or LCP: the text decides about the first, and the second leaves out SVG inside of a page, which is what lottie-web draws. Both would say that there is no difference.

Blood here is medicine. No vampires, and nothing that goes with them.

## The trial

The dish can play its drawings with lottie-web instead, and a button clogs the main thread for two seconds. The page counts both alike, in
`src/scripts/page.ts`: one of the 37 drawings says which frame it draws, and time that is missing between two of those is a stop.
`src/scripts/placebo.ts` and lottie-web are loaded when somebody asks for them, and never before.

## The sea

The end of the page is a `.riv` file, drawn by `animations/sea.ts` with `riv.ts`, which knows the format. The build compiles it, and its tag is like all others. Its player loads when the sea is within 300 px of the window: 77 KB with the file. A state machine in it follows the pointer: a shark eats that when somebody clicks, and spits out a new one.

`src/scripts/sea.ts` does what only the page can do, and loads then, too:

- It hides the real pointer between the events `caught` and `landed` of the file. The pointer is back sooner when somebody leaves the water or presses a key, and after 2.8 seconds in any case.
- It tells the sea what happens on the text over the water, and while a finger scrolls. A click on a link stays a click on a link, and text can be selected.
- It sets the input `finger` for who has no pointer to lose. They get an old one, which sinks.

The picture is 3840 × 650 and is never drawn smaller than that on a wide window, so that the pointer in it is as large as a real one. The upper 60 are behind the section above, as room for the shark's nose, and the lower 140 are behind the text. For less motion there is only the picture, and `sea.ts` is not loaded, since listening to the sea would wake its player.

## The name

The drop in it can be pushed, and the key `B` does the same. All it can do is drawn in one file, `mark.json`, which a build compiles: 4.2 KB. `mark-times.ts` says what is where in it, and `src/scripts/mark.ts` which part plays:

- By itself it waits, jumps and lands, every nine seconds. Let go after a push, it jumps, too, and the longer it was held, the higher.
- Held, it swells and sweats for 3.6 seconds (`strain.ts`). The inside is loaded after the first 0.3. If that takes longer, the last 0.6 seconds go on until it is there.
- Then it bursts, if sound is allowed, or jumps away. From here on `inside.lottie` shows it, in the same place and pose, as it draws it with `strain.ts`, too. On the way out it falls into the gap, and the name goes on with the landing.
- A finger that scrolls lets it go without a jump. For less motion, nothing of this is there.

`docs/logo` has the name and the drop as still SVGs with the same outlines, and `logo-moves.svg` for the README. They are drawn by hand: change them, too, when `bloddie.ts` changes.

## Inside the drop

Who holds the drop in the name to the end gets into six `.lottie` files, about 360 KB, next to the 110 KB of the full player. This is a page for a Lottie player, so all that Lottie can do is in there: every picture, every sound, the song, and state machines for what happens.

- `inside.lottie` is in front: the drop that bursts, and the way back. `inside-way.ts` has where that is, by slots, since only the page knows where its name is. Holding is in it for its sound, and for who opens `inside.html` alone.
- `vessel.lottie` is behind: the vessel, and the song that gives the beat (`vessel-score.ts`). They fall asleep when nobody has tapped for two phrases, 20 to 40 seconds. That is a part of the file in which picture and sound slow down evenly, like a record that somebody stops (`slowed`). The eighth tap wakes them, on the next beat.
- `red.lottie`, `white.lottie`, `germ.lottie` and `drop.lottie` are the four in it (`residents.ts`). Each has a canvas, a machine and a sound of its own, so all of them can be tapped at once. A tap plays a note that fits the chord of the bar.

What is not Lottie, and why:

- `src/scripts/voice.ts` is how the drop sounds when it is pushed: a squeak, a tone that rises while it is held, and a bounce of three heights. A Lottie file with sound takes the full player, 110 KB, for somebody who may only have clicked once. These are a few oscillators, 1 KB with everything else in that file. When the inside is there, its own sound of the drop that fills goes on from the same tone.
- `src/scripts/inside.ts` starts them and passes on what one machine says to the others, as a machine knows only its own file. It also takes keys and buttons, and says in words what goes on, for screen readers.
- `src/scripts/looper.ts` is the memory: which of the four was tapped on which sixteenth of two bars, as a machine cannot keep a list. It plays nothing. A fifth of a second ahead it fires an event at the one whose turn it is, and tells with it how much of that is left.

`vessel-sound.ts` and `inside-sound.ts` make all sounds from sines, saws and noise, and `ffmpeg` with `libmp3lame` packs them. Things that are easy to break:

- The player reads 4096 notes of a file and leaves out the rest. The song has nearly as many, and `vessel.ts` stops when there are more.
- The song never jumps on a beat, but a moment before one in which nothing begins (`UPBEAT`). So what comes then is on time. A sound that has to go on across that begins before it (`BEFORE`).
- Falling asleep is drawn, not a state with a lower speed. A machine can only change the speed in steps, which looks like stutter.
- The notes of one of the four are 8 seconds apart, as the player plans that far ahead and would plan the next one, too.
- It makes no sound before somebody has clicked, typed or tapped, stops when one leaves, and is not there for who asked for less motion. `mute` inside also holds for the drop in the name, until the page is loaded again.
- A phone unlocks sound only when a finger goes up, never when it comes down, and each audio context by itself. So there is one for page and frame, in `voice.ts`, and any tap on the drop unlocks it for good. Nobody gets inside before that, as half of it would be missing: held on a phone before the first tap, the drop jumps away in the end (`ready`). With a mouse or a key, holding it is enough.

## Hosting

Any host for static files does. `scripts/serve.ts` is an example with all of this:

- Compress HTML, JS, SVG, WebAssembly and `.bin` files, with Brotli if possible. Fonts and `.lottie` are compressed already.
- `_astro/*` has a hash in every name: `cache-control: public, max-age=31536000, immutable`. All other files: `public, max-age=300`.
- Leave the old `_astro/*` there for some days when you put up a new version. A page that is open loads parts of the player only when a file needs them.
- `content-type: application/wasm` for `.wasm`, or browsers compile it later than they could.
- These headers. The inline scripts and styles are why there is `'unsafe-inline'`; the page takes no input from anybody that it would show.

```
content-security-policy: default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
strict-transport-security: max-age=63072000; includeSubDomains
x-content-type-options: nosniff
referrer-policy: strict-origin-when-cross-origin
cross-origin-opener-policy: same-origin
permissions-policy: camera=(), microphone=(), geolocation=()
```

Set `SITE=https://…` for canonical links, and `BASE=/folder` if it is not in the root.

The typeface is Spline Sans Mono (SIL Open Font License), reduced to the letters that the page has.
