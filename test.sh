#!/bin/zsh
set -eu
cd "$(dirname "$0")"
mkdir -p build
swiftc -module-cache-path "$PWD/build/cache" src/Midi.swift src/Tone.swift test/AmpSwitch.swift -o build/test-amp-switch
build/test-amp-switch
node test/ui.cjs
