# 0015: Play originals beside compiled files

**Decided: link both readers to one renderer and one memory.** Keep the finished players and patches for compiled-only pages.
Load the original reader when a page opens an original. Load the film reader when it opens a compiled file.
Both can keep playing as other modules arrive. The worker selects a reader on each load.

## Measure production pages

The build decides for each file. A blend or a missing font keeps that file original. A script that replaces
`src` needs access to both readers. The initial file can still compile. A build that knows only compiled
files can still ship a finished player. If a script adds an unknown URL at runtime, import `bloddie/element`
so the build knows to include the original reader.

These are five cold Chromium runs per case against `63a3bf9f`, with the production element, worker and wasm.
The page requests every animation with priority, at 128 CSS pixels. It uses the files below, in order.
Sizes include HTML and animations, in KiB gzip/Brotli. Times are median milliseconds to the first frame,
then to two frames from every animation. The two connections use 150 and 170 ms latency respectively. These runs precede the Rive merges below.

|Page|Before|After|1.6 Mbit/s before → after|9 Mbit/s before → after|
|---|---|---|---|---|
|Compiled|38.99/35.03|38.99/35.03|821/838 → 819/835|751/767 → 751/767|
|Original|110.29/95.62|106.84/93.53|1282/1297 → 1270/1286|934/950 → 948/964|
|Original + 1|116.05/100.36|120.91/106.60|1304/1319 → 1252/1318|938/952 → 948/980|
|Original + 5|122.71/105.97|123.73/109.35|1371/1386 → 1279/1351|941/957 → 1002/1034|
|Original + 20|137.68/118.34|130.80/116.12|1606/1621 → 1660/1684|1442/1455 → 1441/1471|

The original started 12 ms earlier on the slower connection and 14 ms later on the faster one. These files
use solid fills. Files that use strokes and gradients can cost more: the two modules together cost about
6.2 KiB gzip. One small film does not pay for its reader. With 20 films the page saved 6.88 KiB gzip.

Across 539,472 bytes of wasm function bodies, no exact body appeared in two modules. Inlining and different
function indices can hide overlap. In the minified JS, esbuild attributed 288 bytes of the film adapter and
252 bytes of the score reader to the worker engine source. The score reader also uses 131 bytes from the
download helper. Images, fonts and scores each include the same 235-byte data URL helper. These are source
contributions before gzip. The machine event loop now ships once in `machine.js`.

## Check the limits of the change

Before the Rive sound and watermark merges, the compiler, all ten finished wasm files including the machine runtime, and all nine wasm levels and patches
matched the control byte for byte. So did `page.js` and `raster.js` in the compiled page above. Across all
28 specialized JavaScript bundles, 18 differed. Two changed length by two bytes. The largest gzip increase
was four bytes. The whole set therefore fails a byte-for-byte comparison.

The linked worker can only switch readers if the page loaded that worker. `bloddie/optimized` checks for
originals already present on the page. An original that first appears after a finished player has started
can still require a second worker. Likewise a build with several entries can select the shared worker for
all imports when one entry needs both readers. Standalone compiled tags keep their own build.

To compare original files, run `node scripts/one-core/parity.mjs PATH` with the old `engine.whole.wasm` as `PATH`.
It skips holdouts. It checked 22,686 frames in 7,562 open files. Six files were missing. The separate comparison
against specialized renderers covered 1,000 open JSON files up to 50,000 bytes. It compared 96 × 96 pixels
at 0%, 37% and 79% of each animation. Both readers received the same placeholder pixels for embedded images.
All 3,000 frames matched. This checks rendering separately from browser image decoding.

## Check the shipped files after merging Rive sound and watermarks

Before deferring audio and interaction, the same production pages transferred these sizes in KiB. The front page includes fonts, HTML,
images and scripts at 1280 × 720, before scrolling. Each resource was compressed separately.

|Page|gzip|Brotli|
|---|---:|---:|
|Compiled|38.92|34.98|
|Original|106.98|93.66|
|Original and one film|121.08|106.75|
|Original and five films|123.89|109.50|
|Original and twenty films|130.96|116.27|
|Front page|134.01|120.86|

Against the earlier control, all ten finished Lottie wasm files still match. The nine levels and patches
changed, with the largest gzip increase in `acts-full.patch.wasm` (192 bytes). Of 28 specialized scripts,
27 changed. The largest increase was 142 bytes in `page-acts-sound.js`. Plain `page.js` shrank by 98 bytes.

The linked worker shares the download cache and allocator interface with the other readers. It streams
films with images so playback can start while later images arrive. The build worker runs conversions.
Rive still uses its own program reader, and finished Lottie players keep their smaller machine runtime.
The visual tests use `engine.whole.wasm` locally. The package check rejects it in the npm archive.

The live Rive worker fetches eight small readers that the packer used to replace with a build-only archive.
Restoring their URLs adds 0.27 MB packed. With the watermark readers, the package is 5.76 MB packed and
12.25 MB unpacked. The new limits are 5.8 and 12.3 MB. A page only requests the readers it uses.

## Defer audio and interaction until the animation comes near

The 0.3 KB limit applies to pages without sound or machines. Those pages keep their plain builds.
For pages with these features, compare the same scripts before and after the change.
These are gzip bytes at level 9 against `967615ec`.

|Build|Page before|Page after|Worker before|Worker after|
|---|---:|---:|---:|---:|
|Plain raster|4,796|4,796|7,689|7,688|
|Raster with a machine and sound|9,017|5,251|12,299|10,337|
|Rive with a machine and sound|9,851|6,045|11,485|9,280|

