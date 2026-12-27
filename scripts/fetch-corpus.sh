#!/bin/sh
# Downloads the test animations into corpus/, which Git ignores: Lottie files as in corpus.tsv, Rive files as in rive-corpus.tsv, and whole
# folders of four open-source projects. See docs/corpus.md. Only what is missing is downloaded, so you can stop it and run it again.
#
#   scripts/fetch-corpus.sh                 everything, about 6 GB
#   scripts/fetch-corpus.sh lottie          only Lottie files. `rive` is the other half
#   scripts/fetch-corpus.sh --sample 200    200 files of each list, to have a look
#   scripts/fetch-corpus.sh --prune         takes the files that were gone or had changed out of the lists. Downloads nothing
#
# The files are not ours, and most have no clear licence: don't publish them. Nothing here is trusted: downloads have a size limit and must match
# their hash, and packages are never installed or unpacked. The wanted files are read out of the archive one by one.
set -eu
cd "$(dirname "$0")/.."
agent="Mozilla/5.0 (compatible; fetch/1.0)"
lists="lottie rive"
sample=0
prune=""
usage() { sed -n '2,9s/^# \{0,1\}//p' "$0" >&2; exit 2; }
while [ $# -gt 0 ]; do
    case "$1" in
        lottie | rive) lists="$1" ;;
        --sample) sample="${2:-}"; case "$sample" in '' | *[!0-9]*) usage ;; esac; shift ;;
        --prune) prune=1 ;;
        *) usage ;;
    esac
    shift
