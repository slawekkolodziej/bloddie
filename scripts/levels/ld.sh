#!/bin/sh
# Stands in for wasm-ld in build-levels.sh: closures get table numbers that no other constant of the code has, from 7919 on, so that blood/levels
# sees which function takes which closure. It gives them small numbers again.
exec wasm-ld "$@" --table-base=7919
