#!/usr/bin/env python3
"""Reads what this port needs to know about the Mekanism add-on for Bedrock (by NYX77BR) and writes data/mekanism.json: only
ids, slot numbers and which items a slot takes. No file of that add-on is copied.

    BDS=/path/to/bedrock-server tools/extract_mekanism.py /path/to/unpacked/addon /path/to/ModernIndustrialization.jar

The folder holds Mekanism_BP and Mekanism_RP. Which items a machine takes is asked from the add-on itself, running on the server."""
import glob
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ADDON, JAR = sys.argv[1:3]
MI, MEK = "modern_industrialization", "mekanism:"
read = lambda f: json.load(open(f, encoding="utf-8-sig"))

ids = set()
for kind in ("blocks", "items"):
    for f in glob.glob(f"{ADDON}/Mekanism_BP/{kind}/**/*.json", recursive=True):
        ids.add(read(f)["minecraft:" + kind[:-1]]["description"]["identifier"])

# ---- the common item tags (c:...) both mods use in Java
SHAPES = {"ingots": ["{}_ingot"], "nuggets": ["{}_nugget"], "dusts": ["{}_dust"], "raw_materials": ["raw_{}"], "ores": ["{}_ore", "deepslate_{}_ore"], "storage_blocks": ["{}_block"]}
ODD = {"c:dusts/lapis": ["lapis_lazuli_dust"], "c:dusts/salt": ["salt"]}
tags = {}
for t in sorted(read(f"{ROOT}/data/tags.json")) + ["c:ingots/osmium", "c:ores/osmium", "c:raw_materials/osmium"]:
    shape, _, name = t.removeprefix("c:").partition("/")
    l = [MEK + i for i in ODD.get(t) or [x.format(name) for x in SHAPES.get(shape, [])] if MEK + i in ids]
    if t.startswith("c:") and l:
        tags[t] = l

# ---- its own crafting recipes made of such items only: tools/build_compat.py must not add a second result to them
common, taken, uses = {i for l in tags.values() for i in l}, set(), []
for f in glob.glob(f"{ADDON}/Mekanism_BP/recipes/**/*.json", recursive=True):
    for kind, r in read(f).items():
        if "crafting_table" not in (r.get("tags", []) if isinstance(r, dict) else []):
            continue
        item = lambda x: x if isinstance(x, str) else x.get("item", "tag:" + str(x.get("tag")))
        if kind == "minecraft:recipe_shaped":
            g = "/".join(",".join(item(r["key"][c]) if c != " " else "" for c in row) for row in r["pattern"])
        else:
            g = "+".join(sorted(item(x) for x in r["ingredients"] for _ in range(x.get("count", 1) if isinstance(x, dict) else 1)))
        parts = set(re.split("[,/+]", g)) - {""}
        if parts <= common:
            taken.add(g)
        # what it makes from such items, for tools/build_compat.py; blocks from ingots and the like exist in both mods anyway
        if parts & common and item(r["result"]) not in common:
            uses.append([r["description"]["identifier"], r["pattern"] if "shaped" in kind else None, r["key"] if "shaped" in kind else [x if isinstance(x, dict) else {"item": x} for x in r["ingredients"]],
                         item(r["result"]), r["result"].get("count", 1) if isinstance(r["result"], dict) else 1])

# ---- the recipes for Mekanism in the jar; the add-on names a few items the other way round
def bedrock(i):
    j = re.sub(r"^mekanism:dust_(.+)", r"mekanism:\1_dust", i)
    assert not j.startswith(MEK) or j in ids, i
    return j


