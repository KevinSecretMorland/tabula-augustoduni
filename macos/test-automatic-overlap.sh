#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
TASK_BUILD=$(mktemp -d /private/tmp/tabula-auto-overlap-tests.XXXXXX)
trap 'rm -rf "$TASK_BUILD"' EXIT
zsh macos/compile-compute.sh "$TASK_BUILD"
xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -c macos/PredictionCPU.cpp -o "$TASK_BUILD/PredictionCPU.o"
xcrun swiftc -O macos/Compute.swift macos/tests/ComputeDriver.swift "$TASK_BUILD"/*.o -import-objc-header macos/Compute.h -lc++ -o "$TASK_BUILD/driver" -module-cache-path /private/tmp/tabula-swift-cache -target arm64-apple-macosx13.0
TABULA_COMPUTE_DRIVER="$TASK_BUILD/driver" node test-automatic-overlap.mjs
TABULA_COMPUTE_DRIVER="$TASK_BUILD/driver" node test-automatic-overlap-ui.mjs
TABULA_COMPUTE_DRIVER="$TASK_BUILD/driver" node test-native-compute.mjs

node test-native-priority.mjs

node test-automatic-circles.mjs

node test-spatial-zone-groups.mjs
