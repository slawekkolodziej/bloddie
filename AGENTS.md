# Bloddie

A Lottie player: Blood engine in WebAssembly, on one worker, drawing to OffscreenCanvas.
Priority one is speed and near-zero page-load cost; features come second, neither is optional.

- [docs/architecture.md](docs/architecture.md): how it fits together, performance rules, size budget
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
an LLVM with a wasm target. Run commands through mise (`mise exec -- pnpm test`) or an activated shell.

## Commands

```sh
blood test              # inner loop; only affected tests run
blood check && blood lint
blood bench -k NAME     # hot-path numbers
pnpm build              # wasm + TypeScript into packages/player/dist
pnpm test               # browser tests
```

## Blood conventions

- Always write `pub` or `priv`; bare items are currently public by accident.
- Tests go in a sibling `*_tests.blood`, titled as the behaviour they prove.
- Float literals need a decimal point (`1.0`). Hot integer code uses `@overflow(wrap)`.
- Engine packages have `caps: []`. Only `blood/engine` has `ffi`. No `std.Unsafe`.
- Don't use `std.json` in anything `engine` reaches (33 KB of float tables).
- Input files are untrusted: bad JSON must give an error or a skipped feature, never a trap, and
  sizes and recursion are bounded.
- Per-frame code doesn't allocate once warm.

## Parallel work

Give each agent that needs its own checkout a fast copy (`fast-copy-generic create feat/NAME`, lands in
`../bloddie.copies/feat/NAME`), not a git worktree. Copies are independent repositories: integrate with
`git fetch ../bloddie.copies/feat/NAME feat/NAME && git merge FETCH_HEAD`.

## Keep it small

Every byte of `engine.wasm` ships to every visitor. Before adding code, check that real animations
need it (`corpus/android/lottiefiles` and `corpus/web` are real files; `corpus/skottie` and
`corpus/lottiefiles` are feature tests). Prefer reusing a mechanism we already have over a second one:
one general path plus a fast path only where a measurement demands it. No speculative options, caches,
limits or API. A feature that rare files use must cost little or stay out of the default build.
