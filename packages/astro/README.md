# bloddie/astro

Lottie animations in Astro. Those that only move, turn, scale and fade things become a few elements that CSS moves, without
any script. Most others are compiled into small files that a player without an engine draws, and what is left is played by [bloddie](../player). Both have a
picture of their first frame in the page from the start.

```js
// astro.config.mjs
import bloddie from 'bloddie/astro'

export default { integrations: [bloddie()] }
```

```astro
---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import hero from './hero.json?bloddie'
---
<Bloddie src={hero} autoplay loop />
```

It works like `<Image />`: import the file, and give it to the component. All attributes of
[`<bloddie-player>`](../player) go on the component, and `render`, `still` and `priority` of [bloddie/vite](../vite), whose README
explains them. `bloddie()` takes the options of that plugin. For Astro 7. TypeScript needs
`/// <reference types="bloddie/types" />` in `src/env.d.ts`; `astro check` then knows the attributes, but does not run with TypeScript 7 yet, only with 6.

`src` can also be the URL of a file in `public/` or on another host, `"/hero.json"` or `"https://…"`: that is played as it is. A path like
`"./hero.json"` is an error, on the component and on a plain `<bloddie-player>`, as Astro would leave it alone and browsers would find nothing.

## CSS, compiled or the engine

A build decides when all pages are finished, and says what became of each animation. It becomes CSS if

- the file allows it and it is cheap, as with [bloddie/vite](../vite#css-compiled-or-the-engine),
- it has `autoplay`, and
- no script of the page mentions `bloddie-player`, its `id` or one of its classes. `bloddie-player#hero` only means that one. Scripts from other hosts cannot
  be seen: say `render="engine"` there.

All others on the page are compiled, or all get the engine if [one of them or a script needs it](../vite#css-compiled-or-the-engine). `render="raster"` and
`render="canvas"` on the component ask for one way to draw them. Files in `public/` always get the engine. A page loads a player only if something on it needs it.

With `<ClientRouter />` one page can run the scripts of another, so all pages of the site count as one.

Development does not know the finished pages, and plays everything with the engine that is not imported with `render=css`, also in islands. The build has the last word, and its report says what it did.

Whoever knows that no script needs it asks for CSS in the import, and gets it even if it is large or plays only once:

```js
import hero from './hero.json?bloddie&render=css'
```

Without `autoplay` it then is a picture of the first frame.

## Images

PNG and JPEG images in animations get smaller in the build: see [bloddie/vite](../vite#images) for what becomes of them,
and `bloddie({ images: false })` if they should stay. Files in `public/` stay as they are.
Text in a font that is not in the animation needs the option [`fonts`](../vite#fonts) to be compiled.

## Rive files

Some `.riv` files play, too. Import them like a Lottie file. [This page](../rive) says which ones play.

## Islands, and pages on demand

No build can decide there, so the import says what it is to become: `render=raster` or `render=canvas` for a compiled file, `render=css` for CSS, and the engine
without either.

```jsx
// Hero.jsx
import { Bloddie } from 'bloddie/react' // or bloddie/vue, bloddie/svelte
import hero from './hero.json?bloddie&render=raster'

export const Hero = () => <Bloddie src={hero} autoplay loop fit="cover" />
```

```astro
<Hero client:load />
```

[Its README](../player/README.md#react-vue-and-svelte) has the props, events and refs. On pages rendered on demand and in server islands, `<Bloddie src={hero} />`
takes the same import.

Islands and components on a page share one player, the smallest that can play all of them. Where a finished page would need the engine as well, the build stops and says
why. A page rendered on demand is only put together by the server: there the console of the browser has the error, what came second stays its first picture, and
if a script of such a page uses `Player` of `bloddie`, nobody notices that it is a second one.

Sounds that are files next to the JSON take `./hero.json?bloddie&sound` there.

What decides about the first frame belongs into the import there, and to see the picture in development:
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
