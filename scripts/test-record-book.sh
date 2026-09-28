#!/bin/sh
set -eu

test_output=$(mktemp -d "${TMPDIR:-/tmp}/ffcommish-record-book.XXXXXX")
trap 'rm -rf "$test_output"' EXIT INT TERM

./node_modules/.bin/tsc \
  --target ES2022 \
  --module commonjs \
  --moduleResolution node \
  --lib dom,dom.iterable,esnext \
  --strict \
  --skipLibCheck \
  --esModuleInterop \
  --outDir "$test_output" \
  node_modules/next/types/global.d.ts \
  tests/season-records.test.ts

node --test "$test_output/tests/season-records.test.js"
