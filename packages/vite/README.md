# bloddie/vite

`npm install bloddie`: a Vite plugin that puts Lottie animations into the page when it is built. Those that only move, turn, scale and fade
things, also in round windows, become a few elements that CSS moves, without any script. Most others are compiled into small
files that a player without an engine draws. What is left is played by [bloddie](../player) as it is. Both have a
picture of their first frame in the page from the start. How and why, with numbers:
[0002-precompile.md](../../docs/decisions/0002-precompile.md) about CSS and
[0003-flat-files.md](../../docs/decisions/0003-flat-files.md) about compiled files.

```js
// vite.config.js
import bloddie from 'bloddie/vite'

export default { plugins: [bloddie()] }
```

```html
<bloddie-player src="./hero.json" autoplay loop fit="cover"></bloddie-player>
```

That is all: the page needs no script. For Vite 6 and later, with Node 20.19 or 22.12 and later; there is the same for [Rspack, webpack and Rsbuild](../rspack) and for
[Astro](../astro). Development shows what a build will, also after an edit, and both say what became of each:

```
Animations:
  logo.json: CSS, 1.5 KB -> 1.2 KB in the page, 6 elements, no player
  hero.json: compiled for raster, 2.4 KB -> 2.7 KB, picture 1.8 KB; not CSS: it has an effect
  team.json: engine, 9.1 KB, no picture; not compiled: it has a layer style; not CSS: it has an effect
```

The first build with a file takes half a second for most and up to 20 for the largest, because it compares what it has compiled with
what the engine draws. Later ones take it from Vite's `cacheDir`, which is worth keeping between builds on a server.

## CSS, compiled or the engine

The first that works, in this order. `render` on the element asks for one:

| | |
|---|---|
| `render="css"` | CSS even if it is large or plays only once. |
| `render="raster"` | Compiled, drawn by Bloddie's rasterizer: the same pixels as with the engine. |
| `render="canvas"` | Compiled, drawn by the browser's 2D canvas. See [below](#raster-or-canvas). |
| `render="engine"` | The player as it is. |

Where that is not possible, a message says why, and the next one gets it.

**CSS** is for files that allow it and are cheap. `bloddie({ css: false })` never chooses it by itself, and
`bloddie({ css: { most, page, elements, area } })` changes what is cheap: bytes of gzip for one animation (10,240) and for a page
(30,720), elements (25), and how many times the picture they may cover together (8). It cannot do `play()`, `seek()` and all
that scripts want, events, `fit="fill"`, a `segment` that is the name of a marker, `frame-rate`, state machines, and elements without `autoplay`.

**Slots and themes** change colors in compiled files, too: fills and strokes of a single color that does not move. A `theme` that no script changes is part of the file and costs nothing.
Where a script uses `setSlot()` or themes, the page gets a player that is 0.5 KB larger and the file about 0.1 KB. Slots for anything else keep the values that they have in the file, and
the report says so; where a script changes one of them, or puts on a theme that does, the engine plays it.

**Compiled** animations do all of that like the engine, because everything but the drawing is the same code: `play()`, `pause()`,
`seek()`, `speed`, `loop`, segments, markers, events, `priority`, less motion. A page needs the engine if

