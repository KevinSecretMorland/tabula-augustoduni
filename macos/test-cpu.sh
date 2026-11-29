#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
TASK_BUILD=$(mktemp -d /private/tmp/tabula-cpu-tests.XXXXXX)
trap 'rm -rf "$TASK_BUILD"' EXIT
xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -c macos/PredictionCPU.cpp -o "$TASK_BUILD/cpu.o"
xcrun swiftc -O macos/PredictionCPU.swift macos/tests/PredictionCPUDriver.swift "$TASK_BUILD/cpu.o" -import-objc-header macos/PredictionCPU.h -lc++ -o "$TASK_BUILD/driver" -module-cache-path /private/tmp/tabula-swift-cache -target arm64-apple-macosx13.0
TABULA_CPP_DRIVER="$TASK_BUILD/driver" node test-native-predictions.mjs

TABULA_CPP_DRIVER="$TASK_BUILD/driver" node test-native-distances.mjs
