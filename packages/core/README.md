# @bloddie/core

What the adapters for all build tools share. It is not published by itself: [packages/release](../release) bundles all of them into `bloddie`. `test/` holds all of them to the same:
`pnpm test` builds the pages of `test/cases.ts` with Vite, Rspack, webpack (with html-webpack-plugin and with HTML entries), Rsbuild and Astro, and
looks at them, built and in development, in three browsers. `ONLY=vite,astro` leaves out the others. A new feature gets a page there first.

| | |
|---|---|
| `src/attributes.ts` | the tag in HTML, and which frame shows first |
| `src/prepare.ts`, `src/convert.ts` | what `precompile.wasm` makes of a file: a picture, elements for CSS, a compiled file |
| `src/images.ts` | makes the images in a file smaller, before anything else |
| `src/beside.ts` | puts the images, sounds and fonts next to a JSON into it, for the engine |
| `src/pool.ts`, `src/encoder.ts` | the threads for that, within a limit for their memory, and what runs in them: the codecs of jSquash, as wasm |
| `src/elements.ts`, `src/markup.ts` | elements for CSS, and what a page says before any script has run. Run on servers, too |
| `src/choice.ts` | what an animation can become by itself, and the report |
| `src/compiled.ts` | whether the animations of a page can be compiled, for which player, and the cache |
| `src/scripts.ts` | what the scripts of a page may do to its animations, and which players they bring |
| `src/pages.ts` | decides for a page (`mark`), writes into it (`fill`), and what an import exports |
| `src/styles.ts` | the styles that are the same for all animations |
| `src/early.ts` | the head start of `priority` |
| `src/element.ts` | `<bloddie-player>` with a picture in it, in browsers |
| `src/vite.ts` | imports in Vite, for Vite and Astro |

`build.ts` makes `dist/`, next to `precompile.wasm` and the players of [packages/tiny](../tiny). `packages/release/build.ts` puts that into the package once, for all adapters; `adapter.ts` writes their types.

What an adapter adds is a `Page`: how to find a file, how to add one to the output, the code of a page's scripts, and which URLs the files of
the player have got. It also has to bring `bloddie/element` into pages where `needsElement` says so. A compiled animation brings its player by itself. For compiled imports it calls `choices.settle()` when all modules are known, and only then says where
the files of their player are.
