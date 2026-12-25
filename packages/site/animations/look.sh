#!/usr/bin/env bash
# Shows frames of an animation on the page's background: look.sh NAME OUT.png WxH FRAME...
set -euo pipefail
cli=$(dirname "$0")/../../visual/dist/cli; file=$(ls "$(dirname "$0")/../src/anim/$1".*); out=$2; size=$3; shift 3
dir=$(mktemp -d)
for f in "$@"; do "$cli" render "$file" "$f" "$dir/$(printf %05d "$f").png" --size "$size"; done
montage -background '#0b0a0a' -geometry +6+6 -tile "${TILE:-4}" -label '%t' -fill '#777' "$dir"/*.png "$out"; rm -r "$dir"
