# @bloddie/release

`pnpm release` in the root builds everything, packs `bloddie` as npm gets it, and tests this file in projects outside of the repository. It publishes nothing.

- `build.ts` puts the plugins into the package of the player.
- `pack.ts` writes `dist/bloddie-VERSION.tgz`. Its README is [the one of the repository](../../README.md). There is no other. Its pictures and links go to the repository.
  `packages/player/.npmignore` says what stays out of the package.
- `test.ts` installs the file with npm and pnpm, builds a page with each tool, and checks it in a browser. It also runs examples from the READMEs.

## Publish a version

1. Raise the version in `packages/player/package.json` and in the README.
2. Run `pnpm release`.
3. Run `npm publish packages/release/dist/bloddie-VERSION.tgz`. Always publish this file: `packages/player` itself is `private`, so npm refuses it.
