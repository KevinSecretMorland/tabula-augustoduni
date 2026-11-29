#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
TASK_BUILD=$(mktemp -d /private/tmp/tabula-grouping-tests.XXXXXX)
trap 'rm -rf "$TASK_BUILD"' EXIT
zsh macos/compile-compute.sh "$TASK_BUILD"
xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -c macos/PredictionCPU.cpp -o "$TASK_BUILD/PredictionCPU.o"
xcrun swiftc -O macos/Compute.swift macos/tests/ComputeDriver.swift "$TASK_BUILD"/*.o -import-objc-header macos/Compute.h -lc++ -o "$TASK_BUILD/after" -module-cache-path /private/tmp/tabula-swift-cache -target arm64-apple-macosx13.0
mv "$TASK_BUILD/Zones.o" "$TASK_BUILD/Zones.after"
xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -I macos/compute -c macos/tests/OverlapBefore.cpp -o "$TASK_BUILD/Zones.o"
xcrun swiftc -O macos/Compute.swift macos/tests/ComputeDriver.swift "$TASK_BUILD"/*.o -import-objc-header macos/Compute.h -lc++ -o "$TASK_BUILD/before" -module-cache-path /private/tmp/tabula-swift-cache -target arm64-apple-macosx13.0
TABULA_GROUPING_BEFORE_DRIVER="$TASK_BUILD/before" TABULA_COMPUTE_DRIVER="$TASK_BUILD/after" node test-grouping-optimization.mjs
