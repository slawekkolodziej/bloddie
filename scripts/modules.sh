#!/bin/sh
# Writes the list of modules.txt into the sources that need it.
set -eu
cd "$(dirname "$0")/.."
blood run split.main -- scripts/modules.txt names blood/dlist/modules.blood packages/player/src/worker/modules.ts
