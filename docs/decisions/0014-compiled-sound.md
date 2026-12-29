# Play sound with a compiled picture

Use `sound` on a tag or `&sound` on an import. The picture can start before the sound arrives.
The [.score file](../compiled-files.md#play-sound) travels separately. The worker asks for it when the player first enables sound.
Use a root-relative URL in the animation for a long clip that should stay on its own.

## Keep one clock and one score

The compiler calls the engine's [score writer](../abi.md#sounds) and archive reader. Only file locations change.
The worker sends the same notes and the same playback positions to `sound.ts`. Web Audio schedules them on the page.
The picture needs no new drawing commands. CSS remains silent. An active state machine still needs the engine.

The scan covered 7,886 of 7,892 open list entries on disk, plus the older collections. Six website files were absent.
One malformed ZIP could not be enumerated. We counted only animations with all their sounds and fonts available.
The one complete open animation with sound, Happy birthday, compiled. All six site archives compiled too.
A second search found 46 more, all from one public collection of learning widgets. All of them compiled too. They showed two mistakes
in how the engine reads sound, both corrected: it lost the sounds in precomps if the first level had one too, and it took a level of 0 for
silence. After Effects writes 0 decibels for a sound that nobody changed, and most of these files have that.
We left out 17 incomplete animations: ten lacked sibling sounds, five needed fonts, and two pointed to files on other computers.
`optimize()` fell back on `vessel.lottie` at its default 30 seconds. With Try's 120 seconds it finished in 41 seconds.
In Firefox, Try took over a minute to prepare `drop.lottie` in a browser test. The test now uses the shorter `inside.lottie`.

We compared `bl_sound` in `engine.whole.wasm` with the unpacked compiled scores for those seven files.
All 4,259 notes matched bit for bit, including both gains, start, end, rate, offset and joins.
With the same simulated clock and playback positions, `sound.ts` made 306 matching starts, including their offsets,
rate and gain automation and stop times. The sequence covered seeks, loops, speed changes and the silent reverse leg of a bounce.
This tests scheduling, not speaker latency. Browser tests also listen to a generated chirp and change its volume.

## Where Vessel spends build time

We profiled `optimize()` with a release compiler that kept its function names. We ran the compiler in the sampled Node thread.
Of 30,929 samples, 11,013 (36%) were in `tween.heights`. It fits Bézier curves to the sampled values.
The next four functions each took 4–5%: `Reel.path`, `Values.same`, `contour` and `Reel.keep`.
The curve search tries different control points and sample times. We found no cheap repeated calculation
that accounted for most of the time, so we left the search unchanged.

## Measure the first frame

Chromium on localhost, a 220 px element with autoplay and loop, no still. Median of nine fresh contexts.
Time runs from navigation to the first subscribed frame after `ready`. Counts exclude HTML and include sound.
Sizes are response bodies in KiB, with gzip level 9 on scripts, wasm and JSON. The engine is the previous build.

| File | Player | KiB | First frame | Requests |
| --- | --- | ---: | ---: | ---: |
| Happy birthday | Engine | 319.9 | 47 ms | 10 |
| Happy birthday | Compiled | 90.4 | 28 ms | 5 |
| Vessel | Engine | 360.1 | 176 ms | 9 |
| Vessel | Compiled | 292.4 | 28 ms | 5 |

The raster sound worker weighs 9,665 bytes gzip. Removing the engine's archive reader saved 359 bytes.

With sound off, the same files took four requests each. Happy birthday went from 43,198 bytes to 43,197 bytes.
Across 20 alternating pairs its median changed from 26.5 to 27 ms. Vessel went from 87,570 bytes to 87,569 bytes.
Its median went from 28 to 46 ms in 20 alternating pairs, then from 30 to 27 ms in 41 pairs in random order.
Both builds sometimes took an extra frame. The silent page stayed at 5,004 bytes gzip.
The raster worker went from 7,905 to 7,904. Removing build tables from `optimized.js` brought it from 7,342 to 7,097 bytes
against a fresh build of the parent revision. A page that shares a player with a sounding animation gets the sound scripts too.

## Compress PCM at build time

The build and `optimize()` read the bytes of local sounds. They keep MP3, AAC, Ogg, Opus and FLAC unchanged.
For uncompressed audio, `precompile.wasm` writes FLAC if it saves at least 10%. Playback needs no encoder.
The compiled score and engine use the same encoder. For the engine, it handles sounds embedded in JSON,
files beside the JSON and separate sound entries in ZIP archives. It keeps an archive if repacking would make it larger.
Root-relative and HTTP URLs stay URLs.

The encoder accepts mono and stereo PCM from 8 to 192 kHz. It reads ordinary WAV, extensible WAV and uncompressed AIFF.
It preserves 8-, 16- and 24-bit integer samples exactly. For 32-bit integers it keeps the high 24 bits.
It rounds 32-bit floats in the range −1 to 1 to 24-bit PCM. Those two conversions can lose precision.
It keeps unusual inputs, including other channel layouts, nonfinite floats and unsupported chunks.
The encoder uses 2,048 samples per block, fixed predictors of orders zero to four and Rice coding.
It adds 24,782 bytes to the compiler, 8,696 bytes with gzip level 9.

We synthesized five 44.1 kHz, 16-bit WAVs locally. FFmpeg supplied the two reference encodings,
including the MP3 gapless information. All sizes are bytes on disk, including headers.
The last column is median time over 11 calls to the Blood encoder in Node, excluding the host copies.

| Clip | WAV | FFmpeg FLAC | MP3 at 256 kbit/s | Blood FLAC | ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Interface tap, mono | 9,780 | 9,757 | 5,894 | 2,378 | 0.04 |
| Speech, mono | 197,206 | 63,016 | 73,603 | 80,832 | 1.28 |
| Pink noise, mono | 88,278 | 85,546 | 34,315 | 77,891 | 0.77 |
| Seamless loop, stereo | 176,478 | 34,639 | 34,315 | 36,119 | 0.76 |
| Chords, stereo | 529,278 | 92,475 | 97,845 | 106,446 | 2.56 |
| Total | 1,001,020 | 285,433 | 245,972 | 303,666 | 5.41 |

Chromium and Firefox trimmed the MP3s to the original length. WebKit returned 1,332 to 2,061 extra samples.
The one-second loop gained 1,980 samples (45 ms). Correcting that in the score would cut audio in the other browsers.
All three decoded FLAC with the original length and onset via `decodeAudioData`. Only WebKit decoded the original AIFF.
FFmpeg recovered the exact 16-bit samples from all five Blood files. Browser sample scaling varies slightly:
the largest RMS difference from the WAV in these tests was about 0.000006. For 8-bit WAV, the peak difference
in the separate loop test was below one 8-bit step.

## Keep compressed audio unchanged

The only available audio was MP3. `ffprobe` found three stereo clips in Happy birthday: 44.1 kHz, 128 kbit/s,
0.601 to 13.949 seconds, 328,515 bytes (62% of the JSON before base64). Only the 95,712-byte clip is in the score.
Dropping the other two saves 232,803 bytes. The score and clip together shrink from 95,772 to 44,298 bytes with gzip.

The site has 22 clips, 13 mono and nine stereo. They use 32 kHz, 32 to 64 kbit/s and last 0.144 to 7.056 seconds.
They take 275,760 bytes, 76% of the six archives together. The build drops one unused 14,256-byte clip.
The six scores with audio shrink from 398,168 to 280,986 bytes. Vessel alone goes from 316,804 to 206,761.
The build also stores identical bytes once. No clip had a leading ID3 tag to remove.

Re-encoding MP3 loses quality. At 64 kbit/s the 20.53 seconds of open audio would take about 164 KB, saving 164 KB
before dropping unused clips. For the one used clip the estimate is 48 KB, already larger than its compressed score.
At 32 kbit/s the site's 47.30 seconds would take about 189 KB, saving about 87 KB before headers and pruning.
These are bitrate estimates. We did not transcode the MP3s.

Chrome 103, Firefox 114 and Safari 16.4 support [MP3](https://caniuse.com/mp3), [FLAC](https://caniuse.com/flac)
and [gzip decompression](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream).
[AAC](https://caniuse.com/aac) depends on system codecs in Firefox. Safari 16.4 has only partial
[Opus support](https://caniuse.com/opus), so Ogg Opus would need another version of the file or a decoder.
These format tables cover media playback. We did not test `decodeAudioData` on those exact browser versions.
[AudioEncoder](https://developer.mozilla.org/en-US/docs/Web/API/AudioEncoder) arrived in Chrome 94, Firefox 130 and Safari 26.
For scale, the npm packages `opus-recorder` 8.0.5 and `@breezystack/lamejs` 1.2.7 unpack to 584 KB and 471 KB respectively.
Those are package sizes, not download sizes. Neither is a Blood encoder. The build uses its existing gzip implementation.
