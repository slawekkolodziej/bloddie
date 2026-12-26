# The page for Bloddie

One page about the player, made with it. Static files, built with Astro and [`bloddie/astro`](../astro).

```sh
pnpm animations [NAME...]   # draws src/anim/*.json and inside.lottie anew
pnpm build                  # into dist
pnpm dev
pnpm test                   # the built page in Chromium, Firefox and WebKit
pnpm lighthouse [RUNS]      # the built page against a budget: 100 four times, and no layout shift. Needs an idle machine
node scripts/measure.ts     # what the page says about sizes, times and looks. Needs an idle machine
node scripts/relative.ts FOLDER   # builds it for any folder, with relative URLs only
```

Build the player and the plugins first: `pnpm build && pnpm build:plugins` in the root.

## Where things are

- `animations/` has the scripts that draw. `lottie.ts` knows the format, and each other file draws one animation. `look.sh` shows frames as a picture.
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

Blood here is medicine. No vampires, and nothing that goes with them.

## The trial

The dish can play its drawings with lottie-web instead, and a button clogs the main thread for two seconds. The page counts both alike, in
`src/scripts/page.ts`: one of the 37 drawings says which frame it draws, and time that is missing between two of those is a stop.
`src/scripts/placebo.ts` and lottie-web are loaded when somebody asks for them, and never before.

## Inside the drop

`inside.lottie` has the picture, the sounds and the state machine. The page only says `hold`, `leave` and whom somebody pokes.

- `inside-times.ts` has the times that the picture and the sounds share, and `inside-sound.ts` makes the sounds from sines and noise. That needs `ffmpeg` with `libmp3lame`.
- All parts begin with the same pose, and the vessel is a loop of one beat, in which everything moves on to where its neighbour was. So a blend is short, wherever one was.
- Parts that follow each other on the timeline sound without a gap between them. All others end in silence.
- It makes no sound before somebody has clicked, typed or tapped, stops when one leaves, and is not there for who asked for less motion.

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
