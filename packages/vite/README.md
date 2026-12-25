# @bloddie/vite

A Vite plugin that puts Lottie animations into the page when it is built. Those that only move, turn, scale and fade
things, also in round windows, become a few elements that CSS moves, without any script. Most others are compiled into small
files that a player without an engine draws. What is left is played by [bloddie](../player) as it is. Both have a
picture of their first frame in the page from the start. How and why, with numbers:
[0002-precompile.md](../../docs/decisions/0002-precompile.md) about CSS and
[0003-flat-files.md](../../docs/decisions/0003-flat-files.md) about compiled files.

```js
// vite.config.js
import bloddie from '@bloddie/vite'

export default { plugins: [bloddie()] }
```

```html
<bloddie-player src="./hero.json" autoplay loop fit="cover"></bloddie-player>
```

That is all: the page needs no script. For Vite 6 and later; there is the same for [Rspack, webpack and Rsbuild](../rspack) and for
[Astro](../astro). In development the player plays all of them,
except where you ask for something else with `render`: that
is shown as it will be built, or the terminal says why it cannot be. A build says what became of each:

```
Lottie animations:
  logo.json: CSS, 1.5 KB -> 1.2 KB in the page, 6 elements, no player
  hero.json: compiled for raster, 2.4 KB -> 2.7 KB, picture 1.8 KB; not CSS: it has an effect
  team.json: engine, 9.1 KB, no picture; not compiled: it has an effect on colors; not CSS: it has an effect
```

The first build with a file takes half a second for most and up to 16 for the largest, because it compares what it has compiled with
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
that scripts want, events, `fit="fill"`, a `segment` that is the name of a marker, `frame-rate`, and elements without `autoplay`.

**Compiled** animations do all of that like the engine, because everything but the drawing is the same code: `play()`, `pause()`,
`seek()`, `speed`, `loop`, segments, markers, events, `priority`, less motion. A page needs the engine if

- a file does not fit: it has effects on colors, layer styles, text in a font, slots, mattes by brightness, or looks different when compiled;
- a script uses themes, `setSlot()`, `info.warnings`, or gives an element another `src`;
- a script makes players of its own: it imports `bloddie`, or an animation with `?bloddie`, or creates a `<bloddie-player>`;
- an element has a `theme`, or a `src` that is not a file of the project.

Then all animations of the page that are not CSS go to the engine, because two players cost more than one. The plugin looks through
the scripts of the page for all of this, by `bloddie-player` and the element's id and classes; `bloddie-player#hero` only means
that one. It cannot see scripts from other hosts, so say `render="engine"` there.

### `raster` or `canvas`

`bloddie({ render })` says what is used where an element does not: `'raster'` unless you change it, `'canvas'`, or `'engine'`.

`canvas` is for pages with a small animation or two where every kilobyte counts. Compared with `raster`:

| | |
|---|---|
| Download | 19 KB of gzip and the file, instead of 34 to 65: 16 to 47 KB less |
| Until it plays, on a slow connection and device | 0.08 to 0.1 s sooner |
| GPU, per frame | twice the time: 1.7 instead of 0.8 ms at 400 px, 2.9 instead of 1.4 ms at 1000 px |
| Looks | small differences between browsers, at the edges of shapes |

Files that browsers draw wrong or too slowly that way get the rasterizer and a message, and so do all others on their page: those with blurs, shadows or
blend modes, with very many shapes, clips or layers, and those that paint large areas several times.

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

## `priority`

For one animation that is visible at once and matters as much as the photos: as in
[the player](../player/README.md#an-animation-that-is-the-first-thing-to-see), and the plugin also writes the script into the
head that starts all downloads. With hosts that send what is urgent first (HTTP/2 or HTTP/3 done well), it moves about 350 ms
sooner on a slow connection, and a photo on the page can come up to 700 ms later. On hosts that share the line evenly both get
worse. Where a Content-Security-Policy forbids inline scripts, everything loads as usual.

## From JavaScript

For frameworks, and for servers that render HTML:

```js
import 'bloddie/element'
import { markup } from '@bloddie/vite/markup'
import hero from './hero.json?bloddie&loop'
import logo from './logo.json?bloddie&render=css'

element.innerHTML = markup(hero, { autoplay: true, loop: true }) + markup(logo, { autoplay: true, loop: true })
```

`hero` has `src`, `width`, `height`, `still` (a URL) and `stillFrame`. `new Player(canvas, { src: hero.src })` works,
too. What decides about the first frame goes into the query: `loop`, `segment=10,60`, `direction=-1`, or a frame itself,
`still=42`. An import gets the engine, or CSS if it asks for it; it cannot be compiled. `logo` does not need `bloddie/element`. Add
`/// <reference types="@bloddie/vite/types" />` for TypeScript.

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

`pnpm build && pnpm build:vite`, which includes the players in [packages/tiny](../tiny), then in this folder `pnpm test` and `pnpm example`. `example/safari.html` is one file to
open in a real Safari; `node example/safari.mjs` writes it. `node test/page-cost.ts FILE.json` measures what an
animation costs a page.
