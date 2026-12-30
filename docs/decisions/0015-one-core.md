# 0015: Play originals beside compiled files

**Decided: link both readers to one renderer and one memory.** Keep the finished players and patches for compiled-only pages.
Load the original reader when a page opens an original. Load the film reader when it opens a compiled file.
Both can keep playing as other modules arrive. The worker selects a reader on each load.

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
