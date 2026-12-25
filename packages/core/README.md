# @bloddie/core

What the adapters for all build tools share. It is bundled into each of them and not published. `test/` holds all of them to the same:
`pnpm test` builds the pages of `test/cases.ts` with Vite, Rspack, webpack (with html-webpack-plugin and with HTML entries), Rsbuild and Astro, and
looks at them, built and in development, in three browsers. `ONLY=vite,astro` leaves out the others. A new feature gets a page there first.

| | |
|---|---|
| `src/attributes.ts` | the tag in HTML, and which frame shows first |
| `src/choice.ts` | CSS or the engine, the cache, the report |
| `src/pages.ts` | writes animations into HTML, and what an import exports |
| `src/early.ts` | the head start of `priority` |
| `src/vite.ts` | imports in Vite, for Astro and later for `@bloddie/vite` |

What an adapter adds is a `Page`: how to find a file, how to add one to the output, the code of a page's scripts, and which URLs the files of
the player have got.

## Until `@bloddie/vite` uses it

`packages/vite/src/plugin.ts` still has its own copy of the first four. A change there has to be made here, too. `prepare.ts`, `convert.ts`, `elements.ts`,
`markup.ts`, `scripts.ts` and `element.ts` are imported from there and not copied. What differs:

| | `plugin.ts` | here |
|---|---|---|
| `priority`, `<ClientRouter />` | the script always runs | only if there is no `bloddieEarly` yet (`early.ts`) |
| Our own modules in a page's scripts | `markup()` and `?bloddie` imports count as a mention of `bloddie-player`, so tags on that page stay with the engine | skipped (`QUERY`, `dist/`) |
| Styles of pictures | always in the page | not if `Page.styled` |

With the extraction, `plugin.ts` keeps: its `Page` (`find`, `emitFile`, `part` by content), `codeOf` from `scripts.ts`, and the two hooks. `imports()` in `vite.ts`
replaces its `resolveId` and `load`. The six files above move here, with `build.ts` for `element.js`.
