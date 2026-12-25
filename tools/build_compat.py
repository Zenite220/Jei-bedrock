#!/usr/bin/env python3
"""Builds the small behaviour pack for worlds with this port and the Mekanism add-on: crafting recipes that take Mekanism's
ingots, dusts... too, and a stonecutter swap between the twins of both mods. It is a pack of its own because a recipe that
names an item the world does not have is an error. Run after tools/build_bp.py."""
import json
import os
import re
import shutil
from itertools import combinations

from common import DATA, ROOT, load, load_tags

MI, OUT = "modern_industrialization", ROOT + "/compat/Mekanism_BP"
TAGS, MEK = load_tags(), load(f"{DATA}/mekanism.json")
own = lambda t: [i["id"] if isinstance(i, dict) else i for i in TAGS[t]]
known = {f"{MI}:{f[:-5]}" for d in ("items", "blocks") for f in os.listdir(f"{ROOT}/BP/{d}")}
shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT + "/recipes")
names, clashes, seen = set(), [], set()


def clash(rid, grid):
    """Mekanism already makes something else from the same items in the same places (or anywhere, if one of the two has no pattern). Java has the same doubles and lets the player choose; here its own recipe wins."""
    bag = lambda g: sorted(i for i in re.split("[,/+]", g) if i)
    hit = any(g == grid or (("+" in g + grid) and bag(g) == bag(grid)) for g in MEK["taken"])
    if hit:
        clashes.append(rid)
    return hit


def put(name, kind, body, station):
    name = name.replace("/", "_").replace(":", "_")
    assert name not in names, name
    names.add(name)
    json.dump({"format_version": "1.21.0", f"minecraft:{kind}": {"description": {"identifier": f"{MI}:mekanism_{name}"}, "tags": [station], "unlock": {"context": "AlwaysUnlocked"}, **body}}, open(f"{OUT}/recipes/{name}.json", "w"), separators=(",", ":"))


def variants(inputs):
    """Every way to swap at least one tagged ingredient for Mekanism's."""
    swap = {k: MEK["tags"][x["tag"]] for k, x in inputs.items() if x.get("tag") in MEK["tags"]}
    plain = {k: x["item"] if "item" in x else own(x["tag"])[0] for k, x in inputs.items()}
    for n in range(1, len(swap) + 1):
        for ks in combinations(swap, n):
            yield {**plain, **{k: swap[k][0] for k in ks}}


for r in load(f"{DATA}/recipes/crafting_shaped.json"):
    for n, key in enumerate(variants(r["key"])):
        if clash(r["id"], "/".join(",".join(key[c] if c != " " else "" for c in row) for row in r["pattern"])):
            continue
        if r["result"]["item"] in known and all(i.startswith(("minecraft:", "mekanism:")) or i in known for i in key.values()):
            put(f"{r['id']}_{n}", "recipe_shaped", {"pattern": r["pattern"], "key": {k: {"item": i} for k, i in key.items()}, "result": {"item": r["result"]["item"], "count": r["result"]["count"]}}, "crafting_table")
for r in load(f"{DATA}/recipes/crafting_shapeless.json"):
    for n, key in enumerate(variants(dict(enumerate(r["ingredients"])))):
        l = sorted(key.values())
        if (r["id"], *l) in seen or clash(r["id"], "+".join(l)):
            continue
        if r["result"]["item"] in known and all(i.startswith(("minecraft:", "mekanism:")) or i in known for i in l):
            put(f"{r['id']}_{n}", "recipe_shapeless", {"ingredients": [{"item": i, "count": l.count(i)} for i in dict.fromkeys(l)], "result": {"item": r["result"]["item"], "count": r["result"]["count"]}}, "crafting_table")
            seen.add((r["id"], *l))
swaps = 0
for t, theirs in MEK["tags"].items():
    if t in TAGS:
        for a, b in zip(own(t), theirs):
            if a in known:
                for x, y in ((a, b), (b, a)):
                    put(f"swap_{x}", "recipe_shapeless", {"ingredients": [{"item": x}], "result": {"item": y, "count": 1}}, "stonecutter")
                    swaps += 1
main = load(f"{ROOT}/BP/manifest.json")
V = main["header"]["version"]
json.dump({"format_version": 2,
           "header": {"name": "Modern Industrialization + Mekanism", "description": "Lets both add-ons share ingots, dusts, ores and blocks. Needs Modern Industrialization Complete and Mekanism for Bedrock (by NYX77BR).",
                      "uuid": "7b7e2c55-2f0d-4f5c-8b0c-0d5f0f7e41a3", "version": V, "min_engine_version": main["header"]["min_engine_version"]},
           "modules": [{"type": "data", "uuid": "e0a5b9d2-6c33-4a8e-9f4e-5d1a7c9b26f8", "version": V}],
           "dependencies": [{"uuid": main["header"]["uuid"], "version": V}], "metadata": main["metadata"]}, open(OUT + "/manifest.json", "w"), indent=2)
shutil.copyfile(f"{ROOT}/BP/pack_icon.png", OUT + "/pack_icon.png")
print(len(names) - swaps, "crafting recipes,", swaps, "swaps in the stonecutter; left to Mekanism:", sorted(set(clashes)))
