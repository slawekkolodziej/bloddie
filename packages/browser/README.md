# Corpus browser

This package is for development only. It shows all files of [the test corpus](../../docs/corpus.md) in a grid, and one to four players side by side. Nothing here ships.

```sh
scripts/fetch-corpus.sh --sample 200    # or without --sample for all files, about 6 GB
pnpm build && pnpm build:plugins        # the player that you want to look at
pnpm browser                            # http://localhost:8080
```

Without any download you still see our own animations from `packages/visual/made`. To use another port, set `PORT`.

**The files are the work of other people, and most have no clear licence. Don't put this on the web.**

## Players

| | Lottie | Rive |
|---|---|---|
| Bloddie engine: plays the file as it is | yes | yes |
| Bloddie build: what the plugin or `optimize()` makes of it | yes, also as CSS, raster or 2D canvas | yes |
| lottie-web, as SVG and as canvas | yes | |
| dotlottie-web (ThorVG) | yes | |
| Skottie | yes | |
| Rive's own player, with canvas and with WebGL2 | | yes |

- If you choose a player for only one format, the grid shows only that format.
- Open a file and press **Compare** to add another player. All of them show the same frame.
- If a state machine plays a Rive file, there are no frames to choose. Each player goes by its own clock, and gets the same pointer, clicks and inputs. Press `r` to start all of them again.
- The page draws the states and transitions of a state machine, and lists its inputs and all that happens. A Rive machine can have several layers that run at the same time. Choose the one that you want to see.
- In a `.lottie` file you can jump to any state. In a Rive file you can't: choose a transition from the state that it is in.
- You can't set the values of Rive's data binding here yet, only inputs.
- To find Rive files that Bloddie doesn't play yet, choose the tag `not in bloddie`. The page of the file says why.

After you have built Bloddie again, reload the page. After the corpus has changed, start `pnpm browser` again.

## For agents

- Everything on the screen is in the URL. `?file=PATH&players=engine,lottie-svg&frame=40` is one file. `?format=rive&has=text,bones&sort=shuffle&seed=7` is a list. `client/state.ts` has all names.
- `&machine=ID&state=NAME&inputs=name:value,other:value` is a `.lottie` file with its state machine in that state. `&machine=off` is one without. For a `.riv` file there is only `inputs`. Inputs are only there if they differ from the file's.
- Marks and notes about files are in `data/state/marks.json` and at `/api/marks`: `verdict` (`wrong`, `slow` or `nice`), a note, and which players and frame were on the screen.
- **Holdout files are the exam. Never look at them.** The server answers 403 for them, and the list leaves them out. A browser that a program drives doesn't get the switch for them.
  Leave `/exam/`, which is where the switch leads, and `marks-holdout.json` alone.

## Tests

`pnpm --filter @bloddie/browser test` runs in Chromium, Firefox and WebKit at 360 and 1440 px. It needs the whole corpus and `pnpm --filter @bloddie/browser index`, so it doesn't run in CI.

## How it works

- `scripts/index.ts` writes `data/index/files.json` with what the page searches and sorts by. Tags are `kind` or `kind:detail`. They come from `server/features.ts` for Lottie and from `server/rive.ts` for Rive.
- `server/main.ts` is Node without a framework. It serves files only if they are in the corpus, and never holdout files outside of `/exam/`.
- `client/players.ts` puts all players behind one interface, and downloads each when somebody first chooses it. One player plays by its own clock. Several are told every frame.
- **State machines:** `client/machine.ts` reads those of `.lottie` files, and `server/rive.ts` those of `.riv` files, with each layer as a machine of its own. `chart.ts` draws them, and `inspector.ts` has the rest of that section. Bloddie and dotlottie-web can play them next to each other, with the same inputs and pointer.
  The page says when they are in different states. No player can go to a state by itself, so a jump opens a copy of the file whose machine starts there. No page is opened that a machine asks for. The log has the address.
- **Bloddie build:** for Lottie, the server runs a real Vite build with Bloddie's plugin (`server/builder.ts`). For Rive it calls `optimize()`, which makes the same. Up to four run at a time in processes of their own, for 90 seconds at most.
  Results stay in `data/state/built`, up to 1.5 GB. What nobody has looked at for longest goes first.

## Files from strangers

- Expressions are scripts, and lottie-web runs them. So it lives in a frame without an origin, whose policy allows no connection at all. It gets the animation in a message. All other players have interpreters of their own.
- No page can load anything from elsewhere. So fonts and images that a file names on the web are missing in all players.
- The server only listens on your own machine. To reach it from elsewhere, set `HOST`, and make sure that only you can.
