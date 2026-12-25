#!/bin/sh
# Animations from all over the web and from published apps, as listed in corpus.tsv, into corpus/.
# See docs/corpus.md. A file that has gone or changed since is left out with a warning.
#
# Nothing here is trusted: downloads have a size limit and must match their hash, and packages are never
# installed or unpacked. The wanted files are read out of the archive one by one.
set -eu
cd "$(dirname "$0")/.."
list=scripts/corpus.tsv
agent="Mozilla/5.0 (compatible; fetch/1.0)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
if command -v sha256sum > /dev/null; then sum="sha256sum"; else sum="shasum -a 256"; fi

# Prints the listed files that are not there with the right content.
missing() {
    awk -F'\t' 'NR > 1 { print $4 "  corpus/" $1 }' "$list" > "$tmp/sums"
    $sum -c "$tmp/sums" 2> /dev/null | sed -n 's/: FAILED.*//p'
}

# At most two requests at a time to the same server, where curl can count them (8.16).
polite=""
if curl --help all | grep -q -e --parallel-max-host; then polite="--parallel-max-host 2"; fi

# Reads `url<tab>file` lines. A URL that fails does not stop the others.
download() {
    awk -F'\t' '{ printf "url = \"%s\"\noutput = \"%s\"\n", $1, $2 }' > "$tmp/urls"
    [ -s "$tmp/urls" ] || return 0
    # shellcheck disable=SC2086
    curl -sL --globoff $polite --fail --proto =https --proto-redir =https --compressed -A "$agent" --retry 3 --max-time 180 \
        --max-filesize 62914560 --create-dirs --parallel --parallel-max 12 -K "$tmp/urls" || true
}

missing > "$tmp/missing"
# Rows of the files to get: path, url, member. In the order of their hashes, which spreads the files of a site.
awk -F'\t' 'NR == FNR { want[$0]; next } ("corpus/" $1) in want { print $4 "\tcorpus/" $1 "\t" $2 "\t" $3 }' \
    "$tmp/missing" "$list" | sort | cut -f 2- > "$tmp/rows"

awk -F'\t' '$3 == "" { print $2 "\t" $1 }' "$tmp/rows" | download

# Packages: each archive once, under a number.
awk -F'\t' -v dir="$tmp" '$3 != "" && !($2 in seen) { seen[$2]; print $2 "\t" dir "/" ++n ".tar.gz" }' \
    "$tmp/rows" > "$tmp/packages"
download < "$tmp/packages"
awk -F'\t' 'NR == FNR { file[$1] = $2; next } $3 != "" { print file[$2] "\t" $3 "\t" $1 }' \
    "$tmp/packages" "$tmp/rows" > "$tmp/members"
while IFS="$(printf '\t')" read -r archive member path; do
    [ -f "$archive" ] || continue
    mkdir -p "$(dirname "$path")"
    tar -xzOf "$archive" -- "$member" > "$path" 2> /dev/null || rm -f "$path"
done < "$tmp/members"

missing > "$tmp/missing"
while read -r path; do
    echo "warning: gone or changed, left out: $path" >&2
    rm -f "$path"
done < "$tmp/missing"
echo "$(($(wc -l < "$tmp/sums") - $(wc -l < "$tmp/missing"))) of $(($(wc -l < "$tmp/sums"))) listed files ready"
