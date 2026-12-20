#!/bin/zsh
set -eu
cd "$(dirname "$0")"
mkdir -p build
swiftc -module-cache-path "$PWD/build/cache" src/Storage.swift test/StorageTests.swift -o build/test-storage
build/test-storage
swiftc -module-cache-path "$PWD/build/cache" src/Language.swift src/Midi.swift src/Tone.swift test/AmpSwitch.swift -o build/test-amp-switch
build/test-amp-switch
swiftc -module-cache-path "$PWD/build/cache" src/Language.swift src/ChatLogin.swift src/ChatGPT.swift test/Designer.swift -o build/test-designer
build/test-designer
for locale in ko-KR en-US; do
  THR_TEST_LOCALE=$locale node test/ui.cjs
  THR_TEST_LOCALE=$locale node test/designer.cjs
done
