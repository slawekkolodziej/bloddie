#!/bin/bash
# Prototype only. Use this checkout's pinned toolchain and a local corpus.
set -eu
nice pnpm build
nice pnpm build:plugins
nice bash scripts/one-core/build.sh
nice scripts/build-wasm.sh --linked
nice node scripts/one-core/verify.mjs
nice flock /tmp/opencode/bench.lock node scripts/one-core/bench.mjs cpu
nice flock /tmp/opencode/bench.lock node scripts/one-core/bench.mjs
