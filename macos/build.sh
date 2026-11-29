#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
APP="Tabula.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp macos/Info.plist "$APP/Contents/Info.plist"
python3 -c 'from server import prepare_catalog; prepare_catalog()'
cp ./*.html ./*.css "$APP/Contents/Resources/web/"
cp -R src "$APP/Contents/Resources/web/"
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
