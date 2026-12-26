# 0010: Optimize files on the fly

Draft of 2026-12-26. Nothing is deployed. How to use it is in [optimize.md](../optimize.md). This page says why it is built this way.

It is for sites whose animations are not part of a build. They come from a CMS, a bucket or from users.

## Three layers

1. `optimize(bytes, options)` returns the smaller file. It uses no network and no storage. The plugins use the same code.
2. `createOptimizer({ allow })` or `createOptimizer({ load })` returns a `(Request) => Promise<Response>`.
3. `store` is optional and keeps results.

Each layer is a few lines on top of the one below, and works without the ones above.

The package has two builds. The `workerd` condition in `exports` selects the one for Cloudflare, which imports its wasm files as modules. All others get the build for Node.js,
which reads them from disk. Wrangler and Vercel's build tool both find the right files without any configuration.

## What the service returns

- **`lottie` is the default**, because every player can play it.
- **`compiled` has to be requested.** Our player adds `format=compiled&v=1` to the URL.
- **We do not choose by the `Accept` header.** Hardly any CDN keeps such answers apart, so a visitor could get the wrong file.
- **CSS is left out.** It only helps inside the HTML, and scripts cannot control it.
- **Quality, size and frame rate are left out** until somebody needs them.
- **Numbers are not rounded.** That would save 0.9% of 87 JSON files.
- **Images become WebP**, because dotlottie-web cannot read AVIF. This also saves 3.5 MB of code.

## The player in the page

A page without a build does not know which files can be compiled. So `dist/compiled.js` can play both. It starts with the small player. When a file turns out to be Lottie, it
loads the engine into the same worker, because a canvas cannot move to another worker. The other files for browsers did not change.

| First visit, gzip | Player | Median animation |
|---|---|---|
| Engine, original file | 91 KB | 100% |
| `dist/compiled.js` with the service | 75 KB | 43% |
| A plugin | 38 to 74 KB | 43% |

**It is not as small as a plugin.** A plugin knows all files and picks the smallest wasm file for them. This player always loads the one that can do everything. We could pick it per
file, which saves up to 35 KB. But then it loads after the animation instead of at the same time, and a second animation can need another one.

## Versions and caching

- A CDN keeps results for a year, and browsers for a day. So a changed file needs a new name, or somebody has to clear the CDN cache.
- Pages can be older than the service, or newer. `FORMAT` in `packages/tiny/parts.ts` is the version of compiled files, and it is part of the URL. If page and service differ, the
  service returns Lottie, and caches keep that for a minute only.
- **Somebody has to raise `FORMAT` by hand** when the file format changes. A test plays a stored file of the current version, so it notices a player that can no longer read it. No
  test notices the opposite, an old player that cannot read new files. That needs a published version to compare with.
- The `ETag` and the key for `store` come from the content of the file, its name, the format and the version of the compiler.
- In Node.js, simultaneous requests for one file compile it once.
- On Cloudflare a request cannot wait for another one, so the example turns on [Workers Cache](https://developers.cloudflare.com/workers/cache/) with
  `"cache": { "enabled": true }`. It follows our `Cache-Control` header. For simultaneous requests it
  [runs the Worker once](https://developers.cloudflare.com/workers/cache/#request-collapsing) per data center, and each deployment
  [starts with an empty cache](https://developers.cloudflare.com/workers/cache/cache-keys/). Wrangler 4.177.0 accepts the setting without a warning. We only read about the
  rest (docs of 2026-12-26), as it cannot be tested without an account.

## Time and memory

100 website files, one thread, the first file of a new process (`optimize/measure.ts` in the notes):

| | Median | 90% | 99% | Worst |
|---|---|---|---|---|
| CPU time | 0.6 s | 2.1 s | 5.0 s | 13.6 s |
| Memory of the compiler | 9 MB | 21 MB | 43 MB | 79 MB |

97 of the 100 could be compiled.

| Platform | Limits | Files that fit | Code |
|---|---|---|---|
| Cloudflare, free plan | 10 ms of CPU | 0 | 1.0 MB gzip |
| Cloudflare, paid plan | 30 s of CPU, up to 5 min if set; 128 MB | 100 | 1.0 MB gzip |
| Vercel, Node.js | 60 s in the example | 100 | 2.5 MB |
| Lambda with 1,769 MB (one CPU) | 60 s in the example | 100 | 3 MB zip |

The platform limits come from their documentation. Local tools do not enforce them.

- **Lambda, in the image of AWS:** starting takes 0.1 s. A 960 KB file took 9.6 s with one CPU and 39 s with 512 MB, which has less than a third of one. It used up to 129 MB.
- **Cloudflare has one thread.** The code there cannot stop a file that takes too long. Cloudflare ends the request and sends its own error page. The compiler gets at most 80 MB,
  and images above 2 million pixels stay as they are.
- **Node.js has threads.** After the time limit the visitor gets the original file.

## Security

The rules are in [optimize.md](../optimize.md#security), and each has a test in `packages/core/test/handler.spec.ts`. In Node.js the address is checked while connecting, so a host name
cannot point to another address after the check. A Worker has no local network, so there we only check names.

Anybody can still make the service compile a file again by adding `?1`, `?2` and so on to its URL. Rate limits are up to the platform.
