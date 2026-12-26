# The test corpus

`corpus/` is git-ignored. `scripts/fetch-corpus.sh` fills it; only the list of files is committed.

| Folder | What | Use it for |
|---|---|---|
| `real/<category>/` | 9,749 animations found in use: live sites, published apps, icon and emoji sets | deciding what goes in the core |
| `suites/` | 251 files from the tests and demos of other players | finding bugs |
| `lottiefiles/`, `skottie/` | feature tests, some with After Effects frames | correctness |
| `android/`, `web/` | lottie-android's snapshot tests, lottie-web's demos | continuity with older numbers |

No two files in `real` and `suites` have the same structure, also compared with the older folders: a copy
in other colors or another size counts as a duplicate.

## The list

`scripts/corpus.tsv` has one row per file: `path`, `url` (pinned to a commit or package version; live sites
cannot be pinned), `member` (the file inside a package), `sha256`, `kind` (`real`, `suite`, or `image` for a
picture an animation names), `category`, `exporter`, `platform`, `licence`, `pick`, `holdout` and `batch`.

- **`pick`** is `broad` for files chosen without looking at what is in them. `targeted` files were chosen *for*
  a feature, a format or an exporter, so leave them out of any statement about how common something is.
  `text`, `images`, `exporters` and `dotlottie` hold only such files.
- **`holdout`** marks a quarter of the real files of each category, picked by hash. Never tune against them or
  look at them one by one. Check them now and then: when they do clearly worse than the rest, we have overfitted.
- **`category`** comes from the file name, folder and origin, by keyword. It is right often enough for totals,
  not for a single file. `website` is everything downloaded from a live page, whatever it shows.
- **`exporter`** comes from `meta.g`, layer names and property indices. `bodymovin-5` is anything with
  Bodymovin's property indices and no other label. `unlabelled-5` has neither: optimized, handwritten or generated.
- **`batch`** says when a file came: `1` is the first round, higher numbers came later. A new batch is an exam, since
  nobody has seen its files. `blood test`, `pnpm visual` and `--quick` only use batch 1, so they stay as fast as they
  were; `pnpm visual --batch 2 --all` compares a later one.
- **`platform`** `web` is a page of a popular site, `web-crawl` a page from anywhere on the web.
- **`licence`** is what the repository or package declares, which need not cover the animation. Empty means unknown.

**Files without a clear licence, three quarters of them, are for local testing only.** Don't commit, publish, upload
or put any corpus file in a demo or report that leaves the machine.

## Fetching

`scripts/fetch-corpus-wild.sh` handles the list and can be run alone. It downloads what is missing, checks every
hash, and warns about files that are gone or have changed instead of failing. Live sites change, so expect a
few more warnings each month; delete such rows rather than updating the hash. Packages are never installed or
unpacked, only read.

## Where the files come from

- **Popular sites** (1,434 files, 572 sites): pages of a random sample of the Tranco list, within robots.txt, at most five
  animations per site. The first round (470 files) read home pages and what their HTML names. The later ones took other
  domains, and also inner pages and what scripts load. 9,000 of these domains are from Arabic-speaking countries, Iran, Israel
  and Pakistan; 6,023 answered.
- **Any site** (2,821 files, 1,792 sites): pages in random archives of Common Crawl, about 23,000 pages each. Only the
  animations were asked for, not the pages. Most of these sites are small.
- **GitHub** (5,476): code search over size ranges, folders and names; at most four files per repository. For
  many repositories the whole file list was read, because the search skips files over 384 KB.
- **Embedded in repositories** (129): files on `lottie.host` and LottieFiles' asset hosts, at the URL that stands in the code.
- **npm** and **pub.dev** (120) and **Noto animated emoji** (20): at most 20 per icon or emoji set, 12 for other packages.

LottieFiles' own site is left out: its terms forbid automatic downloads. GitLab and Codeberg are out because their
robots.txt closes the paths we would need, and the large datasets on Hugging Face because of their license.

## What it says

Share of `broad` files that need each on-demand module, in percent. `core` needs none of them. A file can
need several.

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

`shapes` is boolean merges, pucker, zigzag, twist, offset and mask expansion; `fx` effects, styles, mask feather
and the uncommon blend modes; `text` any text layer; `zip` dotLottie and `.tgs`.

- **Popular sites are heavier than everything else, and later samples say so with the same numbers.** Nearly half
  of their files need more than the core; elsewhere it is about one in seven.
- **The rest of the web looks like the repositories**: 80% of its files need only the core. The sample of popular sites
  describes popular sites, not the web.
- **Text, effects and dotLottie live on popular sites**: 14, 20 and 19% there, against 5, 8 and 6% on any site.
- **Pucker, zigzag, twist and offset exist**, but in under 1% of files (2% on sites, nearly all of them offset).
- **Images matter**: 40% of the files on popular sites have them, 16% on any site, 4% in repositories.

## Exams

Every new batch is run against `main` before anything is fixed for it. *Open* files may be looked at, hold-out files are
only counted. "Pass" is the verdict of `pnpm visual`. All four ran on 2026-12-26 with the engine of `09998eb` and the judges
that also draw at 4 times the size.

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

- **No overfitting to see.** Files that nobody had seen pass as often as those we worked with, from sites and from repositories.
  With the older judges popular sites had seemed 3 points worse.
- `targeted` files do worse because they were chosen for what is rare. Many can only be read by Skottie.
- **Nothing trapped or hung** in the shipped wasm. Natively one hold-out file ran into the limit of 8 GB: our command line tool
  unpacks all images at full size, which the player does not do.
- **Memory of the shipped wasm** at 1000 px, over all files and the older folders: more than 100 MB for 19 of 8,278 open files and
  4 of 2,431 hold-out files, at most 271 MB. It is images each time. Files made for the purpose need much more.
- **The build-time compiler** turns 96.2% of batch 2 into one file, 94.5% of batch 3 and 96.0% of batch 4, against 93.7% of
  batch 1 and the older folders. The first two ran with the engine of `01d4a5a`. It never crashed. Three files of batch 4, sheet music of 13,000 frames, take it minutes before it refuses them.
- About 430 new files use an effect, a blend mode or a field that no file of batch 1 has. Most are controls for expressions, which
  draw nothing.

## How far to trust it

- The shares of popular sites rest on 572 sites, so read 20% as "17 to 23%". A third of the sampled domains did not
  answer or refused us.
- Common Crawl has few pages of each site and leaves out those that close themselves to it. It keeps the HTML, not what
  scripts load, so animations named only in scripts are missing there. On popular sites that hid few: 32 of 1,094 pages
  built by scripts load a Lottie file that their HTML does not mention, and 11 have one inside a bundle.
- The repository numbers lean towards small and unfinished projects, towards file names we searched for,
  and towards JSON under 384 KB.
- Counting every file once says how many *designs* need a feature, not how many page views do.
- Still thin: right-to-left text (4 files, for all the pages read for it; sites there probably draw their words as
  shapes or images), cameras (4), exports of Canva, Haiku and Rive, ads behind ad servers, anything inside closed apps, and
  marketplaces, which we left alone on purpose. Non-Latin text (71), state machines (49) and sound (27) are covered a little.
