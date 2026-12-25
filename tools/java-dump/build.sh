#!/usr/bin/env bash
# usage: build.sh <prepared NeoForge 21.1.268 server dir> <output dir>      (see README.md)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; NF="$(realpath "$1")"; mkdir -p "$2"; OUT="$(realpath "$2")"
cd "$NF"; unset _JAVA_OPTIONS
MC=libraries/net/minecraft/server/1.21.1-20240808.144430/server-1.21.1-20240808.144430-srg.jar
CP="libraries/net/neoforged/neoforge/21.1.268/neoforge-21.1.268-server.jar:$(find libraries -name '*.jar' | grep -v -e '/minecraft/' -e fatjar | tr '\n' ':')mods/mi.jar:mods/guideme.jar:$MC:dl/META-INF/jarjar/GrandPower-3.0.0.jar"
rm -rf "$OUT"/{mod,launch}; mkdir -p "$OUT"/{mod,launch,json}
javac -nowarn -proc:none -cp "$CP" -d "$OUT/launch" "$HERE"/launch/midumpl/*.java
cp -r "$HERE/launch/META-INF" "$OUT/launch/"; jar cf "$OUT/launch.jar" -C "$OUT/launch" .
javac -nowarn -proc:none -cp "$CP" -d "$OUT/mod" "$HERE"/mod/midump/*.java
cp -r "$HERE/mod/META-INF" "$OUT/mod/"; jar cf mods/midump.jar -C "$OUT/mod" .
sed "s#@OUT@#$OUT#" "$HERE/args.txt" > "$OUT/args.txt"
timeout 250 java -Dmidump.out="$OUT/json" @"$OUT/args.txt" --gameDir "$NF" nogui > "$OUT/run.log" 2>&1 || { tail -20 "$OUT/run.log"; exit 1; }
grep DUMPED "$OUT/run.log"
