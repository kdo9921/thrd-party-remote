#!/bin/zsh
set -eu
cd "$(dirname "$0")"
mkdir -p build
swiftc -module-cache-path "$PWD/build/cache" src/Midi.swift src/Tone.swift test/AmpSwitch.swift -o build/test-amp-switch
build/test-amp-switch
node test/ui.cjs
swiftc -module-cache-path "$PWD/build/cache" src/ChatLogin.swift src/ChatGPT.swift test/Designer.swift -o build/test-designer
build/test-designer
node test/designer.cjs
