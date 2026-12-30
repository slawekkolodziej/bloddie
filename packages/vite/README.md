# The Vite plugin

This plugin makes your Lottie animations lighter when you build your page. It needs Vite 6 or later, and Node 20.19 or 22.12 or later.

There is the same plugin for [Rspack, Rsbuild and webpack](../rspack), [esbuild](../esbuild), [Bun](../esbuild/bun) and [Astro](../astro).

## Set it up

```sh
npm install bloddie
```

```js
// vite.config.js
import bloddie from 'bloddie/vite'

export default { plugins: [bloddie()] }
```

```html
<!-- index.html -->
<bloddie-player src="./hero.json" autoplay loop></bloddie-player>
```

You don't need a script. The tag takes [the options of the player](../player#options) as attributes.

Do you use React, Vue or Svelte? Add [the component](#react-vue-and-svelte) as well.

## What the build does

The build chooses the lightest version of each animation that looks the same. Most people don't need any option.

After ten seconds, the build prints a line such as `Still compiling vessel.lottie, 45%`.
The percentage is an estimate. For CSS checks and extra passes, the build shows the current step.
You get updates about every ten seconds while progress changes, less often while it stays the same.

| Version | What it is |
|---|---|
| CSS | The animation becomes HTML and CSS. The page loads no player for it. If a script controls it, the page loads a script of about 4 KB. |
| compiled | The animation becomes a small file. A small player draws it. |
| engine | The full engine of Bloddie plays the original file. |

It also adds a **still**: a picture of the first frame. Visitors see it until the animation starts.

The build and the development server tell you what they chose, and why:

```
Animations:
  logo.json: CSS, 1.5 KB -> 1.2 KB in the page, 6 elements, no player
  hero.json: compiled for raster, 2.4 KB -> 2.7 KB, still 1.8 KB; not CSS: it has an effect
  team.json: engine, 9.1 KB, no still: the first frame is empty; not compiled: it has a layer style; not CSS: it has an effect
```

The first build can take a while: half a second for most files, up to 20 seconds for very large ones. Later builds use Vite's `cacheDir`. Keep that folder between builds on your CI server.

## Force a version

Add `render` to the tag:

| Attribute | What you get |
|---|---|
| `render="css"` | CSS, even if the file is large or plays only once. |
| `render="raster"` | A compiled file. This is the normal compiled version. |
| `render="canvas"` | A compiled file for [a smaller player](#save-more-kilobytes-with-canvas). |
| `render="engine"` | The full engine. |

If the version you ask for can't play the file, the build warns you and chooses another one.

To change the default for all tags, use the plugin's [options](#options-of-the-plugin).

## React, Vue and Svelte

Use the plugin and the component together. The plugin makes the file small. The component shows it. With React:

```js
// vite.config.js
import react from '@vitejs/plugin-react'
import bloddie from 'bloddie/vite'

export default { plugins: [react(), bloddie()] }
```

```jsx
// Hero.jsx
import { Bloddie } from 'bloddie/react'
import hero from './hero.json?bloddie'

export const Hero = () => <Bloddie src={hero} autoplay loop />
```

For Vue and Svelte, import `Bloddie` from `bloddie/vue` or `bloddie/svelte`. The import of the animation is the same. The [player's README](../player#react-vue-and-svelte) explains props, events and refs.

The build chooses what plays your imports, and the report tells you why:

- **CSS** and a script that controls it, if CSS can show all imports of your app. This is about 8 KB for a small animation. Props, events, refs and `play()` work as usual.
- **Compiled files** if CSS can't show one of them, or if your app has another player anyway.
- **The full engine** if your app needs it.

In development, imports always use the engine.

To force what plays an animation, add `render` to the import:

| Import | What you get |
|---|---|
| `./hero.json?bloddie` | What the build chooses. Start with this one. |
| `./hero.json?bloddie&render=css` | CSS without any script. `play()`, events and refs don't work. |
| `./hero.json?bloddie&render=raster` | Always a compiled file. |
| `./hero.json?bloddie&render=canvas` | Always a compiled file, for [a smaller player](#save-more-kilobytes-with-canvas). |
| `./hero.json?bloddie&render=engine` | The full engine. Also for your own canvas: `new Player(canvas, { src: hero.src })`. |

- If you force CSS or a compiled file and that is not possible, the build stops and tells you why.
- **All imports of an app share one player.** One import with `render=engine`, `import 'bloddie'` or `import 'bloddie/element'` is enough, and all imports use the engine. If another import forces a compiled file, the build stops. CSS works with both.
- The engine handles a script that sets a new `src` and the URL of a `.json` or `.lottie` file in your code.
- To select a [state machine](../player#use-a-state-machine), import `./cell.lottie?bloddie&state-machine=red`. Add `&sound` to include its soundtrack.
- `hero.src` is the URL of the original file. You can also give it to other players or to `fetch()`.
- In **server components** of React, `&render=css` needs no JavaScript. Import all others in a file with `'use client'`.
- With `render=css` and without `autoplay`, an animation shows its first frame and never moves.
- To use a URL as `src`, see [the player's README](../player#with-a-plugin).

If you use `segment`, `direction` or `loop`, also write them into the import. Then the still shows the right frame: `./hero.json?bloddie&segment=10,60`.

### TypeScript

Add this line to one of your source files. If you use `render`, write it at the end of the import.

```ts
/// <reference types="bloddie/types" />
```

### Other frameworks

`markup()` gives you the tag as text:

```js
import { markup } from 'bloddie/markup'
import hero from './hero.json?bloddie'

element.innerHTML = markup(hero, { autoplay: true, loop: true, fit: 'cover' })
```

An imported animation has `src`, `width`, `height`, `still` (a URL) and `stillFrame`. It has `sound: true` if it has sounds.

## Control an animation from a script

You can [control](../player#control-an-animation-from-a-script) all animations the same way: `play()`, `seek()`, events and most options work. The build looks at the scripts of your page. If a script controls an animation, the page gets what that needs: a small script for CSS, or a player.

CSS can't do `setSegment()`, `frameRate`, `fit: 'fill'`, `markers` and state machines. If your scripts use one of these, the build chooses a compiled file or the engine.

A script and its animation belong together if the script mentions `bloddie-player`, or the `id` or a class of the tag. `bloddie-player#hero` only means that one tag. The build also checks the modules that this script imports, and those that import it.

The build can't see scripts from other servers. If such a script controls an animation, add `render="engine"`.

### Change colors with CSS

If CSS shows an animation, your stylesheet can change its colors. The color needs a slot in the file. A slot named `accent` becomes the variable `--bloddie-accent`:

```css
.dark { --bloddie-accent: #9ecbff }
```

```html
<bloddie-player src="./logo.json" render="css" autoplay loop></bloddie-player>
```

- Set the variable on the animation or on anything around it, for example on `:root`.
- Characters other than letters, digits, `-` and `_` become `-`: `main color` is `--bloddie-main-color`.
- Compiled files and the engine ignore these variables. So add `render="css"` to the tag, or `&render=css` to the import. If CSS can't show the file, the build tells you.
- This works for solid colors that are not animated. For all others, use a script.

### Change colors with a script

[Changing colors](../player#change-colors) with slots also works in CSS and compiled files, and with themes in compiled files. The color must be a solid color that is not animated. If a script changes anything else with a slot or a theme, that needs the full engine. The build then chooses the engine. If the import forces a compiled file, the build stops and tells you why.

If only code on your server changes colors, add `&slots` to the import. To always use one theme, add `&theme=dark`.

## Why does my file need the full engine?

The report of the build gives you the reason. These are the usual ones:

- The file has text in a font that the build doesn't have. [Add the font](#use-your-own-fonts).
- The file has a rare effect or layer style, or it looks different when compiled.
- The build can't read a sound you asked for. Check the path and the file type.
- A [state machine](../player#use-a-state-machine) blends between states, shows another animation of the file or needs more than solid colors in a theme. The report says which. To play without the machine, add `state-machine="false"`.
- A script starts a state machine by name at runtime. To compile it, choose the machine on the tag or in the import. Your script can still set inputs and fire events.
- A script sets a new `src`, reads `info.warnings`, creates a `<bloddie-player>`, or imports `bloddie`.
- The `src` of a tag is not a file in your project.

If one animation needs the full engine, all others on the page use it too, except the CSS ones. A page with two players would be larger. The report tells you the file and the line: `not compiled: main.js needs the engine for a new src (swap.js:12)`.

An animation doesn't become CSS if

- another animation or import on the page needs a player, and this one plays only once, has no `autoplay`, or is controlled by a script. The player is there anyway, so it plays this one too,
- it is too large. You can [change the limits](#options-of-the-plugin),
- it uses `fit="fill"`, `frame-rate`, a state machine, or the name of a marker as `segment`,
- a script controls it and it has a `segment`.

## Images

The build makes PNG and JPEG images inside your animations smaller. You don't need to do anything. Images with flat colors become lossless WebP. Photos become AVIF. Their size in pixels stays the same.

To change this:

| Option | What it does |
|---|---|
| `bloddie({ images: 90 })` | Higher AVIF quality. The default is 80, the maximum 100. |
| `bloddie({ images: 'lossless' })` | Only lossless WebP. The files are larger. |
| `bloddie({ images: false })` | Leaves all images as they are. |

- WebP, AVIF, GIF and SVG images and animated PNGs stay as they are. So do images with special color profiles and images over 24 million pixels.
- A compiled animation starts before all images are loaded, if the missing ones will arrive in time.
- Many large images make the first build slower. 50 large animations take up to 40 seconds more, and up to 1 GB more memory.

## Use your own fonts

If the letters are not in the file, the build needs the font. It finds a font inside the animation or next to it. For other fonts, set a folder:

```js
bloddie({ fonts: 'src/fonts' })
```

The build turns the text into shapes. Visitors don't download the font. The font must have the name, or the family, weight and style, that the animation asks for. The build never uses another font instead. It also never downloads fonts.

To use the fonts that are installed on your computer:

```js
bloddie({ fonts: { allowSystemFonts: true } })
bloddie({ fonts: { path: 'src/fonts', allowSystemFonts: true } }) // your folder first
```

Your CI server may not have these fonts. The page then gets the full engine there. So the build offers to save the letters in the animation:

```
Save the letters of "Inter SemiBold" in src/hero.json? The build won't need the font any more. [y/N]
```

If you say yes, the build adds only the letters to your file. In development, press `g` and then enter to get the question. Check the license of a font before you save its letters or copy it into your project.

[More about fonts](../../docs/fonts.md): when the build asks, licenses, and file formats.

Emoji and scripts such as Arabic, Hebrew and Hindi always need the full engine.

## Sound

Add `sound` to the tag. The build compiles the picture and keeps the sound in a separate file. CSS plays silently.

```js
import hero from './party.json?bloddie&sound'
```

Use `&sound` to include sounds next to the JSON or to turn sound on later. This also works with `&render=raster` and `&render=canvas`.
Pass `sound` to the component or call `player.set({ sound: true })`. The picture can start before the sound arrives.

The build compresses ordinary uncompressed WAV and AIFF sounds to FLAC when that saves at least 10%.
It keeps the timing, sample rate and channels. It uses up to 24 bits per sample, including for 32-bit and floating-point input.
The build report shows the change, for example `sounds 172.3 KB -> 35.3 KB`.
To keep your audio bytes unchanged, supply a compressed file such as MP3 or FLAC.

For long sounds, put the files in `public/` and use a path from the root in the JSON: `"u": "/sounds/"`.
The browser then loads each sound from that URL. This also works when the engine plays the file.

To know whether to show a sound button, check `hero.sound` of an import.

## Change the still

The build adds the still by itself. It has the size and position of the animation. Visitors who ask for less motion only see the still.

| | |
|---|---|
| `still="42"` on the tag | Shows frame 42. In an import: `&still=42`. |
| `still="none"` on the tag | No still. |
| `bloddie({ still: false })` | No stills at all. |

If the first frame has large images, the still uses small copies. Photos look a bit soft until the animation starts. Some files have no still, for example if text needs a font that the build doesn't have, or if you turned off smaller [images](#images).

## Load an important animation first

Add [`priority`](../player#load-an-important-animation-first) to an animation that matters as much as the photos. The plugin then adds a small script to the `<head>` that starts the downloads early.

On a slow connection, the animation starts about 350 ms earlier. A photo can come up to 700 ms later. If your server doesn't send urgent files first, both are slower. If your Content-Security-Policy forbids inline scripts, `priority` has no effect.

## Save more kilobytes with canvas

`render="canvas"` uses a smaller player: 16 to 47 KB less to download. It is for pages with one or two small animations. It starts about 0.1 seconds earlier on a slow phone. But:

- It needs twice the GPU time.
- The edges of shapes look slightly different in each browser.
- Canvases have at most 2 megapixels. You can change that with [`max-pixels`](../player#options).
- Some files don't work with it: files with blurs, shadows, blend modes, or many shapes and layers. The build then uses `raster` for all animations of the page.

## Rive files

The plugin also plays some Rive files (`.riv`). Use them like a Lottie file. [Rive files](../rive) says which ones play.

## Prepare your server

- Let browsers cache the files. Their names have a hash.
- Compress `.wasm` files, with brotli if possible. Many servers don't do that by default.

For nginx with its brotli module:

```nginx
types { application/wasm wasm; }
brotli on;
brotli_types application/wasm application/json text/javascript text/css image/svg+xml;
location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```

### Content-Security-Policy

Stills and CSS animations need `style-src 'unsafe-inline'`. Stills also need `img-src data:`, unless you set `still: { inline: 0 }`. See also [the player's policy](../player#content-security-policy).

## Options of the plugin

You don't need any of these for most projects.

| Option | Default | What it does |
|---|---|---|
| `render` | `'raster'` | The version for tags that don't become CSS and have no `render`: `'raster'`, `'canvas'` or `'engine'`. |
| `css` | `true` | `false` only makes CSS if you force it. An object changes the limits below. |
| `css.most` | `10240` | Maximum size of one CSS animation, in bytes of gzip. |
| `css.page` | `30720` | Maximum size of all CSS animations on a page. |
| `css.elements` | `25` | Maximum number of HTML elements in an animation. |
| `css.area` | `8` | How much the elements may cover together. `8` is eight times the size of the animation. |
| `still` | `true` | `false` adds no stills. |
| `still.inline` | `4096` | Stills up to this size, in bytes of gzip, go into the HTML. Larger ones are files. |
| `still.most` | `40000` | There is no still if it would be larger than this. |
| `images` | `80` | [Quality of images](#images). |
| `fonts` | | [Your fonts](#use-your-own-fonts). |

## Details

- **Missing files:** images and fonts next to the JSON become part of the animation. If one is missing, the build warns you.
- **CSS out of view:** CSS animations pause in Chrome and Safari 26. In Firefox and older versions of Safari, time goes on. In a hidden tab, time goes on in all browsers.
- **A new `src`** has no effect on a compiled animation. Neither has a slot that the file doesn't have. You get an `error` event, or an error in the console.

## Working on the plugin

Run `pnpm build && pnpm build:plugins` in the root. Then run `pnpm test` or `pnpm example` in this folder. The decisions behind the plugin are in [docs/decisions](../../docs/decisions).
