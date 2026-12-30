# Optimize animations at runtime

`bloddie/optimize` makes a smaller animation and an image of its first frame, the still. Use it if your animations are not part of a build: they come from a CMS, from a
bucket or from your users. For files in your project, use the [plugins](../packages/vite/README.md) instead. They do the same at build time.

It takes `.json`, `.lottie` and [`.riv`](../packages/rive) files.

| You have | Read |
|---|---|
| Pages that a server makes, for example with Next.js or Astro | [In your server's pages](#in-your-servers-pages) |
| Files that you or your users upload | [When you upload a file](#when-you-upload-a-file) |
| A local preview before you upload | [In the browser](#in-the-browser) |
| Files on your computer | [On the command line](#on-the-command-line) |
| Pages without a server that makes them | [Build your own endpoint](#build-your-own-endpoint) |

## In the browser

For a preview, pass the bytes of a local file. Each call starts its own worker.
When the user picks another file, call `abort()` to stop the previous worker.

```js
import { optimize } from 'bloddie/optimize/browser'

let job
async function preview(file) {
  job?.abort()
  const { signal } = job = new AbortController()
  return optimize(await file.arrayBuffer(), { signal, attributes: { autoplay: true, loop: true } })
}
```

The worker loads the compiler for your format and the image codecs it needs.
Browsers and servers compress files differently, so the bytes and file names can differ.
The [options](#options) work as on the server. For large files, give `put` a function that keeps the output.
For URLs, the server must allow cross-origin requests. Use a direct URL without redirects.
For visitors, compile once during your build or on your server and keep the result.

## In your server's pages

Next.js, in a server component:

```jsx
import { optimize } from 'bloddie/optimize'
import { Bloddie } from 'bloddie/react'

// Next.js keeps the finished page, and makes it again in the background once an hour
export const revalidate = 3600

const how = { autoplay: true, loop: true }

export default async function Page() {
  const hero = await optimize('https://cms.example.com/hero.json', { allow: ['cms.example.com'], attributes: how })
  return <Bloddie src={hero} {...how} style={{ width: 300 }} />
}
```

Astro, with the [integration](../packages/astro/README.md):

```astro
---
import Bloddie from 'bloddie/astro/Bloddie.astro'
import { optimize } from 'bloddie/optimize'

export const prerender = false

const how = { autoplay: true, loop: true }
const hero = await optimize('https://cms.example.com/hero.json', { allow: ['cms.example.com'], attributes: how })
Astro.response.headers.set('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
---
<Bloddie src={hero} {...how} style="width: 300px" />
```

The still is in the HTML, so your visitors see it before any script runs. The page doesn't move when the animation starts.
There are complete projects in [examples/nextjs](../examples/nextjs) and [examples/astro](../examples/astro).

**Always cache the result.** Most files take less than a second to optimize, but some take 10 seconds or more. Cache the page, as above, or only the result:

| You use | Cache the result with |
|---|---|
| Next.js | `revalidate` for the page, `unstable_cache` or `'use cache'` for the result |
| Astro | A `Cache-Control` header for your CDN, or the page cache (ISR) of your adapter |
| Something else | Any cache. The result is plain JSON |

If you update `bloddie`, clear the cache, or make the version a part of its key. A new player may not play old files. It then keeps showing the still.

### Other frameworks

- The components for React, Vue and Svelte take the result as `src`.
- Without a component, use `markup()`, and load the player in the page:

```js
import { markup } from 'bloddie/markup'

const html = markup(hero, { autoplay: true, loop: true })
```

```js
// In the browser
import 'bloddie/optimized'
```

### Options

| Option | What it does |
|---|---|
| `allow` | The hosts that files may come from, for example `['cms.example.com']`. Use `*.example.com` for all subdomains. You need it if you pass a URL |
| `attributes` | How the page plays the animation, for example `{ loop: true }`. Pass the same to the component. Simple animations can then become CSS |
| `put` | A function that saves a file and returns its URL, see [below](#save-large-files) |
| `load` | A function that returns the bytes of a file next to the JSON, such as `images/a.png`. With a URL, `optimize()` downloads these files by itself |
| `seconds` | The time limit. The default is 30. After that, the page can get the original Lottie file. A `.riv` file gives an error |
| `progress(share)` | Show estimated progress, for example `progress: share => bar.value = share`. It starts at 0 and reaches 1 when the result is ready. |

You can use `progress` in the browser, on Node.js and in Cloudflare Workers.
The estimate can pause while the compiler checks pictures, tries again or saves files.
If the compiler falls back to the engine, 1 means that the fallback is ready.

You can pass a URL or the bytes of a file.

### Choose what plays in a .riv file

By default, you get the first artboard and its starting state machine. To choose another, pass its name:

```js
const toggle = await optimize(bytes, {
  attributes: { artboard: 'Controls', 'state-machine': 'Switch', autoplay: true },
})
```

Pass `toggle` to your component as `src` and set `autoplay`. The result already has your choice of artboard and state machine.

- To play the first animation without the state machine, set `'state-machine': false`.
- A loop can become CSS or a compiled file. An interactive animation becomes a program. It [responds to clicks and inputs](../packages/rive#state-machines).
- If Bloddie can't play the file, `optimize()` tells you why. See [what plays](../packages/rive#what-plays).

### What you get

| Field | What it is |
|---|---|
| `player` | `css`: no script. `compiled`: the small player. `program`: a player for the features of this `.riv` file. `engine`: the full Lottie engine |
| `src` | The animation, as a `data:` URL or as the URL of a file |
| `still`, `css` | The still, and the styles for it |
| `width`, `height` | The size of the animation |
| `problem` | Why the animation is not compiled, or what is missing |
| `temporary` | `true` if there was not enough time. Don't cache this result for long |

You don't have to look at `player`. The components and `bloddie/optimized` load what the animation needs.

`bloddie/optimized` starts with a player of 27 KB (gzip) for Lottie files with solid shapes. A file that needs more adds a patch of 8 to 74 KB to it,
when it comes near the viewport. The animations that already play go on.

### Save large files

For sound, pass `attributes: { sound: true }` to `optimize()` and add `sound` to the player when you want to hear it.
With `put`, a compiled animation keeps its sound in a separate `.score` file. Keep the whole `src`, including the `#sound=` fragment.
The worker loads the file when you enable sound. Without `put`, the picture and sound together must fit the inline limit.

Without `put`, everything goes into the HTML. This works for most animations: half of them have less than 3 KB. An animation with more than 40 KB doesn't go into the page:

- For a Lottie URL, the page loads the original file from there. The host has to allow this with the CORS header `Access-Control-Allow-Origin`.
- For bytes or a `.riv` file, you get an error.

To avoid both, save the files yourself:

```js
const hero = await optimize(url, {
  allow: ['cms.example.com'],
  async put(name, data, type) {
    await bucket.upload(name, data, { contentType: type, cacheControl: 'public, max-age=31536000, immutable' })
    return `https://files.example.com/${name}`
  },
})
```

- The name changes with the content, so browsers can keep the file forever.
- Files with less than 4 KB still go into the page.
- If the files are on another host than the page, that host needs the CORS header.

### If something goes wrong

`optimize()` fails if it can't download the file, if the file is not an animation, or if `put` fails.

- With `revalidate` in Next.js, visitors keep getting the last good page.
- To show the original Lottie file instead, use `await optimize(url, options).catch(() => url)`.

### Good to know

- Next.js with webpack: the server only works in the folder where you built it. With Turbopack, the default, you can move it, also with `output: 'standalone'`.
- In Next.js, don't add `bloddie` to `serverExternalPackages`. The React component doesn't work then.
- With a Content-Security-Policy, allow `data:` in `connect-src` and `img-src`, `'unsafe-inline'` in `style-src`, and `'wasm-unsafe-eval'` in
  `script-src`.
- With a plugin, a page can have imported animations and optimized ones. Then add `import 'bloddie/optimized'` to a script of that page. Astro does this for you if your project calls
  `optimize()`.
- In a page with `bloddie/optimized`, or with a component and no plugin, also import `configure`, `stats` and `Player` from `bloddie/optimized`. Those from `bloddie` belong to another
  player, and the page would load both. The console warns you about this.

## When you upload a file

This is the simplest setup for files that don't change. Each file is optimized once, and your pages only read the result.

```js
const hero = await optimize(bytes, { put })
await save('hero.json', JSON.stringify(hero))
```

Later, pass the parsed JSON to `<Bloddie src={hero} />` or `markup()`.
In Astro, if such a page also has imported animations, add `<script>import 'bloddie/optimized'</script>` to it.

[examples/lambda](../examples/lambda) does this for every upload to an S3 bucket. It has a time limit of 60 seconds and one full CPU.

## On the command line

```sh
npx bloddie optimize hero.json
npx bloddie optimize toggle.riv --artboard Controls --state-machine Switch
npx bloddie optimize red.lottie --format compiled --state-machine red --sound
npx bloddie optimize animations -o public --format compiled
```

```
File            Before     After  Saved
a.json        101.0 KB   67.4 KB    33%  public/a.lines.bin
b.lottie      119.8 KB   35.1 KB    71%  public/b.drawings.bin
Total of 2    220.8 KB  102.6 KB    54%
```

You can pass files, folders and URLs.

| Option | What it does |
|---|---|
| `-o`, `--output` | The file or folder for the result. Without it, the new file goes next to the original |
| `--format lottie` | The default for Lottie files. The same animation with smaller images. Any Lottie player can play it |
| `--format compiled` | The default for `.riv` files. A small binary file for the Bloddie player |
| `--format svg` | The first frame as an image, for example for emails and link previews |
| `--artboard` | The name of the artboard in a `.riv` file |
| `--state-machine` | The name of a `.lottie` or `.riv` state machine, or `false` to disable it |
| `--sound` | With `--format compiled`, write a separate `.score` file. Keep the `#sound=` part of the printed URL |

- **The large gain is in `compiled`**, which needs our player. In our test, half of the files got at least 57% smaller than the original after gzip.
- With `--format lottie`, a file without images stays as it is.
- Keep the end of the file name, for example `.lines.bin` or `.acts-shapes-core.bin`. It tells the browser which player to load. A compiled Lottie file
  with another name plays too, but the browser then loads the largest player for it.
- To play a compiled file, import `bloddie/optimized` in the page and use the URL of the file as `src` of `<bloddie-player>`. Compile the files again when you update `bloddie`.
- If a file can't be compiled, the table tells you why, and the exit code is 1.

## Build your own endpoint

If no server makes your pages, let a small function optimize the files:

```js
import { optimize } from 'bloddie/optimize'

export default {
  async fetch(request) {
    try {
      const file = new URL(request.url).searchParams.get('file') ?? ''
      const hero = await optimize(file, { allow: ['cms.example.com'], attributes: { autoplay: true, loop: true } })
      return Response.json(hero, { headers: { 'Cache-Control': hero.temporary ? 'public, max-age=60' : 'public, s-maxage=86400' } })
    } catch (error) {
      return new Response(error.message, { status: 422 })
    }
  },
}
```

In the page, pass the JSON to `markup()`. [examples/endpoint](../examples/endpoint) has both parts.

| Platform | What to know |
|---|---|
| Cloudflare Workers | You need a paid plan, as the free one allows 10 ms of CPU time. Turn on the [cache for Workers](https://developers.cloudflare.com/workers/cache/), as in the example |
| Vercel | It runs as a Node.js function, not at the edge |
| Others | You need Node.js 20 or newer, or Bun or Deno |

- Anybody can ask your endpoint for any file on the allowed hosts. Add a rate limit on your platform if you need one.
- Caches keep the answers for everybody. Don't use it for files that only some visitors may see.
- On Cloudflare, `optimize()` can't stop a file that takes too long. Cloudflare ends the request and sends its own error page. Images with more than 2 million pixels stay as
  they are.

## Security

- `optimize()` only loads `https` URLs on the hosts in `allow`. It checks each redirect again.
- It refuses private and local addresses.
- A file and its images can have 16 MB together, and 64 MB unpacked.
- HTML and other files that are not animations give an error.
- Files of strangers can't add scripts to your page.
