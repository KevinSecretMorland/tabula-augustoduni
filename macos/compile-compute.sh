#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
TASK_DIR=${1:-/private/tmp/tabula-compute}
mkdir -p "$TASK_DIR"
for TASK_SOURCE in macos/Compute.cpp macos/compute/Geometry.cpp macos/compute/ICPGraph.cpp macos/compute/Contact.cpp macos/compute/Zones.cpp macos/compute/Curves.cpp; do
 xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -c "$TASK_SOURCE" -o "$TASK_DIR/$(basename "$TASK_SOURCE" .cpp).o"
done
