# 0010: Optimize animations at runtime

Draft of 2026-12-26. How to use it is in [optimize.md](../optimize.md). This page says why it is built this way.

It is for sites whose animations are not part of a build. They come from a CMS, a bucket or from users.

## One function, no service

`optimize()` returns everything that a page needs for one animation, as plain JSON. You can cache it, store it, or send it to a browser.

- **The package has no endpoint.** The first version had one, with its own caching, URL parameters and storage. Next.js and Astro already cache pages, and they do it better. An
  endpoint is now ten lines in [an example](../../examples/endpoint).
- **The result has the same shape as an import of the plugins.** So all components and `markup()` take it.
- **CSS, stills and compiled files follow the same rules as in a build.** `packages/core/src/css.ts` has them for both.
- **`put` is a function.** We don't need to know any storage. Without it, up to 40 KB go into the HTML, and more is an error or the original URL. We never put a large file into a
  page without saying so.
- **A URL needs `allow`.** Otherwise a CMS field could make your server load any address.
- **Images become WebP**, because dotlottie-web can't read AVIF. This also saves 3.5 MB of code.

The package has two builds. The `workerd` condition in `exports` selects the one for Cloudflare, which imports its wasm files as modules. All others get the build for Node.js.

## The player in the page

Nobody knows the files when the site is built. So `bloddie/optimized` can play both kinds. It has the page's side of the player twice, once for each kind, and each has its own
worker and wasm. A page only downloads what its animations need. Gzip:

| Page with | It loads |
|---|---|
| Only CSS | Nothing |
| Compiled files | 76 KB |
| Files for the engine | 93 KB |
| Both | 162 KB |
| A plugin, for comparison | 38 to 74 KB |

- **It is not as small as a plugin.** A plugin knows all files and picks the smallest wasm file for them. This player always loads the one that can do everything.
- **The components without a plugin use it, too.** This adds 1.4 KB to them. Without it, every app would have to import the right player itself.
- **It joins any player that the page already has**, or that comes later. Bundlers decide which script runs first. An element then gets one canvas for each kind of file, as a canvas
  can't move to another worker.
- **`Player` from `bloddie` is a second player in such a page.** The console says what to import instead. This costs 24 bytes in `bloddie`.
- **`.riv` files give an error.** `optimize()` could compile those that only loop. State machines need another player, so half of the files would stand still. The compiler for them has
  1 MB, which no server function has to carry now.
- **Astro always builds this player,** also if no page needs it. The build can't know what a page gets later. Visitors don't download it.

## Versions

A cache can keep a result longer than the site keeps its player. `FORMAT` in `packages/tiny/format.ts` is the version of compiled files, and each file has it. If the player has
another version, it logs an error and the still stays.

**Somebody has to raise `FORMAT` by hand** when the file format changes. A test plays a stored file of the current version, so it notices a player that can no longer read it. No test
notices the opposite, an old player that can't read new files. That needs a published version to compare with.

## Bundlers of servers

Bundlers move code, and then `optimize()` can't find its wasm files and threads. Each one needs something else:

| Bundler | What it needs |
|---|---|
| Turbopack | Paths instead of `new URL()` for wasm, and `new Worker(new URL(…))` written out |
| webpack in Next.js | Paths for threads, as it gives them a URL for browsers. The path is the one of the build, so you can't move the result |
| Vercel's build tool | Each path written out in the file that uses it |
| Astro on Node.js | The integration keeps `bloddie/optimize` out of the bundle |

`packages/release/test.ts` builds the examples with Next.js (both bundlers), Astro and Wrangler.

## Time and memory

100 website files, one thread, the first file of a new process:

| | Median | 90% | 99% | Worst |
|---|---|---|---|---|
| CPU time | 0.6 s | 2.1 s | 5.0 s | 13.6 s |
| Memory of the compiler | 9 MB | 21 MB | 43 MB | 79 MB |

97 of the 100 could be compiled. The median compiled file has 2.9 KB, the original 6.9 KB with gzip. 14 compiled files have more than 40 KB.

| Platform | Limits | Files that fit | Code |
|---|---|---|---|
| Cloudflare, free plan | 10 ms of CPU | 0 | 1.0 MB gzip |
| Cloudflare, paid plan | 30 s of CPU, up to 5 min if set; 128 MB | 100 | 1.0 MB gzip |
| Vercel, Node.js | 300 s by default | 100 | 2.5 MB |
| Lambda with 1,769 MB (one CPU) | 60 s in the example | 100 | 3 MB zip |

The platform limits come from their documentation. Local tools do not enforce them.

- **Lambda, in the image of AWS:** a 960 KB file took 9.6 s with one CPU and 39 s with 512 MB, which has less than a third of one.
- **Cloudflare has one thread.** The code there can't stop a file that takes too long. Cloudflare ends the request and sends its own error page. The compiler gets at most 80 MB,
  and images above 2 million pixels stay as they are.
- **Cloudflare's cache for Workers** follows the `Cache-Control` header, and
  [runs the Worker once](https://developers.cloudflare.com/workers/cache/#request-collapsing) for simultaneous requests in a data center. Wrangler 4.177.0 accepts the setting. We
  only read about the rest (docs of 2026-12-26), as it can't be tested without an account.
- **Node.js has threads.** After the time limit the page gets the original file. Simultaneous calls for one URL compile it once.

## Security

The rules are in [optimize.md](../optimize.md#security), and each has a test in `packages/core/test/reach.spec.ts` or `optimize.spec.ts`. In Node.js the address is checked while
connecting, so a host name can't point to another address after the check. A Worker has no local network, so there we only check names.
