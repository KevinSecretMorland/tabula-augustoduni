#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
APP="Tabula.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp macos/Info.plist "$APP/Contents/Info.plist"
python3 -c 'from server import prepare_catalog; prepare_catalog()'
cp cross-session.js calculation-progress.js correspondence-leveling.js cross.html cross.css cross.js cross-scene.js cross-analysis.js session-file.js zone-weight-preset.js confidence-analysis.js confidence-gt.js confidence-panel.js confidence-reference.js patch-traversal-preview.js gt-patch-source.js zone-priorities.js zone-straight-filter.js zone-priority-gt.js detached-dialog.js detached-window.html detached-window.js neighborhood-table-resize.js spatial-zone-groups.js automatic-circles.js automatic-overlap.js grouping-cache.js contour-link-cache.js native-compute.js native-gt-reader.js native-distances.js native-predictions.js graph-context.js block-contact-queue.js interface-ux.js interface-ux.css prediction-candidates.js prediction-preparation.js prediction-settings.js profile-contact.js contact-registration.js prediction-display.js contact-label.js mechanical-contact.js neighborhood-groups.js hybrid-predictions.js prediction-distance-plan.js prediction-file.js neighborhood-order.js neighborhood-blocks.js neighborhood-panel.js metric-menu.js patch-reference.js gt-stream-json.js gt-file-read.js gt-leveling.js graph-model-file.js gt-bank-benchmark.js gt-progressive.js gt-geometry-export.js gt-json-stream.js gt-transforms.js gt-file-panel.js gt-table-resize.js gt-fast-geometry.js icp-extraction.js gt-geometry-panel.js global-predictions.js packet-cache.js gt-bank-learning.js gt-import.js gt-learning-data.js gt-collection.js gt-name-import.js gt-name-panel.js gt-workshop-parameters.js entry.js benchmark-external.html benchmark-external.js distance-benchmark.js benchmark-panel.js unlabeled-policy.js mixed-distances.js unlabeled-regions.js graph-learning.js learning-panel.js feature-external.html feature-external.js correspondence-geometry.js icp-classes.js icp-analysis.js icp-panel.js correspondence-filters.js consecutive-patches.js free-camera-controls.js feature-space.js layer-sync.js fragment-picking.js compare.html compare.css compare.js correspondence-analysis.js point-navigation.js patch-analysis.js patch-viewer.js cloud-import.js z-spacing.js options.html options.js display-settings.js index.html style.css app.js cloud-viewer.js cloud-slices.js scene-guides.js circle-analysis.js circle-viewer.js "$APP/Contents/Resources/web/"
cp -R assets "$APP/Contents/Resources/web/"
if [[ ${1:-} == --reuse-bundled-clouds ]]; then
  cmp clouds/catalog.json "$APP/Contents/Resources/web/clouds/catalog.json"
else
  cp -R clouds "$APP/Contents/Resources/web/"
fi
cp -R vendor "$APP/Contents/Resources/web/"
xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -c macos/PredictionCPU.cpp -o /private/tmp/tabula-prediction-cpu.o
xcrun clang++ -std=c++17 -O3 -ffp-contract=off -target arm64-apple-macosx13.0 -c macos/GTReader.cpp -o /private/tmp/tabula-gt-reader.o
COMPUTE_DIR=$(mktemp -d /private/tmp/tabula-compute-build.XXXXXX)
zsh macos/compile-compute.sh "$COMPUTE_DIR"
xcrun swiftc -O macos/Tabula.swift macos/PredictionMetal.swift macos/PredictionCPU.swift macos/GTReader.swift macos/Compute.swift "$COMPUTE_DIR"/*.o /private/tmp/tabula-prediction-cpu.o /private/tmp/tabula-gt-reader.o -import-objc-header macos/PredictionCPU.h -lc++ -o "$APP/Contents/MacOS/Tabula.next" -framework Cocoa -framework WebKit -framework Network -framework Metal -module-cache-path /private/tmp/tabula-swift-cache -target arm64-apple-macosx13.0
mv "$APP/Contents/MacOS/Tabula.next" "$APP/Contents/MacOS/Tabula"
STAGING=$(mktemp -d /private/tmp/tabula-build.XXXXXX)
ditto --norsrc "$APP" "$STAGING/$APP"
xattr -cr "$STAGING/$APP"
codesign --force --sign - "$STAGING/$APP"
codesign --verify --deep --strict "$STAGING/$APP"
cp "$STAGING/$APP/Contents/MacOS/Tabula" "$APP/Contents/MacOS/Tabula.next"
mv "$APP/Contents/MacOS/Tabula.next" "$APP/Contents/MacOS/Tabula"
mkdir -p "$APP/Contents/_CodeSignature"
cp "$STAGING/$APP/Contents/_CodeSignature/CodeResources" "$APP/Contents/_CodeSignature/CodeResources.next"
mv "$APP/Contents/_CodeSignature/CodeResources.next" "$APP/Contents/_CodeSignature/CodeResources"
ditto -c -k --keepParent --norsrc "$STAGING/$APP" Tabula-Mac.zip
