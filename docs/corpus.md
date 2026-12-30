# The test corpus

These are 10,000 Lottie files and 5,000 Rive files that we test with. They are not in the repository, because most of them have no clear licence. The repository has two lists of links, and a script that
downloads the files into `corpus/`. Git ignores that folder.

```sh
scripts/fetch-corpus.sh --sample 200    # 200 files of each list, to have a look
scripts/fetch-corpus.sh                 # all, about 6 GB and 10 minutes
pnpm browser                            # shows them, next to other players
```

You find more about the script [below](#download-the-files), and about `pnpm browser` in [packages/browser](../packages/browser).

| Folder | What | Use it for |
|---|---|---|
| `real/<category>/` | 9,748 animations found in use: live sites, published apps, icon and emoji sets | deciding what goes in the core |
| `suites/` | 251 files from the tests and demos of other players | finding bugs |
| `lottiefiles/`, `skottie/` | feature tests, some with After Effects frames | correctness |
| `android/`, `web/` | lottie-android's snapshot tests, lottie-web's demos | comparing with older numbers |
| `rive/` | 5,015 `.riv` files from repositories | everything about Rive |

No two files in `real` and `suites` have the same structure. They also differ from the files in the older folders. A copy in other colors or another size counts as a
duplicate.

## The lists

`scripts/corpus.tsv` has one row per Lottie file: `path`, `url` (pinned to a commit or package version; live sites can't be pinned), `member` (the file inside a package),
`sha256`, `kind` (`real`, `suite`, or `image` for a picture that an animation uses), `category`, `exporter`, `platform`, `licence`, `pick`, `holdout` and `batch`.

- **`pick`** is `broad` for files that were chosen without looking at their content. `targeted` files were chosen *for* a feature, a format or an exporter. So leave them out
  of any statement about how common something is. `text`, `images`, `exporters` and `dotlottie` only have targeted files.
- **`holdout`** marks a quarter of the real files of each category, picked by hash. Never tune against them, and don't look at them one by one. Check them now and then. If they
  do clearly worse than the rest, we have overfitted.
- **`category`** comes from keywords in the file name, folder and origin. It is right often enough for totals, but not for a single file. `website` is everything downloaded from
  a live page, no matter what it shows.
- **`exporter`** comes from `meta.g`, layer names and property indices. `bodymovin-5` is any file with Bodymovin's property indices and no other label. `unlabelled-5` has neither.
  Such a file was optimized, written by hand or generated.
- **`batch`** says when a file was added. `1` is the first round, higher numbers came later. A new batch is an exam, because nobody has seen its files. `blood test`, `pnpm visual` and
  `--quick` only use batch 1, so they stay as fast as they were. `pnpm visual --batch 2 --all` compares a later batch.
- **`platform`:** `web` is a page of a popular site, `web-crawl` a page from anywhere on the web.
- **`licence`** is what the repository or package declares. It may not cover the animation. Empty means unknown.

`scripts/rive-corpus.tsv` has one row per Rive file: `path`, `url` (pinned to a commit), `sha256`, `licence`, `bytes`, `copies` (how many repositories have the same file) and `holdout`.
The columns mean the same as above.

**Three quarters of the Lottie files and two thirds of the Rive files have no clear licence. They are for local testing only.** Don't commit, publish or upload any corpus file. Don't use one in a demo or report that leaves your
computer.

## Download the files

`scripts/fetch-corpus.sh` downloads what is missing, and checks the hash of every file. You can stop it and run it again at any time.

| Command | What it does |
|---|---|
| `scripts/fetch-corpus.sh` | Downloads everything |
| `scripts/fetch-corpus.sh lottie` | Downloads only the Lottie files. Use `rive` for the others |
| `scripts/fetch-corpus.sh --sample 200` | Downloads 200 files of each list. You always get the same ones |
| `scripts/fetch-corpus.sh --prune` | Takes dead links out of the lists |

**Some links die.** Live sites change, so expect a few more each month. The script warns you, leaves the file out and goes on. At the end it says how many links are dead, and which command removes them:

- A file is dead if the server says that it is gone, or if its content has changed. `--prune` removes these rows from the lists. It also removes the pictures of a removed animation. Commit the result.
- If a server doesn't answer, the file stays in the list. Run the script again later.
- Don't update the hash of a changed file. Nobody has looked at the new one.

On 27 December 2026, we downloaded all 15,000 files. Two animations were gone, one of each format. One site had changed the 26 pictures of its three animations. Nine files didn't arrive that day.

Packages are only read, never installed or unpacked.

## Where the Lottie files come from

- **Popular sites** (1,434 files, 572 sites): pages of a random sample of the Tranco list. We followed robots.txt and took at most five animations per site. The first round (470 files) read
  home pages and what their HTML names. Later rounds took other domains, and also read inner pages and what scripts load. 9,000 of these domains are from Arabic-speaking countries, Iran,
  Israel and Pakistan; 6,023 answered.
- **Any site** (2,821 files, 1,792 sites): pages in random archives of Common Crawl, about 23,000 pages each. We only requested the animations from the sites, not the pages. Most of these sites
  are small.
- **GitHub** (5,476): code search over size ranges, folders and names, with at most four files per repository. For many repositories we read the whole file list, because the search skips files over
  384 KB.
- **Embedded in repositories** (129): files on `lottie.host` and LottieFiles' asset hosts, at the URL that is in the code.
- **npm** and **pub.dev** (120) and **Noto animated emoji** (20): at most 20 per icon or emoji set, 12 for other packages.

We didn't use:

- LottieFiles' own site, because its terms forbid automatic downloads,
- GitLab and Codeberg, because their robots.txt blocks the paths that we would need,
- the large datasets on Hugging Face, because of their license.

## Where the Rive files come from

All are from public repositories on GitHub. We collected them on 25 and 26 December 2026:

1. We searched the code on GitHub for `.riv` in 16 kinds of files (Dart, TypeScript, Swift, Kotlin, HTML and others), and for the names of Rive's packages and components, such as `useRive` and `RiveAnimation.asset`.
2. We left out forks, and read the list of files of each repository that we found: 3,300 repositories.
3. We downloaded every `.riv` file between 60 bytes and 5 MB. Files with the same content count once. If several repositories have a file, the link leads to one with a licence.
4. We left out 144 files that are only called `.riv`. Most of them are placeholders of Git LFS.

What remains are 5,015 files from 763 repositories. A quarter of them is the holdout, picked by hash. There was no selection by content, so they show what people put into repositories. Rive's own
tests and copies of them are among them. Count by author if a statement should be about real use.

## What it shows

Share of `broad` files that need each on-demand module, in percent. `core only` means that a file needs none of them. A file can need several.

| category | files | core only | shapes | fx | text | zip | any but zip |
|---|---:|---:|---:|---:|---:|---:|---:|
| popular sites | 1434 | 56 | 8 | 20 | 14 | 19 | 32 |
| any site | 2821 | 80 | 4 | 8 | 5 | 6 | 15 |
| embedded in repositories | 105 | 48 | 7 | 9 | 1 | 42 | 15 |
| illustration-web | 568 | 84 | 7 | 8 | 2 | 1 | 16 |
| marketing | 271 | 84 | 6 | 9 | 4 | 0 | 16 |
| illustration-app | 620 | 85 | 7 | 6 | 3 | 0 | 15 |
| onboarding | 437 | 80 | 6 | 9 | 7 | 0 | 20 |
| loader | 557 | 90 | 3 | 4 | 3 | 1 | 10 |
| status | 582 | 89 | 5 | 3 | 3 | 0 | 11 |
| icon | 578 | 92 | 3 | 3 | 2 | 0 | 8 |
| game | 402 | 89 | 4 | 4 | 3 | 1 | 10 |
| dataviz | 199 | 91 | 2 | 4 | 3 | 1 | 8 |
| logo | 139 | 88 | 4 | 6 | 4 | 0 | 12 |
| sticker | 172 | 76 | 9 | 5 | 1 | 13 | 13 |
| popular sites, first round, each site counted once | 186 sites | 55 | 10 | 20 | 15 | 22 | 32 |
| popular sites, home pages of later rounds, same way | 303 sites | 56 | 7 | 19 | 13 | 16 | 34 |
| any site, same way | 1792 sites | 81 | 4 | 7 | 4 | 6 | 14 |
| hold-out | 2216 | 79 | 6 | 10 | 5 | 6 | 18 |

`shapes` is boolean merges, pucker, zigzag, twist, offset and mask expansion. `fx` is effects, styles, mask feather and the uncommon blend modes. `text` is any text layer. `zip` is dotLottie and
`.tgs`.

- **Popular sites have heavier files than all other sources.** Later samples show the same numbers. Nearly half of their files need more than the core. Elsewhere it is about one in seven.
- **The rest of the web looks like the repositories:** 80% of its files only need the core. The sample of popular sites describes popular sites, not the web.
- **Text, effects and dotLottie are common on popular sites:** 14, 20 and 19% there, against 5, 8 and 6% on any site.
- **Pucker, zigzag, twist and offset exist,** but in under 1% of files. On sites it is 2%, nearly all of them offset.
- **Images matter:** 40% of the files on popular sites have them, 16% on any site, 4% in repositories.

## Exams

We run every new batch against `main` before we fix anything for it. You may look at *open* files. Hold-out files are only counted. "Pass" is the verdict of `pnpm visual`. All four exams ran on
2026-12-26 with the engine of `09998eb`, and with the judges that also draw at 4 times the size.

| | batch 1 | batch 2 | batch 3 | batch 4 |
|---|---:|---:|---:|---:|
| open files | 2,290 | 2,888 | 1,544 | 847 |
| pass | 94.8% | 95.5% | 94.5% | 93.7% |
| pass, popular sites | 96.0% | 94.6% | 96.7% | 94.4% |
| pass, any site |  | 94.9% | 95.3% | 96.5% |
| pass, repositories, `broad` | 95.7% | 95.9% | 97.8% | 91.4% |
| pass, `targeted` | 93.1% | 97.1% | 87.1% | 82.1% |
| hold-out files | 678 | 963 | 514 | 276 |
| pass | 95.1% | 96.7% | 92.4% | 94.9% |
| pass, sites | 91.5% | 96.1% | 94.6% | 96.2% |

- **There is no sign of overfitting.** Files that nobody had seen pass as often as the files we worked with, from sites and from repositories. With the older judges, popular sites had seemed 3
  points worse.
- `targeted` files do worse because they were chosen for rare features. Only Skottie can read many of them.
- **Nothing trapped or hung** in the shipped wasm. One hold-out file reached the limit of 8 GB in the native build. Our command line tool unpacks all images at full size, which the player doesn't
  do.
- **Memory of the shipped wasm** at 1000 px, over all files and the older folders: 19 of 8,278 open files and 4 of 2,431 hold-out files take more than 100 MB. The most is 271 MB. The reason is
  always images. Files that are made to use a lot of memory need much more.
- **The build-time compiler** turns 96.2% of batch 2 into one file, 94.5% of batch 3 and 96.0% of batch 4. For batch 1 and the older folders it is 93.7%. The first two ran with the engine of
  `01d4a5a`. It never crashed. Three files of batch 4, sheet music of 13,000 frames, keep it busy for minutes before it refuses them.
- About 430 new files use an effect, a blend mode or a field that no file of batch 1 has. Most are controls for expressions, which draw nothing.

## What a build makes of it

Counted on 2026-12-29: `vite build` for a page with nothing but `<bloddie-player src="..." autoplay loop>`, for each file. The product page quotes this table.

| Files | All | CSS | Compiled | Full engine | Does not work | Without the full engine |
|---|---:|---:|---:|---:|---:|---:|
| Lottie | 8,845 | 2,582 | 6,079 | 184 | – | 8,661 (97.9%) |
| Of these, from websites | 4,238 | 1,118 | 3,021 | 99 | – | 4,139 (97.7%) |
| Rive | 5,015 | 280 | 3,261 | – | 1,474 | 3,541 (70.6%) |

- **Lottie:** all `.json` and `.lottie` files with `pick` = `broad`. The list has 8,885 of those, but 23 stickers of Telegram and 8 packed folders are left out because the plugins don't read them.
  A few others can't be downloaded any more. The 863 `targeted` files are left out too: we chose them for rare features, so they would say nothing about files in real use.
- **Rive:** all files of `rive-corpus.tsv`. There was no selection by content.
- Holdout files are only counted.
- One file left the holdout: somebody opened `hal-c2-ljos-ui-audio_formats` by accident on 2026-12-29. Whoever opens one marks it as open.
- Why Lottie files need the full engine: most often an image or a font is missing, or the file has a rare effect. In about 25 files the build saw a difference.
- Why Rive files don't work: the most common reason is scripts, in more than a third of them. Only Rive's own player can run those. Data binding and layouts come next.
- A build compares its result with the original at up to 100 moments. So a file can be in the column *Compiled* and still look different somewhere in between.
- A build gave up on a file after 60 seconds then. Now it waits ten minutes. With 16 builds at a time, that happened once.

To count again: `node packages/browser/scripts/count.ts`, then `pnpm animations count count-rive lab` in `packages/site`.

## How far to trust it

- The shares of popular sites come from 572 sites. So read 20% as "17 to 23%". A third of the sampled domains didn't answer or refused us.
- Common Crawl has few pages of each site, and none of the sites that block it. It keeps the HTML, not what scripts load. So animations that only scripts name are missing there. On popular
  sites, that was a small part: 32 of 1,094 pages built by scripts load a Lottie file that their HTML doesn't mention, and 11 have one inside a bundle.
- The files from repositories have more small and unfinished projects, more of the file names we searched for, and more JSON under 384 KB than there really are.
- Every file counts once. So the numbers say how many *designs* need a feature, not how many page views do.
- We still have few files with right-to-left text: 4, for all the pages we read for it. Sites there probably draw their words as shapes or images. We also have few files with cameras (4), few
  exports of Canva, Haiku and Rive, few ads from ad servers, and little from inside closed apps. We left out marketplaces on purpose. Non-Latin text (71), state machines (49) and sound (27) are
  covered a little.
