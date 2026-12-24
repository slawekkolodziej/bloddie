# The test corpus

`corpus/` is git-ignored. `scripts/fetch-corpus.sh` fills it; only the list of files is committed.

| Folder | What | Use it for |
|---|---|---|
| `real/<category>/` | 2,717 animations found in use: live sites, published apps, icon and emoji sets | deciding what goes in the core |
| `suites/` | 251 files from the tests and demos of other players | finding bugs |
| `lottiefiles/`, `skottie/` | feature tests, some with After Effects frames | correctness |
| `android/`, `web/` | lottie-android's snapshot tests, lottie-web's demos | continuity with older numbers |

No two files in `real` and `suites` have the same structure, also compared with the older folders: a copy
in other colors or another size counts as a duplicate.

## The list

`scripts/corpus.tsv` has one row per file: `path`, `url` (pinned to a commit or package version; live sites
cannot be pinned), `member` (the file inside a package), `sha256`, `kind` (`real`, `suite`, or `image` for a
picture an animation names), `category`, `exporter`, `platform`, `licence`, `pick` and `holdout`.

- **`pick`** is `broad` for files chosen without looking at what is in them. `targeted` files were chosen *for*
  a feature, a format or an exporter, so leave them out of any statement about how common something is.
  `text`, `images`, `exporters` and `dotlottie` hold only such files.
- **`holdout`** marks a quarter of the real files of each category, picked by hash. Never tune against them or
  look at them one by one. Check them now and then: when they do clearly worse than the rest, we have overfitted.
- **`category`** comes from the file name, folder and origin, by keyword. It is right often enough for totals,
  not for a single file. `website` is everything downloaded from a live page, whatever it shows.
- **`exporter`** comes from `meta.g`, layer names and property indices. `bodymovin-5` is anything with
  Bodymovin's property indices and no other label. `unlabelled-5` has neither: optimized, handwritten or generated.
- **`licence`** is what the repository or package declares, which need not cover the animation. Empty means unknown.

**Files without a clear licence, two thirds of them, are for local testing only.** Don't commit, publish, upload
or put any corpus file in a demo or report that leaves the machine.

## Fetching

`scripts/fetch-corpus-wild.sh` handles the list and can be run alone. It downloads what is missing, checks every
hash, and warns about files that are gone or have changed instead of failing. Live sites change, so expect a
few more warnings each month; delete such rows rather than updating the hash. Packages are never installed or
unpacked, only read.

## Where the files come from

- **Live sites** (470 files, 186 sites): one request for the home page of a random sample of the Tranco list,
  within robots.txt, then at most five animations named in its HTML. Of 15,345 pages that answered, 682 (4.4%)
  mention Lottie. This is the only part that is close to a random sample of the web.
- **GitHub** (2,380): code search over size ranges, folders and names; at most four files per repository. For
  1,800 repositories the whole file list was read, because the search skips files over 384 KB.
- **npm** (114) and **Noto animated emoji** (4): at most 20 per icon or emoji set, 12 for other packages.

## What it says

Share of `broad` files that need each on-demand module, in percent. `core` needs none of them. A file can
need several.

| category | files | core only | shapes | fx | text | zip | any but zip |
|---|---:|---:|---:|---:|---:|---:|---:|
| website | 470 | 51 | 9 | 20 | 17 | 24 | 34 |
| illustration-web | 250 | 82 | 6 | 8 | 5 | 1 | 18 |
| marketing | 160 | 82 | 7 | 9 | 6 | 0 | 18 |
| illustration-app | 250 | 80 | 9 | 8 | 6 | 1 | 20 |
| onboarding | 140 | 77 | 6 | 10 | 8 | 0 | 23 |
| loader | 200 | 92 | 3 | 4 | 2 | 0 | 8 |
| status | 180 | 86 | 4 | 6 | 4 | 1 | 13 |
| icon | 220 | 92 | 2 | 2 | 4 | 1 | 7 |
| game | 160 | 91 | 5 | 3 | 1 | 0 | 9 |
| dataviz | 120 | 92 | 2 | 3 | 2 | 0 | 8 |
| logo | 100 | 87 | 4 | 7 | 5 | 0 | 13 |
| sticker | 140 | 76 | 8 | 4 | 0 | 14 | 12 |
| **mean of categories** | 2390 | 82 | 6 | 7 | 5 | 3 | 15 |
| website, each site counted once | 186 sites | 55 | 10 | 20 | 15 | 22 | 32 |
| website, sites with at least one such file | 186 sites | 64 | 14 | 30 | 22 | 23 | 45 |
| hold-out | 597 | 79 | 6 | 9 | 6 | 7 | 17 |
| old sample | 238 | 73 | 14 | 9 | 6 | 4 | 24 |

`shapes` is boolean merges, pucker, zigzag, twist, offset and mask expansion; `fx` effects, styles, mask feather
and the uncommon blend modes; `text` any text layer; `zip` dotLottie and `.tgs`. The old sample is
`android/lottiefiles` and `web`.

- **Live sites are heavier than everything else.** Half of their files, and about as many when each site counts
  once, need more than the core; elsewhere it is about one in seven. Icons and loaders rarely need anything.
- **Text and effects were underrated** by the old sample, dotLottie most of all: 24% against 4%.
- **Booleans were overrated**: 5% on average and 9% on sites, against 13%.
- **Pucker, zigzag, twist and offset exist**, but in under 1% of files (2% on sites, all of them offset).
- On sites, 75 of the 95 files that need `fx` need nothing beyond drop shadow, blur and fill, and 80 of the
  81 with text bring their own glyphs.
- **Images matter**: 40% of the files on sites have them, against 4% in the old sample.

## How far to trust it

- The site numbers rest on 186 sites, so read 20% as "14 to 26%". They cover home pages only, and only animations
  named in the HTML: files that scripts load later are missing, and a third of the sampled domains did not
  answer or refused us.
- The repository numbers lean towards small and unfinished projects, towards file names we searched for,
  and towards JSON under 384 KB.
- Counting every file once says how many *designs* need a feature, not how many page views do.
- Still thin: games, right-to-left and non-Latin text (11 files), dotLottie themes and state machines (30 files), Canva,
  Keyshape, Haiku, Synfig and Rive exports (none to one each), ads behind ad servers,
  anything inside closed apps, and marketplaces, which we left alone on purpose.
