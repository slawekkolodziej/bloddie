# @bloddie/core

This package has the code that the plugins for all build tools share. It is not published by itself: [packages/release](../release) bundles all plugins into `bloddie`.

Each build tool has an *adapter*, a small package that connects it to this code.

## Test all plugins

`pnpm test` builds the pages of `test/cases.ts` with Vite, Rspack, webpack (with html-webpack-plugin and with HTML entries), Rsbuild, esbuild, Bun and Astro. It checks them, built and in development, in
three browsers. All plugins must give the same result. `ONLY=vite,astro` only tests these two.

If you add a feature, first add a page for it to `test/cases.ts`.

## Where things are

| File | What it does |
|---|---|
| `src/attributes.ts` | Reads the tag in HTML, and which frame shows first. |
| `src/prepare.ts`, `src/convert.ts` | Turn a file into a still, elements for CSS and a compiled file, with `precompile.wasm`. |
| `src/images.ts` | Makes the images in a file smaller, before anything else. |
| `src/beside.ts` | Puts the images, sounds and fonts next to a JSON into it, for the engine. |
| `src/pool.ts`, `src/encoder.ts` | The threads for making images smaller, with a limit for their memory, and the code that runs in them: the codecs of jSquash, as wasm. |
| `src/elements.ts`, `src/markup.ts` | Write the elements for CSS, and the HTML that a page has before any script has run. They also run on servers. |
| `src/choice.ts` | Decides what an animation can become by itself, and writes the report. |
| `src/compiled.ts` | Decides whether the animations of a page can be compiled, and for which player. Has the cache. |
| `src/auto.ts` | Decides for a whole app whether imports with `?bloddie` alone become CSS, are compiled, or use the engine. |
| `src/sheets.ts` | Writes what the control of CSS (`sheet.ts` in [packages/tiny](../tiny)) needs to know about an animation. |
| `src/scripts.ts` | Finds out what the scripts of a page may do to its animations, and which players they bring. |
| `src/pages.ts` | Decides for a page (`mark`), writes into it (`fill`), and writes what an import exports. |
| `src/styles.ts` | The styles that are the same for all animations. |
| `src/early.ts` | The early downloads of `priority`. |
| `src/element.ts` | `<bloddie-player>` with a still in it, in browsers. |
| `src/vite.ts` | Imports in Vite, for Vite and Astro. |
| `src/optimizer.ts` | `optimize()`, which does the same at runtime. `src/node.ts` and `src/isolate.ts` have what it needs in Node.js and on Cloudflare. |
| `src/css.ts` | Decides if an animation can be CSS, for builds and for `optimize()`. |
| `src/reach.ts`, `src/internet.ts` | Download files for `optimize()`, and only from allowed hosts. |
| `src/cli.ts` | `npx bloddie optimize`. |

`build.ts` makes `dist/`, next to `precompile.wasm` and the players of [packages/tiny](../tiny). `packages/release/build.ts` puts `dist/` into the published package once, for all adapters.
`adapter.ts` writes their types.

## Write an adapter

- Create a `Page`. It says how to find a file, how to add one to the output, what the code of a page's scripts is, and which URLs the files of the player have.
- Add `bloddie/element` to a page if `needsElement` says so. A compiled animation brings its player by itself.
- For imports with `?bloddie` alone, call `choices.auto.decide()` with the scripts of all entries. Then `choices.auto.settled()` gives you these scripts with the answer in them.
- For compiled imports, call `choices.settle()` when all modules are known. Only after that, say where the files of their player are.
