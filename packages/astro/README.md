# The Astro integration

This integration makes your Lottie animations lighter when you build your site. It works like the [Vite plugin](../vite) and has the same options. It needs Astro 7.

## Set it up

```sh
npm install bloddie
```

```js
// astro.config.mjs
import bloddie from 'bloddie/astro'

export default { integrations: [bloddie()] }
```

Import the file and give it to the component, as with `<Image />`:

```astro
---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import hero from './hero.json?bloddie'
---
<Bloddie src={hero} autoplay loop />
```

The component takes [the options of the player](../player#options) as attributes, and also `render`, `still` and `priority`.

[The build chooses the lightest version](../vite#what-the-build-does) of each animation that looks the same: CSS, a compiled file, or the full engine. It tells you what it chose. Most people don't need any option.

The development server uses the full engine for everything. Look at the report of the build to see what your visitors get.

## Force a version

Add `render="raster"`, `render="canvas"` or `render="engine"` to the component. [The Vite plugin](../vite#force-a-version) explains them.

To force CSS, write it into the import:

```js
import hero from './hero.json?bloddie&render=css'
```

You then get CSS even if the file is large or plays only once. Without `autoplay` you get a picture of the first frame. If CSS can't play the file, the build warns you and chooses another version.

## Animations in public/ or on another server

Give the component the URL. The full engine plays the file as it is.

```astro
<Bloddie src="/hero.json" autoplay loop width={400} height={300} />
```

A path such as `"./hero.json"` is an error. Import the file instead.

## Islands and pages on demand

Do you use React, Vue or Svelte in your islands? Use their component as well. The integration makes the file small, and the component shows it:

```jsx
// Hero.jsx
import { Bloddie } from 'bloddie/react' // or bloddie/vue, bloddie/svelte
import hero from './hero.json?bloddie'

export const Hero = () => <Bloddie src={hero} autoplay loop />
```

```astro
<Hero client:load />
```

The build chooses what plays your islands: CSS with a small script that controls it, compiled files, or the full engine. It decides for each page. If something on a page needs the full engine, all islands of that page use the engine, and the report tells you why.

If your site has an adapter, the build doesn't know all pages, so islands and pages on demand use the full engine. Add `&render=raster` there to get compiled files.

To force what plays an animation, add `render` to the import:

| Import | What you get |
|---|---|
| `./hero.json?bloddie` | What the build chooses. Start with this one. |
| `./hero.json?bloddie&render=css` | CSS without any script. `play()`, events and refs don't work. |
| `./hero.json?bloddie&render=raster` | Always a compiled file. |
| `./hero.json?bloddie&render=engine` | The full engine. |

- If you force CSS or a compiled file and that is not possible, the build stops and tells you why.
- A page can only have one player. If an import forces a compiled file and another animation on the page needs the full engine, the build stops.
- On pages rendered on demand, the build can't check this. Look for errors in the browser console.
- If you use `segment`, `direction` or `still`, also write them into the import: `./hero.json?bloddie&segment=10,60`.
- If the sounds of an animation are files next to it, add `&sound` to the import.

The [Vite plugin](../vite#react-vue-and-svelte) has more about imports. The [player's README](../player#react-vue-and-svelte) explains props, events and refs.

## Rive files

The integration also plays some Rive files (`.riv`). Import them like a Lottie file. [Rive files](../rive) says which ones play.

## TypeScript

Add this line to `src/env.d.ts`:

```ts
/// <reference types="bloddie/types" />
```

`astro check` then knows the attributes. It needs TypeScript 6. It doesn't run with TypeScript 7 yet.

## Options

`bloddie()` takes [the options of the Vite plugin](../vite#options-of-the-plugin). For example, set [`fonts`](../vite#use-your-own-fonts) if an animation has text in a font that is not in the file. Files in `public/` always stay as they are.

## Details

- **Scripts:** a script controls an animation if it mentions `bloddie-player`, or the `id` or a class of the component. `bloddie-player#hero` only means that one. The page then gets a small script for CSS, or a player. The build can't see scripts from other servers. Add `render="engine"` for them.
- **`<ClientRouter />`** works. All pages of the site share one player, so one page can decide which player the others get. `transition:persist` keeps an animation running. A CSS animation starts again when the browser moves it.
- **Content-Security-Policy:** with `security.csp`, animations only become CSS if you force it. `priority` doesn't start downloads early. Stills need `img-src data:`, or set `bloddie({ still: { inline: 0 } })`.

## Working on the integration

Run `pnpm build && pnpm build:plugins` in the root. Then run `pnpm test` or `pnpm example` in this folder. Tests for all plugins are in [packages/core](../core).