The front page starts with the base and a patch. Its page script and worker save 5,728 bytes together.
When the singing cell comes near, the page imports `sound.js` and the worker imports `score.js`.
The worker loads `acts.js` and `rig.wasm` for the machine. The page imports `interact.js` when the machine
asks for pointer events. Rive uses the same page helpers and a score reader that also handles triggers.

Safari needs a user gesture to start audio. If you tap while the script is loading, the player resumes
the audio context during the tap. The script takes over that context when it arrives.

With `PUBLIC_RESULTS=/results pnpm build` in `packages/site`, run `node scripts/lighthouse.ts 5 index.html`.
The median phone score returned to 100. Largest contentful paint fell from 1,956 to 1,806 ms.
The desktop median was 100 at 462 ms. Both had zero blocking time and layout shift.

## Measure the linked build

The benchmark is in commit `0abb342`. In that checkout run `RUNS=5 bash scripts/one-core/run.sh`. Add `PROTOTYPES=1` to include the earlier variants.
The test worker fetches the core and readers in parallel. Each row gives the median of five cold Chromium runs.
Slow and fast show milliseconds to first draw / all animations reaching frame two, on the networks below.

|Page|KB gzip/Brotli|Slow|Fast|CPU ms|MiB|
|---|---:|---:|---:|---:|---:|
|Compiled only, unchanged|27.41/24.66|469/486|391/407|0.028|1.56|
|Original before|97.05/84.02|841/858|463/480|0.278|2.31|
|Original linked|93.99/81.79|829/847|465/483|0.300|2.31|
|Before +1|102.81/88.75|875/893|473/492|0.367|2.75|
|Linked +1|104.23/91.35|830/906|455/487|0.350|2.38|
|Before +5|109.48/94.37|936/958|563/587|0.756|4.31|
|Linked +5|106.97/94.09|867/943|611/632|0.750|4.06|
|Before +20|124.48/106.77|1128/1157|939/972|1.569|10.31|
|Linked +20|113.73/100.84|1241/1266|1079/1104|1.437|10.31|

The original page saves 3.06 KB gzip. Its fast first draw was 2 ms later. The extra request and
instantiation can cost more than the bytes saved. These trials cannot isolate the cause.
The sample uses solid fills. Outlines add 4.7 KB gzip and gradients add 1.5 KB when needed.
With 20 films the linked page starts later on both networks. It saves 2 MiB over Copy and avoids copying each frame.

The shared core costs 32.14 KB gzip, the original reader 40.93 and the film reader 8.18.
Together they cost 19.29 KB less than two separate players. They share geometry, playback, allocation and rasterization.
No two modules had a byte-identical wasm function body. This check misses inlined copies and different function indices.
Types, imports, exports and table entries cost 1,148, 1,174 and 406 bytes gzip respectively when compressed separately.
These numbers exclude the production TypeScript integration.

## Compare the earlier prototypes

Mixed pages: Note plus N solid-fill animations. Today uses originals. Side runs both players. Patch rebuilds the engine from the base.

|Page + N|KB gzip/Brotli|Slow|Fast|CPU ms|MiB|
|---|---:|---:|---:|---:|---:|
|Compiled only|27.42/24.65|468/484|382/398|0.028|1.56|
|Original only|97.05/84.01|835/852|451/467|0.261|2.31|
|Today +1|102.81/88.75|874/892|458/475|0.311|2.75|
|Today +5|109.49/94.38|933/952|546/564|0.700|4.31|
|Today +20|124.48/106.77|1116/1142|931/954|1.378|10.31|
|Side +1|123.43/107.77|694/993|420/493|0.306|3.88|
|Side +5|126.17/110.5|731/1032|421/554|0.644|5.56|
|Side +20|132.93/117.24|747/1202|424/1006|1.322|11.75|
|Patch +1|118.2/104.15|724/969|426/489|0.300|3.88|
|Patch +5|120.93/106.87|761/1003|551/571|0.722|5.56|
|Patch +20|127.69/113.62|784/1194|995/1018|1.306|11.75|
|Copy +1|104.15/91.12|693/889|421/474|0.294|4.38|
|Copy +5|106.88/93.85|731/926|425/555|0.628|6.06|
|Copy +20|113.64/100.59|1188/1210|424/986|1.261|12.31|

Milliseconds to first draw / all animations reaching frame two. Chromium medians, three cold gzip runs. Slow: 1.6 Mbit/s, 150 ms RTT. Fast: 9 Mbit/s, 170 ms. Fast first draw varied: 423–999 ms for Side +20.

The prototype in `0abb342` builds HTML, one test worker, wasm and files. Node CPU per warm 320 px page frame excludes presentation. Wasm memory includes Copy’s unused engine pixel buffer.

- Side changes routing and downloads both cores.
- [0012](0012-patches.md): joint compilation saved 19.0 KB gzip before splitting but grew the base to 30.0 KB. Exact byte reuse kept 26.6 KB. Patching after `wasm-split` cut 76.2 to 68.4 KB. All ten modules linked unchanged. Matching inlining reached 67.4 KB with separate modules.
- Copy needs two heaps and the most work. Evaluator: 56.6/50.0 KB. Median hot copy: 39,296 bytes in 0.66 µs. 120 frames matched. Replace private pointers with bounded pools. Route by file, handle `src` changes and split renderer extensions.

The earlier prototypes did not test shared memory, rich features, dynamic changes, production wrappers, other browsers or total process memory.
