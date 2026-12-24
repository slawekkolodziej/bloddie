#!/bin/sh
# Test animations into the git-ignored corpus/: whole folders of four open-source projects at pinned commits,
# then the files listed in corpus.tsv. Not redistributed: some files carry their own licences.
set -eu
out="$(cd "$(dirname "$0")/.." && pwd)/corpus"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fetch() { # name url commit source-dir
    git init -q "$tmp/$1"
    git -C "$tmp/$1" remote add origin "$2"
    git -C "$tmp/$1" sparse-checkout set --no-cone "/$4/"
    git -C "$tmp/$1" fetch -q --depth 1 --filter=blob:none origin "$3"
    git -C "$tmp/$1" checkout -q FETCH_HEAD
    mkdir -p "$out/$1"
    cp -r "$tmp/$1/$4/." "$out/$1/"
}

# Per-feature files with After Effects reference frames (NAME-00.png).
fetch lottiefiles https://github.com/LottieFiles/test-files ba025450fad1441f4194a62c69e00f1d5913a533 data
fetch skottie https://github.com/google/skia d77bfb535da0c7a6b43770ffcbfb4b7f19eea8f9 resources/skottie
fetch android https://github.com/airbnb/lottie-android 05ea92e90381eb8a8ae06855ea2b74f322bebbec snapshot-tests/src/main/assets
fetch web https://github.com/airbnb/lottie-web bede03d25d232826e0c9dca1733d542d8a7754fb demo
"$(dirname "$0")/fetch-corpus-wild.sh"
echo "corpus ready: $(find "$out" -name '*.json' -o -name '*.lottie' -o -name '*.tgs' | wc -l) files"
