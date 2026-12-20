#!/bin/zsh
set -eu
cd "$(dirname "$0")"
name=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleName' Info.plist)
executable=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' Info.plist)
bundle="${THR_BUNDLE:-$name.app}"
app="$bundle/Contents"
mkdir -p "$app/MacOS" "$app/Resources/web" build
swiftc -module-cache-path "$PWD/build/cache" src/*.swift -o "$app/MacOS/$executable"
cp web/* "$app/Resources/web/"
cp -R locales/*.lproj "$app/Resources/"
cp Info.plist "$app/"
if [[ -f Studio.icns ]]; then cp Studio.icns "$app/Resources/"; fi
codesign -fs - "$bundle"
codesign --verify --deep --strict "$bundle"
