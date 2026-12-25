#!/usr/bin/env bash
# Prepares .work/ with every input the Python tools read. Nothing here is shipped in the add-on.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
W="${MI_WORK:-$ROOT/.work}"
mkdir -p "$W"/{jar,dump,vanilla,mcdata,dl,bedrock-vanilla-data,bedrock-schemas}
unzip -qo "$ROOT/source/Modern-Industrialization-2.5.14.jar" -d "$W/jar"
tar -xJf "$ROOT/source/mi-dump-2.5.14.tar.xz" -C "$W/dump"
cd "$W/dl"

(
  # Java 1.21.1 server: vanilla tags and recipes
  V=$(curl -fsS https://piston-meta.mojang.com/mc/game/version_manifest_v2.json \
      | python3 -Ic 'import json,sys; print(next(v["url"] for v in json.load(sys.stdin)["versions"] if v["id"]=="1.21.1"))')
  U=$(curl -fsS "$V" | python3 -Ic 'import json,sys; print(json.load(sys.stdin)["downloads"]["server"]["url"])')
  [ -f server.jar ] || curl -fsSo server.jar "$U"
  unzip -qoj server.jar 'META-INF/versions/1.21.1/server-1.21.1.jar'
  unzip -qo server-1.21.1.jar 'data/minecraft/tags/*' 'data/minecraft/recipe/*' -d "$W/vanilla/minecraft"
) &
(
  # NeoForge 21.1.268: common "c" tags and data maps
  [ -f neoforge.jar ] || curl -fsSo neoforge.jar \
    https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.268/neoforge-21.1.268-universal.jar
  unzip -qo neoforge.jar 'data/*/tags/*' 'data/*/data_maps/*' -d "$W/vanilla/neoforge"
) &
(
  npm pack --silent @minecraft/vanilla-data@1.26.70 @minecraft/bedrock-schemas@1.26.70 minecraft-data@3.120.0 >/dev/null
  tar -xzf minecraft-vanilla-data-*.tgz -C "$W/bedrock-vanilla-data" --strip-components=1
  tar -xzf minecraft-bedrock-schemas-*.tgz -C "$W/bedrock-schemas" --strip-components=1
  tar -xzf minecraft-data-*.tgz -C "$W/mcdata" --strip-components=3 \
    package/minecraft-data/data/bedrock/1.21.111 package/minecraft-data/data/pc/1.21.1
) &
for j in $(jobs -p); do wait "$j"; done
echo "Inputs ready in $W"
