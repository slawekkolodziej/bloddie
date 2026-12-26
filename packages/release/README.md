# @bloddie/release

`pnpm release` in the root builds everything, packs `bloddie` as npm gets it, and tries that file in projects outside of here. It publishes nothing.

- `build.ts` puts the plugins into the package of the player.
- `pack.ts` writes `dist/bloddie-VERSION.tgz`. Its README is [the one of the repository](../../README.md): there is no other. Pictures in it go into the package and get URLs of
  jsDelivr, which serves what npm has, and links go to the repository. Without a `repository` in `packages/player/package.json` they are left out.
- `test.ts` installs that file with npm and pnpm, builds a page with each tool, and looks at it in a browser. It also runs the examples of the README.

To publish: raise the version in `packages/player/package.json` and in the README, take out `private`, name the `repository`, and run `pnpm release`.
