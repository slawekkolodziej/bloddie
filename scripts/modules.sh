#!/bin/sh
# Writes the list of modules.txt into the sources that need it.
set -eu
cd "$(dirname "$0")/.."
root=$PWD
# In a workspace of its own: the rest may not compile before this has run, after a merge for example.
alone=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$alone"' EXIT
mkdir "$alone/blood"
cp workspace.blood "$alone"
cp -r blood/split "$alone/blood"
cd "$alone"
blood run split.main -- "$root/scripts/modules.txt" names \
  "$root/blood/dlist/modules.blood" "$root/packages/player/src/worker/modules.ts"
