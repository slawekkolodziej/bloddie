# 0015: Play originals beside compiled files

**Load an evaluator for originals and copy display lists to the small renderer.** Keep single-format pages unchanged. With 20 compiled files, Copy saved 10.84 KB gzip versus today, used 2 MiB more and started later.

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

`bash scripts/one-core/run.sh` builds HTML, one test worker, wasm and files. Node CPU per warm 320 px page frame excludes presentation. Wasm memory includes Copy’s unused engine pixel buffer.

- Side changes routing and downloads both cores.
- [0012](0012-patches.md): joint compilation saved 19.0 KB gzip before splitting but grew the base to 30.0 KB. Exact byte reuse kept 26.6 KB. Patching after `wasm-split` cut 76.2 to 68.4 KB. All ten modules linked unchanged. Matching inlining reached 67.4 KB with separate modules.
- Copy needs two heaps and the most work. Evaluator: 56.6/50.0 KB. Median hot copy: 39,296 bytes in 0.66 µs. 120 frames matched. Replace private pointers with bounded pools. Route by file, handle `src` changes and split renderer extensions.

Untested: shared memory, rich features, dynamic changes, production wrappers, other browsers and total process memory.
