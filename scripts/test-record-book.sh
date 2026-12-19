#!/bin/sh
set -eu

test_output=$(mktemp -d "${TMPDIR:-/tmp}/ffcommish-season-records.XXXXXX")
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
  tests/career-records.test.ts \
  tests/season-records.test.ts \
  tests/matchup-records.test.ts \
  tests/streak-records.test.ts \
  tests/player-records.test.ts \
  tests/front-office-records.test.ts \
  tests/nflverse-player-stats.test.ts \
  tests/record-book-category-href.test.ts \
  tests/sleeper.test.ts

NODE_PATH="$PWD/node_modules" node --test \
  "$test_output/tests/career-records.test.js" \
  "$test_output/tests/season-records.test.js" \
  "$test_output/tests/matchup-records.test.js" \
  "$test_output/tests/streak-records.test.js" \
  "$test_output/tests/player-records.test.js" \
  "$test_output/tests/front-office-records.test.js" \
  "$test_output/tests/nflverse-player-stats.test.js" \
  "$test_output/tests/record-book-category-href.test.js" \
  "$test_output/tests/sleeper.test.js"
