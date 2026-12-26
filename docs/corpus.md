# The test corpus

`corpus/` is git-ignored. `scripts/fetch-corpus.sh` fills it; only the list of files is committed.

| Folder | What | Use it for |
|---|---|---|
| `real/<category>/` | 6,568 animations found in use: live sites, published apps, icon and emoji sets | deciding what goes in the core |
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

**Files without a clear licence, 7 in 10, are for local testing only.** Don't commit, publish, upload
or put any corpus file in a demo or report that leaves the machine.

## Fetching

`scripts/fetch-corpus-wild.sh` handles the list and can be run alone. It downloads what is missing, checks every
hash, and warns about files that are gone or have changed instead of failing. Live sites change, so expect a
few more warnings each month; delete such rows rather than updating the hash. Packages are never installed or
unpacked, only read.

## Where the files come from

- **Popular sites** (943 files, 377 sites): pages of a random sample of the Tranco list, within robots.txt, at most five
  animations per site. The first round (470 files) read home pages and what their HTML names. The second took other
  domains, and also inner pages and what scripts load.
- **Any site** (1,064 files, 675 sites): pages in random archives of Common Crawl, about 23,000 pages each. Only the
  animations were asked for, not the pages. Most of these sites are small.
- **GitHub** (4,678): code search over size ranges, folders and names; at most four files per repository. For
  many repositories the whole file list was read, because the search skips files over 384 KB.
- **npm** (114) and **Noto animated emoji** (20): at most 20 per icon or emoji set, 12 for other packages.

LottieFiles' own site is left out: its terms forbid automatic downloads. GitLab and Codeberg are out because their
robots.txt closes the paths we would need, and the large datasets on Hugging Face because of their license.

## What it says

Share of `broad` files that need each on-demand module, in percent. `core` needs none of them. A file can
need several.

| category | files | core only | shapes | fx | text | zip | any but zip |
|---|---:|---:|---:|---:|---:|---:|---:|
| popular sites | 943 | 55 | 8 | 20 | 15 | 20 | 32 |
| any site | 1064 | 80 | 4 | 8 | 4 | 7 | 13 |
| illustration-web | 533 | 83 | 7 | 8 | 3 | 1 | 17 |
| marketing | 241 | 83 | 6 | 10 | 5 | 0 | 17 |
| illustration-app | 585 | 85 | 7 | 7 | 3 | 1 | 15 |
| onboarding | 412 | 80 | 6 | 9 | 7 | 0 | 20 |
| loader | 532 | 89 | 3 | 5 | 3 | 1 | 10 |
| status | 557 | 89 | 5 | 4 | 3 | 0 | 11 |
| icon | 543 | 92 | 4 | 3 | 1 | 0 | 8 |
| game | 342 | 90 | 4 | 3 | 3 | 1 | 9 |
| dataviz | 177 | 93 | 2 | 3 | 2 | 1 | 6 |
| logo | 109 | 88 | 4 | 6 | 5 | 0 | 12 |
| sticker | 157 | 77 | 8 | 4 | 0 | 12 | 12 |
| popular sites, first round, each site counted once | 186 sites | 55 | 10 | 20 | 15 | 22 | 32 |
| popular sites, second round, home pages, same way | 147 sites | 55 | 7 | 20 | 13 | 19 | 34 |
| any site, same way | 675 sites | 82 | 3 | 7 | 3 | 7 | 12 |
| hold-out | 1548 | 80 | 6 | 8 | 5 | 5 | 16 |

`shapes` is boolean merges, pucker, zigzag, twist, offset and mask expansion; `fx` effects, styles, mask feather
and the uncommon blend modes; `text` any text layer; `zip` dotLottie and `.tgs`.

- **Popular sites are heavier than everything else, and a second sample says so with the same numbers.** Nearly half
  of their files need more than the core; elsewhere it is about one in seven.
- **The rest of the web looks like the repositories**: 80% of its files need only the core. The sample of popular sites
  describes popular sites, not the web.
- **Text, effects and dotLottie live on popular sites**: 15, 20 and 20% there, against 4, 8 and 7% on any site.
- **Pucker, zigzag, twist and offset exist**, but in under 1% of files (2% on sites, nearly all of them offset).
- **Images matter**: 40% of the files on popular sites have them, 15% on any site, 3% in repositories.

## Exams

Every new batch is run against `main` before anything is fixed for it. *Open* files may be looked at, hold-out files are
only counted. "Pass" is the verdict of `pnpm visual`; "one file" says how many fit the build-time compiler. Batch 2 ran
on 2026-12-26 with the engine of `01d4a5a`.

| | old files, open | old, hold-out | batch 2, open | batch 2, hold-out |
|---|---:|---:|---:|---:|
| files | 2,999 | 678 | 2,888 | 963 |
| errors, traps, hangs | 0 | 0 | 0 | 0 |
| pass | 90.6% | 94.1% | 94.0% | 95.5% |
| pass, `real` without the targeted files | 94.6% | | 94.0% | |
| pass, popular sites | 94.3% | 89.8% | 90.6% | |
| pass, any site | | | 93.1% | |
| one file | 93.2% | 95.7% | 96.2% | 96.3% |

- **Little overfitting.** Files from repositories do as well as the old ones (95.1% against 94.7%). Popular sites lost
  about 3 points, near the limit of what 352 files can show (2 points either way is chance).
- 164 of the 3,851 files use an effect, blend mode or field that no old file has. Most are controls for expressions,
  which draw nothing. Of the rest, radial shadow (4 files), CC Bend It (3) and Scatter (3) come up most, all unsupported at that commit.
- Of the 101 open files that fail, 30 differ only in lines thinner than 1.5 px, which the judges themselves draw
  too faint, and 11 can only be read by Skottie, mostly handwritten or generated ones.

## How far to trust it

- The shares of popular sites rest on 377 sites, so read 20% as "16 to 24%". A third of the sampled domains did not
  answer or refused us.
- Common Crawl has few pages of each site and leaves out those that close themselves to it. It keeps the HTML, not what
  scripts load, so animations named only in scripts are missing there. On popular sites that hid few: 32 of 1,094 pages
  built by scripts load a Lottie file that their HTML does not mention, and 11 have one inside a bundle.
- The repository numbers lean towards small and unfinished projects, towards file names we searched for,
  and towards JSON under 384 KB.
- Counting every file once says how many *designs* need a feature, not how many page views do.
- Still thin: right-to-left (none) and non-Latin text (16 files), dotLottie themes and state machines (34), sound (2),
  cameras (2), exports of Canva, Keyshape, Haiku, Synfig and Rive (none to two each), ads behind ad servers, anything inside
  closed apps, and marketplaces, which we left alone on purpose.
