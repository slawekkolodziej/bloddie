# The page for Bloddie

This is one page about Bloddie, made with Bloddie. It is static, and built with Astro and [`bloddie/astro`](../astro).

Build the player and the plugins first: `pnpm build && pnpm build:plugins` in the root. Then, in this folder:

```sh
pnpm animations [NAME...]   # draws src/anim/ again
pnpm build                  # into dist
pnpm dev
pnpm test                   # the built page in Chromium, Firefox and WebKit
pnpm lighthouse [RUNS]      # the built page against a budget: 100 four times, and no layout shift. Needs an idle machine
node scripts/bench-lab.ts   # the benchmark from the outside. Linux only, and it needs an idle machine
node scripts/measure.ts     # what the page says about sizes, times and looks. Needs an idle machine
node scripts/relative.ts FOLDER   # builds it for any folder, with relative URLs only
```

## Where things are

- `animations/` has the scripts that draw. `lottie.ts` knows the Lottie format, and `riv.ts` the Rive format. Each other file draws one animation. `look.sh` shows frames as a picture.
- `src/anim/` has the animations that these scripts wrote. The build turns them into CSS or compiled files.
- `src/data/corpus.json` says what a build makes of all files of the corpus. `packages/browser/scripts/count.ts` writes it. After that, run `pnpm animations count count-rive lab`, because the
  two tubes have these shares, too. `animations/count-layers.ts` works out how high their layers are, for the drawings and for the labels next to them. The machine at the top fills its tubes with the shares of both formats together (`animations/lab.ts`).
  A bracket measures each layer, and its label is at the middle of the bracket. Labels must not touch, even at 320 px. A test checks this.
  The shares on the page are rounded. The build stops if they don't add up to 100.
- `src/data/numbers.ts` collects every number that the build doesn't measure itself. The numbers come from the documents in this repository, or from `measured.json`, which
  `scripts/measure.ts` writes. The build stops if a document doesn't have a number any more. A test fails if the size of the players has changed since the measurement. `scripts/weigh.ts`
  adds the numbers that the build knows.
- The name at the top can be selected and copied. The letters for that lie behind the drawing, in the color of the page. If you move letters in `animations/mark.ts`, change `advance` in
  `src/pages/index.astro`. A test compares both.
- `src/data/links.ts` has the addresses that the page links to. `src/data/snippets.ts` has all examples, written for the package `bloddie`.
- `src/data/guides.ts` lists the guides for language models. The build writes `llms.txt`, which links to them, and a copy of each guide into `docs/`.
- `src/pages/try.astro` plays files of visitors, so it is the only page with the full engine. Nothing is uploaded.
  Try gives the compiler two minutes. Choosing another file stops it.
  The sizes compare one animation on an empty page. They include the scripts and wasm the build chooses, compressed with gzip.
  The Rive preview also counts the translator and the modules it used.
  The table "Competitor" below that follows the other player that the visitor has chosen: its `load` in `src/scripts/players.ts`, and the file.
- The cell that sings is compiled as everything else on the front page. Its file has a second state machine for that, `alone`: the cell is there from the start.
  The modules for sound and state machines load when a visitor gets near it.
- `src/data/samples.ts` lists the animations that visitors can try without a file of their own. Try opens them by address: `/try#sea`.
- `src/scripts/carry.ts` takes a file that a visitor drops on the front page to Try. It is in the browser's own database for that moment, and nowhere else.
- `src/pages/inside.astro` is what visitors see if they hold the drop in the name. The page waits until then to load the frame and its animations.

## What the page says

Bloddie is an optimizer for Lottie and Rive animations, as SVGO is for SVG files. How it does that, by compiling them, comes later. A visitor should remember this: designers make animations, developers import them, and Bloddie finds out how to ship them.

