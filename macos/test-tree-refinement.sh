#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
node test-tree-refinement.mjs
node test-tree-panel.mjs
node test-learning-packets.mjs
node test-graph-model-file.mjs