- a file does not fit: it has rare layer styles, text in a font [that the build does not have](#fonts), or looks different when compiled;
- a [state machine](../player#state-machines) plays a file: an element has `state-machine`, a script starts one, or the file says that it starts with one and the element does not say `state-machine="false"`;
- a script changes more than colors with `setSlot()` or a theme, reads `info.warnings`, or gives an element another `src`;
- an animation with sound [is to be heard](../player#sound): it has the attribute `sound`, or a script that is about it says so;
- a script brings the engine or makes players of its own: it imports `bloddie`, or an animation with `?bloddie` alone, or creates a `<bloddie-player>`;
- an element has a `src` that is not a file of the project.

Then all animations of the page that are not CSS go to the engine, because two players cost more than one. The report says which line it was:
`line.json: engine, ...; not compiled: main.js needs it for another src (swap.js:12)`.

The plugin finds this in the scripts of the page. A module may be about an animation if it says `bloddie-player` or the element's id or one of its classes
(`bloddie-player#hero` only means that one), and so may the modules of your project that it imports or that import it, however far away. Packages only count if they look for it
themselves, as with `'.hero'` or `getElementById('hero')`, and a `src` only where it is not evidently that of something else, such as `new Image()` or `document.querySelector('.photo img')`. What the plugin gets wrong there is
an error in the console once a compiled animation gets a new `src`. It cannot see scripts from other hosts. Say `render="engine"` in both cases.

### `raster` or `canvas`

`bloddie({ render })` says what is used where an element does not: `'raster'` unless you change it, `'canvas'`, or `'engine'`.

`canvas` is for pages with a small animation or two where every kilobyte counts. Compared with `raster`:

| | |
|---|---|
| Download | 19 KB of gzip and the file, instead of 34 to 65: 16 to 47 KB less |
| Until it plays, on a slow connection and device | 0.08 to 0.1 s sooner |
| GPU, per frame | twice the time: 1.7 instead of 0.8 ms at 400 px, 2.9 instead of 1.4 ms at 1000 px |
| Looks | small differences between browsers, at the edges of shapes |
| Large canvases | at most 2 megapixels, instead of 8.3 for devices that can; [`max-pixels`](../player#from-javascript) changes that |

Files that browsers draw wrong or too slowly that way get the rasterizer and a message, and so do all others on their page: those with blurs, shadows or
blend modes, with very many shapes, clips or layers, and those that paint large areas several times.

## Images

Most animations with images have large PNGs in them. Builds make PNG and JPEG images smaller, for CSS, compiled files and the engine alike. There is
nothing to install, and browsers get none of what does it:

```
  phone.json: compiled for raster, 167.9 KB -> 36.7 KB, images 166.8 KB -> 37.0 KB, ...
```

Those of 87 websites went from 39.9 to 12.6 MB, and an animation with 480 KB of them plays after 1.8 instead of 3 s on a slow connection. Images with flat colors and text
mostly become WebP without any loss, photos AVIF of quality 80, which one can tell from the original only when enlarged. Their size in pixels stays.

A compiled animation begins as soon as the images of its first frame are there and the others will be in time, which can be a fraction of the wait: 2.1 instead of 16.3 s for one with 2.5 MB of them.
Where one is late, it stands still until it is there. This does not help where all images are in the first frame, nor in Safari before version 27: [0006-images-while-playing.md](../../docs/decisions/0006-images-while-playing.md).

| | |
|---|---|
| `bloddie({ images: 90 })` | Another quality for AVIF, up to 100. |
| `bloddie({ images: 'lossless' })` | Only WebP without loss: about a third smaller instead of two thirds. |
| `bloddie({ images: false })` | Images stay as they are. |

It does not help where images are WebP, AVIF, GIF or SVG already; these are never touched, nor are PNGs that move, and images with special colors or over 24
million pixels. The first build with 50 large animations takes
25 to 40 s longer and up to 1 GB more memory; later builds have the images in the `cacheDir`. How it was chosen, with numbers: [0004-images.md](../../docs/decisions/0004-images.md).

Images and fonts can also be files next to the JSON, and so can [sounds](../player#sound). For the engine the build puts them into it, and says how much that is: `files next to it 34.1 KB`. If one is missing,
or is something else than an image, a font or a sound, a message says so.

## Fonts

Text whose letters are not in the animation needs its font. A font in the file or next to it is found. For others there is an option:

```js
bloddie({ fonts: { allowSystemFonts: true } })             // those that this system has
bloddie({ fonts: { path: 'src/fonts', allowSystemFonts: true } }) // first those of the project
bloddie({ fonts: 'src/fonts' })                            // only those
```

The build turns the text into shapes, so nobody downloads the font. `path` is a file, a folder, or several of them. A font has to have the name that the animation says, or its
family, weight and style: another one never takes its place. Without it the engine plays the animation, with the fonts of whoever looks at it.

A system font is only there on some machines, and without it, on CI for example, the page gets the engine. So a build in a terminal offers to save the letters that an animation
uses in the animation itself, as After Effects can do, too:

```
  "Inter SemiBold": Copyright 2020 The Inter Project Authors
  License: This Font Software is licensed under the SIL Open Font License, Version 1.1. (https://openfontlicense.org)
  Embedding in documents: installable
Save the letters of "Inter SemiBold" in src/hero.json? The build won't need the font any more. [y/N]
```

- It asks once for each file, at the end of the build. No answer within 30 seconds is a no. In development, Vite has the key `g` for it.
- Only the letters go into the file, and everything else in it stays as it is. The build looks the same afterwards, or it does not ask. Other players find the letters, too, but do
  not know which of them are closer together (kerning), as with files from After Effects.
- What it shows is what the font says about itself, and no advice. If you change the text later, the build needs the font for letters that are new.
- `fonts: { allowSystemFonts: true, ask: false }` never asks, and neither do builds with `CI` set. Files in `node_modules`, outside of the project or ignored by Git are not offered.

The other way is to put the font into the project and name it in `path`, if its license allows that. Microsoft says that [fonts of Windows](https://learn.microsoft.com/en-us/typography/fonts/font-faq)
may not go to other computers or servers. Apple's San Francisco is only for designs of apps on its own systems. Fonts under the [SIL Open Font License](https://openfontlicense.org), like
most of Google Fonts, can be copied along with their license.

TrueType, OpenType, WOFF, WOFF2 and collections (`.ttc`) work. A variable font has only the weight that it starts with. Arabic, Hebrew, Hindi and other scripts whose letters join or go
to the left, and emoji, need the engine. Builds download nothing: save a font that an animation has at a URL next to it.

## CSS in the background

As CSS, an animation pauses out of sight in Chrome and Safari 26. In Firefox and older versions of Safari it is not drawn, but its
time goes on, so an animation that plays only once has a player, unless it has `priority` or `render="css"`. In a
hidden tab the time goes on in all of them.

## The first picture

An SVG in an `<img>`, laid out as the animation will be at any size. The animation takes over on the same frame.

| On the element | |
|---|---|
| `still="42"`, `still="none"` | Which frame it shows, or no picture. |

Who asks for less motion gets the picture alone, and no player until a script uses the player.

`bloddie({ still: false })` leaves out all pictures. `bloddie({ still: { inline, most } })` sets up to how many bytes
of gzip a picture goes into the page itself (4,096), and up to how many there is one at all (40,000).

Where the images in that frame are more than 30 KB, the picture has small ones, a few KB in all, and the report says `picture 6.8 KB, small`. Photos are
a little soft until the animation runs; shapes and text are sharp. With `images: false` or `'lossless'` such an animation has no picture, nor
where an image is a GIF, an AVIF, has special colors, or is over 24 million pixels, and does not fit as it is.
How small, and why: [0005-small-pictures.md](../../docs/decisions/0005-small-pictures.md).

## `priority`

For one animation that is visible at once and matters as much as the photos: as in
[the player](../player/README.md#an-animation-that-is-the-first-thing-to-see), and the plugin also writes the script into the
head that starts all downloads. With hosts that send what is urgent first (HTTP/2 or HTTP/3 done well), it moves about 350 ms
sooner on a slow connection, and a photo on the page can come up to 700 ms later. On hosts that share the line evenly both get
worse. Where a Content-Security-Policy forbids inline scripts, everything loads as usual.

## React, Vue, Svelte and other scripts

```jsx
import { Bloddie } from 'bloddie/react' // or bloddie/vue, bloddie/svelte
import hero from './hero.json?bloddie&render=raster'

<Bloddie src={hero} autoplay loop fit="cover" onComplete={() => next()} />
```

That is all: the import brings the player, and the component does not. [Its README](../player/README.md#react-vue-and-svelte) has the same for Vue and Svelte, and refs. On a server it
writes the picture into the page, too. A URL as `src` needs `import 'bloddie/element'` once.

In **server components** of React, `&render=css` takes no JavaScript at all. A file for a player has to be imported in a module with `'use client'`, as what a server component imports
never reaches the browser.

Without a framework, or in another one, `markup()` writes the same as text:

```js
import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie&render=raster'

element.innerHTML = markup(hero, { autoplay: true, loop: true, fit: 'cover' })
```

What an import becomes is up to its query, as nobody can know what scripts do with it:

| | |
|---|---|
| `?bloddie&render=raster` | Compiled. `render=canvas` is the same for the [2D canvas](#raster-or-canvas). |
| `?bloddie&render=css` | CSS, without any player. Without `autoplay` it shows the first frame and never moves. It cannot do [what scripts want](#css-compiled-or-the-engine). |
| `?bloddie` | For the engine, with themes, slots and `new Player(canvas, { src: hero.src })`. |
| `?bloddie&sound` | The same, with the [sounds](../player#sound) that are files next to it. Those in the file itself are always there. |

Compiled imports of an app share one player with each other and with the tags on their pages, whichever chunk comes first. The build takes the smallest that can play all of
them; development takes the one with everything. **A page can only have one player**, so these stop the build and it says why:

- a compiled import in an app that also imports `bloddie`, `bloddie/element` or a file with `?bloddie` alone, in whatever chunk,
- a compiled import on a page with a tag that needs the engine,
- a compiled import of a file that cannot be compiled, or whose slot a script sets that is not only for colors.

`setSlot()`, `markup(hero, { theme: 'dark' })` and themes that change work by themselves: if the code of the app mentions any of them, the player can change colors. If only code does
that the build never sees, such as that of a server that is built apart, insist with `&slots`. A theme that always stays can go into the query, `&theme=dark`, and costs nothing.

Another `src`, and what a compiled import has no slot for, does nothing, and no build notices that. It fires `error`, or the console has it if nobody listens: once for
each, with what to write instead.

What decides about the first frame goes into the query, too: `loop`, `segment=10,60`, `direction=-1`, or a frame itself, `still=42`. The import has `src`, `width`,
`height`, `still` (a URL), `stillFrame`, and `sound` if there is something to hear. For TypeScript, add `/// <reference types="bloddie/types" />`, and put `render` last.

## Rive files

The plugin also takes some `.riv` files. Use them like a Lottie file. [This page](../rive) says which ones play.

## The server

The names of all files have a hash in them, so let browsers keep them. Hosts compress JavaScript by themselves but
not always `.wasm`, where brotli saves an eighth over gzip and more than half over nothing. For nginx with its brotli
module:

```nginx
types { application/wasm wasm; }
brotli on;
brotli_types application/wasm application/json text/javascript text/css image/svg+xml;
location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```

A Content-Security-Policy needs `img-src data:` for pictures, or `still: { inline: 0 }` for files, and `style-src
'unsafe-inline'` for CSS animations and pictures.

## Working on it

`pnpm build && pnpm build:plugins`, which includes the players in [packages/tiny](../tiny), then in this folder `pnpm test` and `pnpm example`. `example/safari.html` is one file to
open in a real Safari; `node example/safari.mjs` writes it. `node test/page-cost.ts FILE.json` measures what an
animation costs a page.
