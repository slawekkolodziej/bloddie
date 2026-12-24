# @bloddie/vite

Compiles Lottie animations when Vite builds, and puts their first frame into the page. An experiment; see
[docs/decisions/0002-precompile.md](../../docs/decisions/0002-precompile.md) for how and why.

```js
// vite.config.js
import bloddie from '@bloddie/vite'

export default { plugins: [bloddie()] }
```

```html
<bloddie-player src="./hero.json" autoplay loop fit="cover"></bloddie-player>
```

That is all: the page needs no script. In a build, the plugin

- replaces `hero.json` by a compiled file, which is smaller and takes no parser;
- puts the first frame into the element as an SVG `<img>`, laid out as the animation will be, whatever the size of
  the element or the screen. It is there without JavaScript, and it is all that somebody who asked for less motion
  downloads until `play()`;
- adds a loader of 0.3 KB. It gets the player once an animation is near the viewport and the page is idle. The
  animation takes over from the picture on the same frame.

In development the player plays the source, so there is nothing to wait for.

From JavaScript, for frameworks and for servers that render HTML:

```js
import 'bloddie/element'
import { markup } from '@bloddie/vite/markup'
import hero from './hero.json?bloddie&loop'

element.innerHTML = markup(hero, { autoplay: true, loop: true })
```

`hero` has `src`, `width`, `height`, `still` (a URL) and `stillFrame`. `new Player(canvas, { src: hero.src })` works,
too. Add `/// <reference types="@bloddie/vite/types" />` for TypeScript. What decides about the first frame goes into
the query: `loop`, `segment=10,60`, `direction=-1`, or a frame itself, `still=42`.

## Options

| On the element | |
|---|---|
| `priority` | For an animation that is visible at once and should move at once: its downloads start in the head of the page. See below. |
| `still="42"`, `still="none"` | Which frame the picture shows, or no picture. |

`bloddie({ still: false })` leaves out all pictures. `bloddie({ still: { inline, most } })` sets up to how many bytes
of gzip a picture goes into the page itself (4,096), and up to how many there is one at all (40,000).

### When to use `priority`

It is a trade, so it is never on by itself. On a page with little else, or a host that sends what is urgent first
(HTTP/2 or HTTP/3 done well), the animation moves 140 to 500 ms sooner. On a host that shares the line evenly, a page
with a stylesheet, scripts and photos of its own shows its first content 180 to 320 ms later, and the animation hardly
starts sooner: at best 240 ms, and without a picture not at all. With a picture the downloads ask to come last, and most animations need no more than the
picture. It takes a small inline script; where a Content-Security-Policy forbids that, everything loads as usual.

Not `<link rel="preload" as="fetch">`: Safari does not use those for `fetch()` and downloads the file again.

## The server

The names of all files have a hash in them, so let browsers keep them. Hosts compress JavaScript by themselves but
not always `.wasm`, where brotli saves an eighth over gzip and more than half over nothing. `.blo` files are
compressed already. For nginx with its brotli module:

```nginx
types { application/wasm wasm; }
brotli on;
brotli_types application/wasm text/javascript text/css image/svg+xml;
location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```

Pictures are `data:` URLs, so a Content-Security-Policy needs `img-src data:`, or `still: { inline: 0 }` for files.
