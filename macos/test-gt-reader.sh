#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
TASK_BUILD=$(mktemp -d /private/tmp/tabula-gt-reader-tests.XXXXXX)
trap 'rm -rf "$TASK_BUILD"' EXIT
xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -c macos/GTReader.cpp -o "$TASK_BUILD/reader.o"
xcrun swiftc -O macos/GTReader.swift macos/tests/GTReaderDriver.swift "$TASK_BUILD/reader.o" -import-objc-header macos/GTReader.h -lc++ -o "$TASK_BUILD/driver" -module-cache-path /private/tmp/tabula-swift-cache -target arm64-apple-macosx13.0
TABULA_GT_DRIVER="$TASK_BUILD/driver" node test-native-gt-reader.mjs
TABULA_GT_DRIVER="$TASK_BUILD/driver" node --max-old-space-size=64 test-native-gt-stress.mjs
