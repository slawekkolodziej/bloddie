# 0008: Make files smaller on the fly

Draft of 2026-12-26. For sites without a build, or with animations from a CMS or from users: `<bloddie-player src="https://…/optimize?file=…">`.
Nothing of it runs anywhere yet.

## Three layers, one entry

`bloddie/optimize` is the same import everywhere. Each layer is useful without the next one.

```ts
const { data, type, format, problem } = await optimize(bytes, { format: 'compiled' })

export default { fetch: createOptimizer({ allow: ['cdn.example.com'] }) }
export default { fetch: createOptimizer({ load: (key) => bucket.get(key), store }) }
```

- `optimize` knows no network, storage or platform. It is the code of the plugins: only who runs the codecs and who keeps the results is passed in.
- `createOptimizer` gives a `(Request) => Promise<Response>`. It wants exactly one of `allow` and `load`, and says so. Limits on size and time, and the check that it is an
  animation, hold for both.
- `store` has `get` and `put`, and is optional.

The package has two builds behind the condition `workerd` in `exports`: Cloudflare's tools make modules of the wasm that one imports, and Node reads files. Vercel means Node,
as its Edge functions are deprecated, and too small.

## What a request looks like

| | |
|---|---|
| `file` | A URL for `allow`, anything for `load` |
| `format` | `lottie` (default), `compiled` or `svg` |
| `v` | With `compiled`: the format that the player reads |

Other parameters are refused, since each spelling would be compiled and kept on its own. Quality, size and frame rate are left out until somebody needs them. CSS is
left out for good: it only pays inside of the HTML, and it takes `play()` away.

- **`lottie`** plays in every player, so it is what a URL gives by itself. Only images get smaller, as WebP (dotlottie-web reads no AVIF). Rounding numbers and dropping
  whitespace would save 0.9%, so nobody does that.
- **`svg`** is a still of the first frame, for `<img>`, mails and previews.
- **`compiled`** is for our player, which adds `format=compiled&v=1` to the URL itself. Files that cannot be compiled come back as `lottie`.

There is no choice by `Accept`: hardly any CDN keeps answers apart by it.

`x-bloddie` says what an answer is, and why: `lottie; not compiled: it has too many parts`.

## The page

A page without a build does not know what comes back, so it needs a player for both. `bloddie/compiled` is `<bloddie-player>` with the small player of the plugins, and the engine is
downloaded only when an answer turns out to be `lottie`. `render="engine"` on the tag asks for the original.

| First visit, KB gzip | Player | File, median |
|---|---|---|
| The engine and the original | 91 | 100% |
| `bloddie/compiled` | 74 | 43% |
| A plugin, which knows the files | 38 to 74 | 43% |

It is not as small as with a plugin: that picks a wasm of 25 to 60 KB for the files it sees, and this always takes the one with everything. The wasm for a file could be named by its
answer, but then it is downloaded after the file instead of next to it, and a second animation can need another one.

## A cache that lives for a year

- Answers have `max-age=86400, s-maxage=31536000`: a day in browsers, a year in the CDN, which can be emptied. **A file that changes needs a new name, or the CDN has to be told.**
- What another time may be different (too slow, another version, an error) has a minute.
- `FORMAT` counts the changes after which old players cannot read new files or the other way round. It is in the URL, so pages from before an update go on asking for theirs. A
  service that has another one answers with `lottie`, for a minute. So order does not matter: pages and service can be updated in any.
- `ETag`, and the key for `store`, are a hash of version, format, name and content. A file that has not changed is not compiled to say so.
- Two requests for one file compile once in Node. On Cloudflare one request cannot wait for another; its cache in front of the Worker takes care of that.

## Limits

100 website files from the open corpus, on one thread, first run in a new process, on a busy machine:

| | Median | p90 | Worst |
|---|---|---|---|
| Time, s | 0.7 | 2.6 | 18 |
| Memory of the compiler, MB | 9 | 21 | 79 |

| Platform | Limit | Files that fit |
|---|---|---|
| Cloudflare, free | 10 ms of CPU | none |
| Cloudflare, paid | 30 s of CPU, 5 min if configured; 128 MB; 64 MB of code | 100 |
| Vercel and Lambda | minutes, and as much memory as one pays for | 100 |

The code for Cloudflare is 2.6 MB, 1.0 MB gzip. AVIF is not in it, which would be 3.5 MB more.

In Node a file is given up after `seconds`, and the answer is the original. A Worker has one thread and its clock stands still while it computes, so only Cloudflare can stop
it, with an error page. The compiler gets 80 MB there and images may have 2 million pixels, as a Worker that takes more than 128 MB is ended.

## Who may ask for what

- `https:` only, hosts from the list by name, no ports, no passwords in URLs, no names of local networks. All of it again after each of at most three redirects.
- In Node the address that a name stands for has to be on the internet, and the connection goes to the one that was checked. A Worker has no local network.
- 16 MB for a file and what it refers to, 64 MB unpacked.
- Only what the compiler could read comes out, with a type of ours, `nosniff`, and a policy that runs no scripts.
- Nothing of a visitor's request goes to where the file is.
- Whoever may ask can still make it work, by adding `?1`, `?2` to a URL on an allowed host. Rate limits are for the platform.