done
list_of() { if [ "$1" = rive ]; then echo scripts/rive-corpus.tsv; else echo scripts/corpus.tsv; fi; }
# Files that a download has found gone or changed, one path per line.
lost_of() { echo "corpus/.lost-$1"; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
if command -v sha256sum > /dev/null; then sum="sha256sum"; else sum="shasum -a 256"; fi

if [ "$prune" ]; then
    for name in $lists; do
        list="$(list_of "$name")" lost="$(lost_of "$name")"
        [ -s "$lost" ] || { echo "$name: nothing to remove. Files that are gone are found by a download"; continue; }
        # A picture has no use without the animation next to it, which then has a folder of its own.
        awk -F'\t' '
            function folder(path) { return path ~ /\/.*\/.*\// ? substr(path, 1, match(path, /[^\/]*$/) - 1) : "" }
            function among(path, all, it) { for (it in all) if (it != "" && index(path, it) == 1) return 1; return 0 }
            FILENAME == ARGV[1] { lost[$1]; next }
            FNR == 1 { for (i = 1; i <= NF; i++) column[$i] = i; if (pass++) print; next }
            { path = $column["path"]; image = "kind" in column && $column["kind"] == "image" }
            pass == 1 { if (!image) { if (path in lost) without[folder(path)]; else with[folder(path)] } next }
            path in lost || (image && among(path, without) && !among(path, with)) { next }
            { print }
        ' "$lost" "$list" "$list" > "$tmp/list"
        echo "$name: $(($(wc -l < "$list") - $(wc -l < "$tmp/list"))) rows removed from $list. Commit it"
        cat "$tmp/list" > "$list"
        rm "$lost"
    done
    exit
fi

# At most two requests at a time to the same server, where curl can count them (8.16).
polite=""
if curl --help all | grep -q -e --parallel-max-host; then polite="--parallel-max-host 2"; fi

# Reads `url<tab>file` lines, and adds `status<tab>file` lines to $tmp/answers. A URL that fails does not stop the others.
# No --retry: with --parallel, curl 8.18 waits forever for a server that no longer exists.
download() {
    awk -F'\t' '{ printf "url = \"%s\"\noutput = \"%s\"\n", $1, $2 }' > "$tmp/urls"
    [ -s "$tmp/urls" ] || return 0
    # shellcheck disable=SC2086
    curl -sL --globoff $polite --fail --proto =https --proto-redir =https --compressed -A "$agent" --connect-timeout 20 --max-time 180 \
        --max-filesize 62914560 --create-dirs --parallel --parallel-max 12 -w '%{http_code}\t%{filename_effective}\n' -K "$tmp/urls" >> "$tmp/answers" || true
}

# Prints the wanted files that are not there with the right content.
missing() { $sum -c "$tmp/sums" 2> /dev/null | sed -n 's/: FAILED.*//p'; }

for name in $lists; do
    list="$(list_of "$name")" lost="$(lost_of "$name")"
    : > "$tmp/answers"
    # path, url, sha256, member. In the order of the hashes, which spreads the files of a site and makes a sample one of everything.
    awk -F'\t' '
        FNR == 1 { for (i = 1; i <= NF; i++) column[$i] = i; next }
        { print "corpus/" $column["path"] "\t" $column["url"] "\t" $column["sha256"] "\t" ("member" in column ? $column["member"] : "") }
    ' "$list" | sort -t "$(printf '\t')" -k 3 > "$tmp/all"
    if [ "$sample" -gt 0 ]; then
        # With the pictures of those that are in it.
        awk -F'\t' -v most="$sample" '
            $1 ~ /\.(png|jpe?g|webp|gif|svg|avif)$/ { if (NR != FNR) for (it in folders) if (index($1, it) == 1) { print; next } next }
            NR == FNR { if (count < most) { count++; taken[$1]; it = $1; if (sub(/[^\/]*\.json$/, "", it) && it ~ /\/.*\/.*\/.*\//) folders[it] } next }
            $1 in taken
        ' "$tmp/all" "$tmp/all" > "$tmp/some"
        mv "$tmp/some" "$tmp/all"
    fi
    awk -F'\t' '{ print $3 "  " $1 }' "$tmp/all" > "$tmp/sums"
    missing > "$tmp/missing"
    awk -F'\t' 'NR == FNR { want[$0]; next } $1 in want' "$tmp/missing" "$tmp/all" > "$tmp/rows"
    [ ! -s "$tmp/rows" ] || echo "$name: downloading $(($(wc -l < "$tmp/rows"))) files" >&2

    awk -F'\t' '$4 == "" { print $2 "\t" $1 }' "$tmp/rows" > "$tmp/files"
    download < "$tmp/files"
    # Once more, without those that got a clear answer.
    awk -F'\t' 'NR == FNR { if ($1 ~ /^(200|404|410)$/) done[$2]; next } !($2 in done)' "$tmp/answers" "$tmp/files" > "$tmp/again"
    download < "$tmp/again"

    # Packages: each archive once, under a number.
    awk -F'\t' -v dir="$tmp" '$4 != "" && !($2 in seen) { seen[$2]; print $2 "\t" dir "/" ++n ".tar.gz" }' "$tmp/rows" > "$tmp/packages"
    download < "$tmp/packages"
    awk -F'\t' 'NR == FNR { file[$1] = $2; next } $4 != "" { print file[$2] "\t" $4 "\t" $1 }' "$tmp/packages" "$tmp/rows" > "$tmp/members"
    while IFS="$(printf '\t')" read -r archive member path; do
        [ -f "$archive" ] || continue
        mkdir -p "$(dirname "$path")"
        tar -xzOf "$archive" -- "$member" > "$path" 2> /dev/null || rm -f "$path"
        printf "200\t%s\n" "$path" >> "$tmp/answers"
    done < "$tmp/members"

    missing > "$tmp/missing"
    # Gone for good, or another file than the one that was listed. Anything else can be the server's bad day.
    awk -F'\t' -v some="$sample" '
        FILENAME == ARGV[1] { status[$2] = $1; next }
        { print (status[$0] == 200 ? "changed" : status[$0] ~ /^(404|410)$/ ? "gone" : "later") "\t" $0 }
    ' "$tmp/answers" "$tmp/missing" > "$tmp/verdicts"
    while IFS="$(printf '\t')" read -r verdict path; do
        rm -f "$path"
        [ "$verdict" = later ] && echo "warning: could not be downloaded this time: $path" >&2 || echo "warning: $verdict, left out: $path" >&2
    done < "$tmp/verdicts"
    mkdir -p corpus
    awk -F'\t' '$1 != "later" { sub(/^corpus\//, "", $2); print $2 }' "$tmp/verdicts" > "$lost"
    dead=$(($(wc -l < "$lost"))) all=$(($(wc -l < "$tmp/sums"))) without=$(($(wc -l < "$tmp/missing")))
    echo "$name: $((all - without)) of $all files are in corpus/"
    [ "$without" -eq "$dead" ] || echo "$name: $((without - dead)) files could not be downloaded this time. Run this again later"
    if [ "$dead" -gt 0 ]; then
        echo "$name: $dead files are gone or have changed. To take them out of $list, run: scripts/fetch-corpus.sh $name --prune"
    else rm "$lost"; fi
done

# Whole folders at pinned commits. Among them are feature tests with After Effects reference frames (NAME-00.png).
folder() { # name url commit source-dir
    git init -q "$tmp/$1"
    git -C "$tmp/$1" remote add origin "$2"
    git -C "$tmp/$1" sparse-checkout set --no-cone "/$4/"
    git -C "$tmp/$1" fetch -q --depth 1 --filter=blob:none origin "$3"
    git -C "$tmp/$1" checkout -q FETCH_HEAD
    mkdir -p "corpus/$1"
    cp -r "$tmp/$1/$4/." "corpus/$1/"
}
if [ "$sample" -eq 0 ] && [ "$lists" != rive ]; then
    [ -d corpus/lottiefiles ] || folder lottiefiles https://github.com/LottieFiles/test-files ba025450fad1441f4194a62c69e00f1d5913a533 data
    [ -d corpus/skottie ] || folder skottie https://github.com/google/skia d77bfb535da0c7a6b43770ffcbfb4b7f19eea8f9 resources/skottie
    [ -d corpus/android ] || folder android https://github.com/airbnb/lottie-android 05ea92e90381eb8a8ae06855ea2b74f322bebbec snapshot-tests/src/main/assets
    [ -d corpus/web ] || folder web https://github.com/airbnb/lottie-web bede03d25d232826e0c9dca1733d542d8a7754fb demo
fi
