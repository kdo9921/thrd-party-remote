#!/bin/zsh
set -eu
cd "$(dirname "$0")"
bundle="${THR_BUNDLE:-My THR Remote.app}"
app="$bundle/Contents"
mkdir -p "$app/MacOS" "$app/Resources/web" build
swiftc -module-cache-path "$PWD/build/cache" src/*.swift -o "$app/MacOS/Studio"
cp web/* "$app/Resources/web/"
cp Info.plist "$app/"
if [[ -f Studio.icns ]]; then cp Studio.icns "$app/Resources/"; fi
codesign -fs - "$bundle"
codesign --verify --deep --strict "$bundle"