- First say what a visitor of the reader's page gets. Then say how. Blood, WebAssembly and workers come last.
- Say what doesn't work or where others are better, at the place where somebody would wonder.
- The three results have names for what happens to the file: *pure css*, *compiled* and *original*. Don't write about a small player and a full engine. There is one player.
  Every page starts with the same minimal base, loads a module only if an animation needs it, and all animations share it.
- Lottie and Rive are not on the same level yet. Never write as if they were.
- The three results have one color each, in all animations and texts: bone for CSS, red for compiled, dark red for original.

The section "a player in parts" takes its sizes from the build, and its shares from `src/data/corpus.json`. The site doesn't build if they don't fit together. Then run
`packages/browser/scripts/count.ts` again.

### Layout

Sections take turns: text on the left, on the right (`turned`), or on top (`lying`). Don't put more than two of the same kind after each other. On a phone, the text always comes first.

## How to write the texts

- Write short sentences that somebody understands who has never heard of Bloddie. Use capitals where they belong.
- Short is not choppy. Join sentences that belong together, and read the text aloud.
- Don't explain what the picture next to it shows, or what every web developer knows.
- Say everything once. If you see it in two places, delete one.
- Labels, tabs, tables and lists are not sentences. They start with a small letter.
- A joke may come after the fact, not instead of it.
- Below a chart, write in this order: what it shows, what that means for a visitor, and how it was measured.
- Don't use words that people have to read twice, such as *geometric mean* or *median of 7*. Those are in `scripts/measure.ts` and the documents.
- Blood here is medicine. Don't write about vampires or anything that belongs to them.

Each picture means one thing everywhere:

- *pulse*: an animation that moves, so frames per second.
- *flow*: the main thread. A heavy script *clogs* it.
- *medicine* and *placebo*: Bloddie and lottie-web in the trial. The drawings in the dish are *germs*.

We measure ourselves when visitors see the first frame (`seen` in `src/data/measured.json`). FCP and LCP would say that there is no difference between the players. FCP depends on the text, and
LCP ignores SVG inside a page, which is what lottie-web draws.

## The benchmark

`src/pages/benchmark.astro` lets Lottie and Rive players take turns on the visitor's device. `scripts/bench-files.ts` copies the players and compiles the files, as a part of `pnpm build`. The browser
downloads them only after a visitor presses "start".

