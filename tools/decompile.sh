#!/usr/bin/env bash
# Decompiles the mod's classes into .work/src for reading game logic (Vineflower 1.10.1). Run fetch_inputs.sh first.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; W="${MI_WORK:-$ROOT/.work}"
mkdir -p "$W/src" "$W/dl"
[ -f "$W/dl/vineflower.jar" ] || curl -fsSo "$W/dl/vineflower.jar" \
  https://maven.neoforged.net/releases/org/vineflower/vineflower/1.10.1/vineflower-1.10.1.jar
java -jar "$W/dl/vineflower.jar" -log=ERROR "$ROOT/source/Modern-Industrialization-2.5.14.jar" "$W/src"
echo "Decompiled $(find "$W/src" -name '*.java' | wc -l) files into $W/src"
