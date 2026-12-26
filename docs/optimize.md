# Optimize animations on the fly

`bloddie/optimize` makes Lottie files smaller. Use it if your animations are not part of a build: they come from a CMS, from a bucket or from your users.
With a bundler, use the [plugins](../packages/vite/README.md) instead. They do the same at build time.

There are three ways to use it:

| You have | Use |
|---|---|
| A few files on your computer | [The command line](#command-line) |
| Files that you upload once, for example to S3 | [`optimize()`](#optimize-files-when-you-upload-them) |
| Files that can change at any time, or URLs of other sites | [A service](#run-a-service) |

## Command line

```sh
npx bloddie optimize hero.json
npx bloddie optimize animations -o public --format compiled
```

```
File            Before     After  Saved
a.json        101.0 KB   67.4 KB    33%  public/a.bin
b.lottie      119.8 KB   35.1 KB    71%  public/b.bin
Total of 2    220.8 KB  102.6 KB    54%
```

You can pass files, folders and URLs.

| Option | What it does |
|---|---|
| `-o`, `--output` | The file or folder for the result. Without it, the new file goes next to the original |
| `--format` | `lottie`, `compiled` or `svg`, see below |
| `--serve 3000` | Starts a local server that optimizes the files of a folder on request |

If a file cannot be compiled, the table tells you why, and the exit code is 1.

## Formats

| Format | What you get | Who can play it |
|---|---|---|
| `lottie` (default) | The same animation with smaller images (WebP) | Any Lottie player |
| `compiled` | A small binary file | The Bloddie player |
| `svg` | The first frame as an image | `<img>`, emails, link previews |

- **The large gain is in `compiled`**, which needs our player. In our test the median file got 57% smaller than the original after gzip.
- `lottie` is the default because it works everywhere. It only makes images smaller. A file without images stays as it is.
- Some animations cannot be compiled, for example those with a state machine. You get a Lottie file for them, and Bloddie plays it, too.

## Optimize files when you upload them

This is the simplest setup. Each file is compiled once, and you serve static files.

```js
import { optimize } from 'bloddie/optimize'

const { data, type, extension, format, problem } = await optimize(bytes, { format: 'compiled' })
```

`data` has the new bytes, and `type` is the content type for them. If you asked for `compiled` and got `lottie`, `problem` says why.

| Option | What it does |
|---|---|
| `format` | `lottie` (default), `compiled` or `svg` |
| `load` | A function that returns the bytes of a file next to the JSON, such as `images/a.png`. The images then become part of the result |
| `seconds` | The time limit. After that, you get the original file and `temporary: true`. The default is 60 |

[examples/lambda](../examples/lambda) does this for every upload to an S3 bucket.

## Run a service

`createOptimizer` returns a function that takes a `Request` and returns a `Response`. This works with Cloudflare Workers, Vercel, Next.js, Hono, Deno and Bun.

```js
import { createOptimizer } from 'bloddie/optimize'

export default { fetch: createOptimizer({ allow: ['cdn.example.com'] }) }
```

Then ask for a file:

```
https://optimize.example.com/?file=https://cdn.example.com/hero.json
```

Say where files come from. You need exactly one of these two options:

| Option | What it does |
|---|---|
| `allow` | A list of hosts. `file` is then a URL on one of them. Use `*.example.com` for all subdomains |
| `load` | Your own function, `async (file, request) => bytes`. `file` can be any name, for example a key in a bucket. Return `null` if there is no such file |
| `store` | Optional. An object with `get(key)` and `put(key, value)` that keeps results, for example in a bucket |
| `seconds` | Optional time limit for a request. Keep it below the limit of your platform. The default is 25 |

Caches keep the answers for everybody. Do not use the service for files that only some visitors may see.

### Play the result

Load the player from a CDN, or copy the `dist` folder of the package to your site:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/bloddie/dist/compiled.js"></script>

<bloddie-player src="https://optimize.example.com/?file=https://cdn.example.com/hero.json" autoplay loop></bloddie-player>
```

This player asks for the compiled file by itself. If the service sends a Lottie file instead, the player loads the full engine and plays that.

- Load `compiled.js` as a file, not with an `import` in your bundle. Bundlers do not know which files belong to it.
- The page downloads 75 KB for this player, instead of 91 KB for the normal one.
- For sound or a state machine, add the `sound` or `state-machine` attribute. The player then asks for the Lottie file.

Other players, such as lottie-web, can use the same URL. They get a Lottie file.

### Parameters

| Parameter | Value |
|---|---|
| `file` | The file to optimize |
| `format` | `lottie` (default), `compiled` or `svg` |
| `v` | The format version of the player. Needed with `compiled`; our player adds it |

The service refuses all other parameters.

### Caching

- Browsers keep an answer for a day. Your CDN keeps it for a year.
- **If you change a file, give it a new name or clear your CDN cache.** Otherwise visitors get the old one.
- On Cloudflare Workers, every deployment clears the cache. You can also clear it from your code with
  [`ctx.cache.purge()`](https://developers.cloudflare.com/workers/cache/purge/).
- Errors and temporary answers are kept for a minute.
- You can update the service and your pages in any order. A page with an older player gets Lottie files until both match.
- The `x-bloddie` header says what you got, for example `compiled` or `lottie; not compiled: it has too many parts`.

### Platforms

| Platform | Example | What to know |
|---|---|---|
| Cloudflare Workers | [examples/cloudflare](../examples/cloudflare) | You need a paid plan, as the free one allows 10 ms of CPU time |
| Vercel | [examples/vercel](../examples/vercel) | Runs as a Node.js function, not at the edge |
| AWS Lambda | [examples/lambda](../examples/lambda) | Put CloudFront in front, so that results are cached |

Most files take less than a second, and 9 of 10 take less than about 2 seconds. A few large ones take 10 to 20 seconds.

On Cloudflare, `optimize` cannot stop a file that takes too long. Cloudflare stops the request instead and sends its own error page. Images with more than 2 million pixels
stay as they are there.

### Security

- Only `https` URLs on the hosts from your list are loaded. Each redirect is checked again.
- Private and local addresses are refused.
- A file and its images can have 16 MB together, and 64 MB unpacked.
- Only real animations are sent on. HTML and other files get an error.
- Cookies and headers of your visitors are not sent to the host of the file.
- Anybody can ask your service for any file on the allowed hosts. Add a rate limit on your platform if you need one.
