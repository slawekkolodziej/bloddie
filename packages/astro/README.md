# @bloddie/astro

Lottie animations in Astro. Those that only move, turn, scale and fade things become a few elements that CSS moves, without
any script. Most others are compiled into small files that a player without an engine draws, and what is left is played by [bloddie](../player). Both have a
picture of their first frame in the page from the start.

```js
// astro.config.mjs
import bloddie from '@bloddie/astro'

export default { integrations: [bloddie()] }
```

```astro
---
import Bloddie from '@bloddie/astro/Bloddie.astro'
import hero from './hero.json?bloddie'
---
<Bloddie src={hero} autoplay loop />
```

It works like `<Image />`: import the file, and give it to the component. All attributes of
[`<bloddie-player>`](../player) go on the component, and `render`, `still` and `priority` of [@bloddie/vite](../vite), whose README
explains them. `bloddie()` takes the options of that plugin. For Astro 7. TypeScript needs
`/// <reference types="@bloddie/astro/types" />` in `src/env.d.ts`.

`src` can also be the URL of a file in `public/` or on another host, `"/hero.json"` or `"https://…"`: that is played as it is. A path like
`"./hero.json"` is an error, on the component and on a plain `<bloddie-player>`, as Astro would leave it alone and browsers would find nothing.

## CSS, compiled or the engine

A build decides when all pages are finished, and says what became of each animation. It becomes CSS if

- the file allows it and it is cheap, as with [@bloddie/vite](../vite#css-compiled-or-the-engine),
- it has `autoplay`, and
- no script of the page mentions `bloddie-player`, its `id` or one of its classes. `bloddie-player#hero` only means that one. Scripts from other hosts cannot
  be seen: say `render="engine"` there.

All others on the page are compiled, or all get the engine if [one of them or a script needs it](../vite#css-compiled-or-the-engine). `render="raster"` and
`render="canvas"` on the component ask for one way to draw them. Files in `public/` always get the engine. A page loads a player only if something on it needs it.

With `<ClientRouter />` one page can run the scripts of another, so all pages of the site count as one.

Development does not know the finished pages, and plays everything with the engine. The build has the last word, and its report says what it did.

Whoever knows that no script needs it asks for CSS in the import, and gets it even if it is large or plays only once:

```js
import hero from './hero.json?bloddie&render=css'
```

That is the only way to CSS where no build can decide: on pages rendered on demand, in server islands, in development, and in components of
React, Vue and others, which write it with `markup()` from `@bloddie/astro/markup`. Without it, these have the player.

What decides about the first frame belongs into the import for pages on demand, and to see the picture in development:
`'./hero.json?bloddie&segment=10,60'`, `&direction=-1` or `&still=42`. If the component says something else, there is no picture.

## `<ClientRouter />`

Works. There is one player for the whole site, and it stays loaded from page to page. `transition:persist` keeps an animation of the player running; one of CSS starts again
if it is moved, as browsers do that.

## Content-Security-Policy

With `security.csp`, nothing becomes CSS by itself: that takes styles which Astro's policy forbids. `priority` then starts no downloads
early, and pictures in the page need `img-src data:`, or `bloddie({ still: { inline: 0 } })`.

## Working on it

`pnpm build && pnpm build:plugins`, then in this folder `pnpm test` for what only Astro has, and `pnpm example`. What it has in common with the other adapters is
tested in [packages/core](../core).