- `src/scripts/players.ts` lists the players. `src/scripts/contestants.ts` starts them, in a frame of their own.
- `benchmark/` has the files. All are examples of LottieFiles and Rive. Don't add our own, and don't choose files because Bloddie is good at them.
- Under "check it yourself", the same files play on [the stage](#the-stage), as many as the visitor chooses. That part measures nothing for the results.
- A page can't see everything: a worker looks free there, although it uses the processor. `scripts/bench-lab.ts` measures the same pages from the outside. It counts all threads, all bytes, and what is
  on the screen.
- The page begins with the results of that script, from `benchmark/lab.json`. The front page shows the same numbers for fewer players. Don't add numbers there that were measured in another way. The build stops if the texts next to them are not true any more. Below them, visitors can check it themselves. To renew them, run `TO=benchmark/lab.json node scripts/bench-lab.ts`. Then check that the text above the tables is still true.
- Each result has the best player first. Another player begins in each round.
- After you update a player, run `node scripts/bench-loads.ts` and write the sizes into `players.ts`.

## The stage

Try and the benchmark show animations on the same stage: `src/components/Stage.astro` with `src/scripts/stage.ts`. It has three tabs. Below them is only what the open tab has to choose.

- *bloddie* plays the file with Bloddie. The switch "optimized" chooses between the original file and what the build makes of it. It turns itself on when the optimized version is ready.
- *competitor* plays the same file with the player from the list, in the frame `/bench/frame`. Nothing of another player loads before a visitor opens this tab or *compare*.
- *compare* plays both at the same place. The other player lies on top, right of the line. Both start at the same frame. Nothing corrects them later.

A page gives the stage a `Show`: how to make Bloddie's sides, the files for the other players, and the players that can open them. A file of a visitor stays in the browser: the
frame gets it as a `blob:` address.

- lottie-web, ThorVG and Skottie can't open `.lottie` archives, so they get the first animation in it, with its images and without its sounds. A `.tgs` file is unpacked for the other players.
- If a file has state machines, Try lists them with their states and inputs. All players that know state machines get the same file and the same inputs. In a `.lottie` file, only dotlottie-web does.
- No player can go to a state by itself. So `src/scripts/machines.ts` makes a copy of the file that begins in the chosen state, with inputs that keep it there. The link still downloads the file as it was.
- When you change the state, only the animation changes. The old one plays until the new one is ready.
  The readers are those of the [corpus browser](../browser).
- Rive has no way to seek, and nobody can seek in a state machine. The slider is disabled then.
- Bloddie's tags don't load what is out of view. So the page scrolls the stage into view when a visitor chooses something on it.

The label below the stage says how many new pictures a second a visitor sees, and how many the display can show: `71 of 120 fps`.

- For a player that draws on the page, it is the frames of each animation, but not more than the times the display called the page.
- For Bloddie and for dotlottie-web in a worker, it is the frames of each animation. Bloddie counts only animations in view, and only frames in which something changed.
- The number of the display comes from the time between two calls of the page. The highest one counts, because a busy page finds too little.
- `node scripts/fps.ts` compares what the players say with what the display got, from a trace of Chromium. Needs an idle machine.

## The trial

The dish can also play its drawings with lottie-web, and a button clogs the main thread for two seconds. `src/scripts/page.ts` counts both players in the same way. One of the 37 drawings reports which
frame it draws. If time is missing between two of these reports, that is a stop. `src/scripts/placebo.ts` and lottie-web are only loaded when a visitor asks for them.

## The sea

The sea at the end of the page is a `.riv` file. `animations/sea.ts` draws it, and the build compiles it. Its tag looks like all the others. The player for it loads when the sea is 300 px below the window. Player
and file are 77 KB together.

The state machine in the file follows the pointer. If a visitor clicks, a shark jumps at the pointer:

- Under water the shark follows the pointer. When it comes up, it stays where it is.
- The file decides shortly before the jaws shut. The shark eats the pointer only if the pointer is between its teeth.
- If the pointer is too high or was faster, the shark misses. It tries once more at the new place, and then gives up.
- A visitor who holds still is always hit. The tests measure that in a picture of the page.

`src/scripts/sea.ts` does what the file can't do:

- On the event `aims` it sends the position of the pointer again. The file doesn't hear the pointer while the shark is up, and a pointer that doesn't move sends no events.
- On `comes` it remembers where the shark comes up. On `caught` it hides the real pointer on the whole page, if the pointer is still there. If not, it sets the input `lost`, and the shark has missed.
- On `spat left` or `spat right` it draws an arrow that flies from the shark's mouth to the real pointer. The real pointer is back when the arrow arrives, after about 2.6 seconds.
- It shows the pointer at once if the visitor presses a key, changes the tab, or scrolls until the sea is out of view. After 5 seconds it shows the pointer in any case.
- It tells the sea what happens on the text over the water, and where a finger is while the page scrolls. Links still work, and visitors can still select the text.

A finger has no pointer to eat. So after a tap the shark bites letters out of the text above the sea or on it. `src/scripts/letters.ts` does that:

- It finds the place to bite: around the finger if there are letters, or else around the nearest letters that the shark can reach. `sea.ts` sends this place to the file, and sets the input `finger`, with which the shark jumps higher. The file knows nothing else about the text.
- On `caught` it wraps up to 14 letters in `<span class="hole">`. They are transparent, but keep their place. So the layout stays the same, and screen readers, the search and a selection still have the whole text. Links still work.
- The shark keeps the letters, and every tap gets it more. It is ready again after about a second. If somebody taps faster, one tap is kept for the next bite.
- `sea.ts` tells the file with the input `belly` how much of the text is gone. The shark gets rounder, and the drop is more afraid.
- If a tap finds no letters any more, the input `full` makes the shark burp.
- 10 seconds after the last bite (`DIGESTS`), the input `sick` makes the shark throw up. Copies with `aria-hidden` fly home, up to 14 one after the other, and more as a fountain. The input `gushes` holds the shark's mouth open until then. After that the HTML is the same as before.
- If the visitor presses a key, scrolls until the sea is out of view, changes the tab or turns the phone, or if the player fails, all letters are back at once. If the shark doesn't throw up, they are back 7 seconds later (`LATEST`).
- A tap on a link follows the link. A finger that scrolls or stays longer than half a second doesn't call the shark.
- With a mouse, the letters around the pointer go along with it. The shark spits out both together, after about 2.6 seconds. If the pointer is back earlier, say because of a key, the letters stay with the shark like the others.

If you change the file, keep this in mind:

- One unit is one CSS pixel in windows from 861 to 3840 px. So the drawn pointer is as large as the real one.
- `sea.ts` has some numbers of the file: how high the shark gets for a pointer (`REACH`) and for letters (`LETTERS`), how wide its mouth is (`WIDE`), where it comes through the water (`SURFACE`) and where the mouth is when it spits (`MOUTH`). It draws the same arrow (`POINTER`). Change both together.
- If one event hits several shapes, the shape that was added last hears it last, in our player and in Rive's. The order of the listeners doesn't matter.
- The upper 200 units are behind the section above, as empty sky. The lower 225 are for the text on the sea. Where the text needs less, they are cut off.
- Visitors who ask for less motion see only the still. Don't load `sea.ts` for them: if a script listens to the events of the sea, its player loads.

## The name

Visitors can push the drop in the name. The key `B` does the same. Everything the drop can do is drawn in one file, `mark.json`, which the build compiles: 4.2 KB. `mark-times.ts` says what is where in this
file. `src/scripts/mark.ts` decides which part plays:

- **Nobody touches it:** it waits, jumps and lands, every nine seconds.
- **Somebody lets go after a push:** it jumps too. The longer the push, the higher the jump.
- **Somebody holds it:** it swells and sweats for 3.6 seconds (`strain.ts`). The inside starts to load after the first 0.3 seconds. If that takes longer, the last 0.6 seconds repeat until it has loaded.
- **After that** it bursts if sound is allowed. Otherwise it jumps away. From here on, `inside.lottie` shows the drop, in the same place and pose, because it is also drawn with `strain.ts`. On the way out, the
  drop falls into the gap in the name, and the name continues with the landing.
- **A finger that scrolls** lets it go without a jump.
- **For visitors who ask for less motion,** none of this exists.

`docs/logo` has the name and the drop as still SVGs with the same outlines, and `logo-moves.svg` for the README. They are drawn by hand. If you change `bloddie.ts`, change them too.

## Inside the drop

Visitors who hold the drop to the end get into six `.lottie` files. These are about 360 KB, and the full player is another 110 KB. This is a page for a Lottie player, so everything that Lottie can do is in
these files: every picture, every sound, the song, and state machines for what happens.

- `inside.lottie` is in front: the drop that bursts, and the way back. `inside-way.ts` has the positions as slots, because only the page knows where its name is. The holding is in this file too, for its sound,
  and for people who open `inside.html` alone.
- `vessel.lottie` is behind it: the vessel, and the song that gives the beat (`vessel-score.ts`). They fall asleep if nobody has tapped for two phrases, 20 to 40 seconds. In this part of the file, picture and sound
  slow down evenly, like a record that somebody stops (`slowed`). The eighth tap wakes them up, on the next beat.
- `red.lottie`, `white.lottie`, `germ.lottie` and `drop.lottie` are the four residents (`residents.ts`). Each has its own canvas, state machine and sound, so visitors can tap all of them at once. A tap plays a note that
  fits the chord of the bar.

Three things are not Lottie:

- `src/scripts/voice.ts` makes the sounds of the drop when somebody pushes it: a squeak, a tone that rises during the hold, and a bounce of three heights. A Lottie file with sound needs the full player, 110 KB. That is too much
  for somebody who may have clicked only once. These sounds are a few oscillators, 1 KB with everything else in that file. When the inside has loaded, its own sound of the filling drop continues from the same tone.
- `src/scripts/inside.ts` starts the files and passes on what one state machine says to the others, because a state machine only knows its own file. It also handles keys and buttons, and describes in words what happens, for screen
  readers.
- `src/scripts/looper.ts` is the memory. It knows which of the four was tapped on which sixteenth of two bars, because a state machine can't keep a list. It plays nothing. A fifth of a second ahead, it fires an event at the
  resident whose turn it is, and says how much of this time is left.

`vessel-sound.ts` and `inside-sound.ts` make all sounds from sines, saws and noise. `ffmpeg` with `libmp3lame` compresses them.

### Things that are easy to break

- **Number of notes:** the player reads 4096 notes of a file and leaves out the rest. The song has nearly as many. `vessel.ts` stops if there are more.
- **Jumps in the song:** the song never jumps on a beat. It jumps a moment before one, where nothing starts (`UPBEAT`). So the next beat is on time. A sound that must continue across the jump starts before it (`BEFORE`).
- **Falling asleep** is drawn. It is not a state with a lower speed, because a state machine can only change the speed in steps. That looks like stutter.
- **Notes of the residents:** in the file of a resident, the notes are 8 seconds apart. The player plans 8 seconds ahead. If the notes were closer, it would plan the next one too.
- **When it is silent:** it makes no sound before somebody has clicked, typed or tapped. It stops when they leave. For visitors who ask for less motion it doesn't exist. `mute` inside also mutes the drop in the name, until the page is
  loaded again.
- **Sound on phones:** a phone only unlocks sound when a finger goes up, never when it comes down, and each audio context separately. So page and frame share one context, in `voice.ts`, and any tap on the drop unlocks it
  permanently. Nobody gets inside before that, because half of it would be missing: if somebody holds the drop on a phone before the first tap, it jumps away in the end (`ready`). With a mouse or a key, holding it is enough.

## Hosting

Every push to `main` publishes the page to Cloudflare Pages: see `.github/workflows/site.yml`. `scripts/headers.ts` writes the headers below for it.

Any other host for static files works, too. `scripts/serve.ts` is an example with all of this:

- Compress HTML, JS, SVG, WebAssembly and `.bin` files, with Brotli if possible. Fonts and `.lottie` files are already compressed.
- `_astro/*` has a hash in every name. Use `cache-control: public, max-age=31536000, immutable`. For all other files, use `public, max-age=300`.
- When you publish a new version, keep the old `_astro/*` files for some days. An open page loads parts of the player only when a file needs them.
- Send `content-type: application/wasm` for `.wasm`. Otherwise browsers compile it later than they could.
- Send the headers below. `'unsafe-inline'` is there for the inline scripts and styles. The page shows no input from anybody.

```
content-security-policy: default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://static.cloudflareinsights.com; worker-src 'self'; connect-src 'self' blob: https://cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
strict-transport-security: max-age=63072000; includeSubDomains
x-content-type-options: nosniff
referrer-policy: strict-origin-when-cross-origin
cross-origin-opener-policy: same-origin
permissions-policy: camera=(), microphone=(), geolocation=()
```

Set `SITE=https://…` for the published page: it adds canonical links and Cloudflare Web Analytics, which counts visits without cookies. Builds without `SITE` count nothing. Set `BASE=/folder` if the page is not in the root.

The typeface is Spline Sans Mono (SIL Open Font License), reduced to the letters that the page uses.
