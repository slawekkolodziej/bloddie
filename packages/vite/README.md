# @bloddie/vite

A Vite plugin that puts Lottie animations into the page when it is built. Those that only move, turn, scale and fade
things, also in round windows, become a few elements that CSS moves, without any script. The others are played by [bloddie](../player), with a
picture of their first frame in the page from the start. How and why, with numbers:
[docs/decisions/0002-precompile.md](../../docs/decisions/0002-precompile.md).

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
except where you ask for CSS with `render="css"`: that
is shown as it will be built, or the terminal says why it cannot be. A build says what became of each:

```
Lottie animations:
  logo.json: CSS, 1.5 KB -> 1.2 KB in the page, 6 elements, no player
  hero.json: engine, 2.4 KB, picture 1.8 KB; not CSS: it has an effect
```

## CSS or the engine

It is CSS if the file allows it and it is cheap. On the element:

| | |
|---|---|
| `render="css"` | CSS even if it is large or plays only once. If the file does not allow it, the message says why. |
| `render="engine"` | The player. |

`bloddie({ css: false })` never chooses CSS by itself. `bloddie({ css: { most, page, elements, area } })` changes when it is cheap:
bytes of gzip for one animation (10,240) and for a page (30,720), elements (25), and how many times the picture
they may cover together (8).

These need the engine: `play()`, `seek()` and all other scripts, events, themes, slots, `fit="fill"`, a `segment` that is
the name of a marker, `frame-rate`, and an element without `autoplay`. The plugin looks through the scripts of the page for
`bloddie-player` and the element's id and classes; `bloddie-player#hero` only means that one. It cannot see scripts from other hosts, so say `render="engine"` there.

As CSS, an animation pauses out of sight in Chrome and Safari 26. In Firefox and older versions of Safari it is not drawn, but its
time goes on, so an animation that plays only once stays with the engine, unless it has `priority` or `render="css"`. In a
hidden tab the time goes on in all of them.

## The first picture

An SVG in an `<img>`, laid out as the animation will be at any size. The animation takes over on the same frame.

| On the element | |
|---|---|
| `still="42"`, `still="none"` | Which frame it shows, or no picture. |

Who asks for less motion gets the picture alone, and no engine until a script uses the player.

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
`still=42`. An import only becomes CSS if it asks for it, and `logo` does not need `bloddie/element`. Add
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

`pnpm build && pnpm build:vite`, then in this folder `pnpm test` and `pnpm example`. `example/safari.html` is one file to
open in a real Safari; `node example/safari.mjs` writes it. `node test/page-cost.ts FILE.json` measures what an
animation costs a page.