recipes = {}
with zipfile.ZipFile(JAR) as z:
    for n in sorted(z.namelist()):
        if "/recipe/compat/mekanism/" in n and n.endswith(".json"):
            r = json.loads(z.read(n))
            one = lambda x: x if isinstance(x, list) else [x]
            ing = lambda x: [(lambda l: l[0] if len(l) == 1 else l)(tags[x["tag"]] if "tag" in x else [bedrock(x["item"])]), x["amount"]] + ([x["probability"]] if x.get("probability", 1) != 1 else [])
            out = lambda x: [bedrock(x["item"]), x["amount"]] + ([x["probability"]] if x.get("probability", 1) != 1 else [])
            recipes.setdefault(r["type"].split(":")[1], []).append(
                ["compat/mekanism/" + n.split("/recipe/compat/mekanism/")[1][:-5], r["eu"], r["duration"], [ing(x) for x in one(r["item_inputs"])], [out(x) for x in one(r["item_outputs"])], [], []])

# ---- which slot of which machine takes what
ASK = """
import { MACHINES as _M, INFUSE_SOURCES as _I } from "./machine.js";
import { CH as _C } from "./chem.js";
import { FACTORIES as _F } from "./factory.js";
import { system as _s } from "@minecraft/server";
_s.runTimeout(() => {
  const say = (...x) => console.warn("DUMP " + JSON.stringify(x));
  const list = (id, k, l) => { const u = [...new Set(l.filter(Boolean))]; for (let i = 0; i < u.length; i += 25) say(id, k, u.slice(i, i + 25)); };
  for (const [id, m] of Object.entries(_M)) { list(id, 3, m.recipes.map((r) => r.input)); list(id, 4, Object.keys(m.sources ?? _I)); }
  for (const [id, c] of Object.entries(_C)) { list(id, 3, c.rec.map((r) => r.in)); if (c.ext) list(id, 16, c.rec.map((r) => r.in2)); say(id, "out", c.ext ? [7, 17] : [7]); }
  for (const id of Object.keys(_M)) say(id, "out", [7]);
  for (const [id, f] of Object.entries(_F)) say(id, "factory", [f.kind, f.n]);
  console.warn("DUMP END");
}, 100);
"""
g = {"__file__": f"{ROOT}/tools/tests/run_bds.py", "__name__": "run_bds"}
exec(compile(open(g["__file__"]).read().split("\njobs = ")[0], "run_bds", "exec"), g)
with tempfile.TemporaryDirectory() as tmp:
    shutil.copytree(ADDON, tmp + "/a")
    liquids = f"{tmp}/a/Mekanism_BP/scripts/liquids.js"        # version 3.0.0 calls an event that no longer exists and stops there
    s = open(liquids).read()
    open(liquids, "w").write(s.replace("beforeEvents.itemUseOn.subscribe", "beforeEvents.itemUseOn?.subscribe"))
    open(f"{tmp}/a/Mekanism_BP/scripts/main.js", "a").write(ASK)
    os.environ["MEKANISM"] = tmp + "/a"
    log = g["start"](g["prepare"]("mekanism_dump.js", 21500), 0, "DUMP END")
ours = lambda l: sorted(i for i in l if i.split(":")[0] in ("minecraft", "mekanism", "mekanismgenerators", "mekanismtools", MI))
machines, factories = {}, {}
for a, k, l in (json.loads(x) for x in re.findall(r"DUMP (\[.*\])", log)):
    if k == "factory":
        factories[a] = l
    elif k == "out":
        machines.setdefault(a, {})["out"] = l
    else:
        machines.setdefault(a, {}).setdefault("in", {}).setdefault(str(k), []).extend(l)
assert len(machines) > 15 and len(factories) == 16, log[-3000:]
for m in machines.values():
    m["in"] = {k: ours(l) for k, l in m.get("in", {}).items() if ours(l)}
version = ".".join(map(str, read(f"{ADDON}/Mekanism_BP/manifest.json")["header"]["version"]))
json.dump({"version": version, "tags": tags, "taken": sorted(taken), "uses": sorted(uses), "recipes": recipes, "machines": machines, "factories": factories}, open(f"{ROOT}/data/mekanism.json", "w"), indent=1)
print(version, len(tags), "tags,", sum(map(len, recipes.values())), "recipes,", len(machines), "machines,", len(factories), "factories,", len(uses), "crafting recipes with shared items")
