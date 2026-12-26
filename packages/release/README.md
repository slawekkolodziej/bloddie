# @bloddie/release

`pnpm release` in the root builds everything, packs `bloddie` as npm gets it, and tests this file in projects outside of the repository. It publishes nothing.

- `build.ts` puts the plugins into the package of the player.
- `pack.ts` writes `dist/bloddie-VERSION.tgz`. Its README is [the one of the repository](../../README.md). There is no other. The pictures in it go into the package and get URLs of jsDelivr, which
  serves the files of npm packages. The links go to the repository. If `packages/player/package.json` has no `repository`, `pack.ts` removes the links.
- `test.ts` installs the file with npm and pnpm, builds a page with each tool, and checks it in a browser. It also runs examples from the READMEs.

## Publish a version

1. Raise the version in `packages/player/package.json` and in the README.
2. Remove `private` and add the `repository` in `packages/player/package.json`.
3. Run `pnpm release`.
