#!/bin/zsh
set -eu
cd "$(dirname "$0")"
mkdir -p build
node test/ui.cjs
