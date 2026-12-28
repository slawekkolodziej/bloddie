# Bloddie

A Lottie player: Blood engine in WebAssembly, on one worker, drawing to OffscreenCanvas.
Priority one is speed and near-zero page-load cost; features come second, neither is optional.

- [docs/architecture.md](docs/architecture.md): how it fits together, performance rules, size budget
- [docs/expressions.md](docs/expressions.md): After Effects expressions, and where they differ from lottie-web
- [docs/compiled-files.md](docs/compiled-files.md): what the build makes of an animation. Change it with `blood/flat/write.blood`.
- [docs/abi.md](docs/abi.md): the wasm interface. Change it in the same commit as `blood/engine`.

## Language rule

**Everything is written in Blood.** No Rust, C, C++, Zig or AssemblyScript, not even for tools.
TypeScript is allowed only where the browser API needs it: `packages/` (main thread, worker,
custom element) and the browser test harness. Logic that could live in Blood does: playback timing,
fit math and dotLottie unzipping are in the engine, not in TS.

Blood is new (pre-alpha, changes weekly), so don't guess syntax. `blood guide [topic]` is offline;
`blood map --sig 'std.f32.*'` and `blood show NAME` answer signature questions. The compiler version
is pinned in `workspace.blood`.

## Setup

`blood` installs to `~/.blood` with its official installer; `mise install` provides node, pnpm and
an LLVM with a wasm target. `blood pkg fetch` once per machine gets what the workspace depends on. Run commands through mise (`mise exec -- pnpm test`) or an activated shell.

## Commands

```sh
blood test              # inner loop; only affected tests run
blood check && blood lint
blood bench -k NAME     # hot-path numbers
pnpm build              # wasm + TypeScript + components (packages/components) into packages/player/dist
pnpm build:plugins      # packages/core and the plugins for Vite, Rspack, webpack, Rsbuild, esbuild, Bun and Astro into packages/player/dist/plugins, after pnpm build; pnpm --filter @bloddie/core test holds all of them to the same
pnpm release            # builds all, packs `bloddie` as npm gets it, and tests that file in projects outside of here (packages/release)
pnpm test               # browser tests
pnpm visual [FILTER]    # corpus files against lottie-web, Skottie and After Effects (packages/visual); --quick for 210
pnpm browser            # all files of the corpus in a grid, next to other players (packages/browser). `scripts/fetch-corpus.sh --sample 200` downloads some
node scripts/check-links.ts # links and headings between the Markdown files, and from code to them
pnpm bench              # frame cost and page load next to other players
```

## Blood conventions

- Always write `pub` or `priv`; bare items are currently public by accident.
- Tests go in a sibling `*_tests.blood`, titled as the behaviour they prove.
- Float literals need a decimal point (`1.0`). Hot integer code uses `@overflow(wrap)`.
- Engine packages have `caps: []`. Only what JavaScript calls (`blood/engine`, `precompile`, `tiny`, `reel`, `rive_compile`) has `ffi`. No `std.Unsafe`.
- Don't use `std.json` in anything `engine` reaches (33 KB of float tables).
- Input files are untrusted: bad JSON must give an error or a skipped feature, never a trap, and
  sizes and recursion are bounded.
- Per-frame code doesn't allocate once warm.

## How we write docs

This also applies to the texts that our tools print. Readers are web developers, and most aren't native speakers.

- Write "you" and the imperative. Say who does what. One idea per sentence, mostly under 20 words, common words.
- First the task and an example, then options in a table, then exceptions as a list. Headings say what one can do.
- Say first what happens by itself. Then: "To force ...".
- Explain a term once, then always use the same word: CSS, compiled, engine, still.
- Inner workings, measurements and reasons go into `docs/`. No jokes, no marketing, no "simply" or "just".
- Before: "Whoever knows that no script needs it asks for CSS in the import, and gets it even if it is large or plays only once."
- After: "The build chooses CSS by itself where it fits. To force CSS, add `render=css`. You then get it even if the file is large or plays only once."

## Parallel work

Give each agent that needs its own checkout a fast copy (`fast-copy-generic create feat/NAME`, lands in
`../bloddie.copies/feat/NAME`), not a git worktree. Copies are independent repositories: integrate with
`git fetch ../bloddie.copies/feat/NAME feat/NAME && git merge FETCH_HEAD`.

## Keep it small

The engine supports everything Lottie can do. What varies is when the code is downloaded: a small core
that every page loads, and wasm modules fetched on demand by files that need them (booleans and rare
modifiers, effects and styles, text, archives). They are split from one build with `wasm-split`.

- The corpus is a sample, not the spec: use it to decide what goes in the core, never to drop a feature.
- Keep on-demand code behind a few `@inline(never)` entry points, so none of it is inlined into the core.
- One mechanism, reused, instead of a second one: a fast path only where a measurement demands it.
- No speculative options, caches, limits or API.
