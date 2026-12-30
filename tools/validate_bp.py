#!/usr/bin/env python3
"""Check that the behaviour pack fits together and matches the resource pack. Usage: python3 -I tools/validate_bp.py .
The server's own content log (tests/run_server.py) checks the component syntax."""
import json
import re
import sys
from pathlib import Path

root = Path(sys.argv[1])
bp, rp = root / "BP", root / "RP"
load = lambda p: json.loads(p.read_text(encoding="utf-8"))
checks = problems = 0


def check(name, wrong):
    global checks, problems
    wrong = list(wrong)
    checks += 1
    problems += bool(wrong)
    if wrong:
        print("FAIL", name + ":", "; ".join(map(str, wrong[:8])))


docs = {p.relative_to(bp).as_posix(): load(p) for p in bp.rglob("*.json")}
items = {d["minecraft:item"]["description"]["identifier"]: d["minecraft:item"]["components"] for n, d in docs.items() if n.startswith("items/")}
blocks = {d["minecraft:block"]["description"]["identifier"]: d["minecraft:block"] for n, d in docs.items() if n.startswith("blocks/")}
icons = load(rp / "textures/item_texture.json")["texture_data"]
tiles = load(rp / "textures/terrain_texture.json")["texture_data"]
lang = {m[1] for m in re.finditer(r"^([^#=\s]+)=", (rp / "texts/en_US.lang").read_text(encoding="utf-8"), re.M)}
models = {g["description"]["identifier"] for p in (rp / "models").rglob("*.json") for g in load(p).get("minecraft:geometry", [])}
scripts = {p: p.read_text(encoding="utf-8") for p in (bp / "scripts").rglob("*.js")}
b, r = docs["manifest.json"], load(rp / "manifest.json")


def icon(c):
    i = c.get("minecraft:icon", {})
    return i if isinstance(i, str) else i.get("texture") or i.get("textures", {}).get("default")


check("item icons", (f"{n}: {icon(c)}" for n, c in items.items() if icon(c) not in icons))
check("item names", (f"{n}: {c['minecraft:display_name']['value']}" for n, c in items.items() if c["minecraft:display_name"]["value"] not in lang))
check("block names", (n for n in blocks if f"tile.{n}.name" not in lang))
check("block textures", (f"{n}: {m['texture']}" for n, d in blocks.items() for m in d["components"]["minecraft:material_instances"].values() if m["texture"] not in tiles))
check("block models", (n for n, d in blocks.items() if d["components"]["minecraft:geometry"]["identifier"] not in models))
check("loot tables", (n for n, d in blocks.items() if not (bp / d["components"]["minecraft:loot"]).exists()))
check("block sounds", (n for n in blocks if n not in load(rp / "blocks.json")))
check("at most 16 values per block state", (n for n, d in blocks.items() if any(len(v) > 16 for v in d["description"].get("states", {}).values())))
check("resource pack dependency", [] if any(d.get("uuid") == r["header"]["uuid"] and d["version"] == r["header"]["version"] for d in b["dependencies"]) else ["missing"])
ids = [m["uuid"] for d in (b, r) for m in (d["header"], *d["modules"])]
check("different uuids", (i for i in ids if ids.count(i) > 1))
check("script entry", (m["entry"] for m in b["modules"] if m["type"] == "script" and not (bp / m["entry"]).exists()))
check("script imports", (f"{p.name}: {m}" for p, t in scripts.items() for m in re.findall(r'from "(\./[^"]+)"', t) if not (p.parent / m).exists()))
check("only the stable API", (p.name for p, t in scripts.items() if re.search(r'from "(?!\./|@minecraft/server(-ui)?")', t)))
keys = {k.replace("${NS}", "modularrouters") for t in scripts.values() for k in re.findall(r'translate: `(\$\{NS\}\.[\w.]+)`', t)}
check("translation keys in scripts", (k for k in sorted(keys) if k not in lang))
check("container size", (n for n, d in blocks.items() if d["components"]["minecraft:block_entity"]["container"]["slot_count"] != 22))
print(f"BP: {checks} checks, {problems} problems ({len(items)} items, {len(blocks)} blocks, {len(keys)} script text keys)")
sys.exit(bool(problems))
