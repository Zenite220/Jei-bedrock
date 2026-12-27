#!/usr/bin/env python3
"""Builds the small behaviour pack for worlds with this port and the Mekanism add-on: crafting recipes that take Mekanism's
ingots, dusts... too, Mekanism's own recipes with the items of this port, and a stonecutter swap between the twins of both mods. It is a pack of its own because a recipe that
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

# ---- the other way round: what Mekanism makes from ingots, dusts... also takes those of this port
grid = lambda pattern, key: "/".join(",".join((key[c].get("item") or key[c]["tag"]) if c != " " else "" for c in row) for row in pattern)
bag = lambda l: "+".join(sorted(x["item"] for x in l for _ in range(x.get("count", 1))))
mine, others = {}, 0
for f in os.listdir(f"{ROOT}/BP/recipes"):
    for kind, r in load(f"{ROOT}/BP/recipes/{f}").items():
        if kind == "minecraft:recipe_shaped":
            mine[grid(r["pattern"], r["key"])] = f
        elif kind == "minecraft:recipe_shapeless" and "crafting_table" in r["tags"]:
            mine[bag(r["ingredients"])] = f
twin = {}
for t, l in MEK["tags"].items():
    a = [i for i in own(t) if i in known] if t in TAGS else []
    if a:
        twin.update({m: a[min(n, len(a) - 1)] for n, m in enumerate(l)})
both = []
for rid, pattern, key, out, count in MEK["uses"]:
    items = list(key.values()) if pattern else key
    swap = sorted({x["item"] for x in items if x.get("item") in twin})
    for n in range(1, len(swap) + 1):
        for some in combinations(swap, n):
            new = lambda x: {**x, "item": twin[x["item"]]} if x.get("item") in some else x
            body = {"pattern": pattern, "key": {k: new(x) for k, x in key.items()}} if pattern else {"ingredients": [new(x) for x in key]}
            plain = all("item" in x for x in items)
            if plain and (grid(pattern, body["key"]) if pattern else bag(body["ingredients"])) in mine:
                both.append(rid)
                continue
            put("their_" + rid.split(":")[-1] + "".join("_" + i.split(":")[1] for i in some), "recipe_shaped" if pattern else "recipe_shapeless", {**body, "result": {"item": out, "count": count}}, "crafting_table")
            others += 1
swaps = 0
for t, theirs in MEK["tags"].items():
    if t in TAGS:
        for a, b in zip(own(t), theirs):
            if a in known:
                for x, y in ((a, b), (b, a)):
                    put(f"swap_{x}", "recipe_shapeless", {"ingredients": [{"item": x}], "result": {"item": y, "count": 1}}, "stonecutter")
                    swaps += 1
main, RP_ID = load(f"{ROOT}/BP/manifest.json"), "5d0f8a57-93c1-4d2e-8f6b-1c7be4a90d32"
V = main["header"]["version"]
json.dump({"format_version": 2,
           "header": {"name": "Modern Industrialization + Mekanism", "description": "Lets both add-ons share ingots, dusts, ores and blocks. Needs Modern Industrialization Complete and Mekanism for Bedrock (by NYX77BR).",
                      "uuid": "7b7e2c55-2f0d-4f5c-8b0c-0d5f0f7e41a3", "version": V, "min_engine_version": main["header"]["min_engine_version"]},
           "modules": [{"type": "data", "uuid": "e0a5b9d2-6c33-4a8e-9f4e-5d1a7c9b26f8", "version": V}],
           "dependencies": [{"uuid": main["header"]["uuid"], "version": V}, {"uuid": RP_ID, "version": V}], "metadata": main["metadata"]}, open(OUT + "/manifest.json", "w"), indent=2)
shutil.copyfile(f"{ROOT}/BP/pack_icon.png", OUT + "/pack_icon.png")
# ---- Mekanism has a recipe viewer of its own in the inventory and on the crafting table, at the same edge. There is no room for two, so this port's stays away there
RES = ROOT + "/compat/Mekanism_RP"
shutil.rmtree(RES, ignore_errors=True)
os.makedirs(RES + "/ui")
for f, space, end in (("inventory_screen", "crafting", ""), ("inventory_screen_pocket", "crafting_pocket", "_pocket")):
    json.dump({"namespace": space, **{x + end: {"$screen_content": f"{space}.recipe_inventory_screen_content{end}"} for x in ("inventory_screen", "crafting_screen")}}, open(f"{RES}/ui/{f}.json", "w"), indent=2)
json.dump({"format_version": 2, "header": {"name": "Modern Industrialization + Mekanism", "description": "Leaves the recipe list in the inventory to Mekanism.", "uuid": RP_ID, "version": V, "min_engine_version": main["header"]["min_engine_version"]},
           "modules": [{"type": "resources", "uuid": "c2f7be10-4a6d-47d8-b3a5-7e90d1f4682c", "version": V}], "metadata": main["metadata"]}, open(RES + "/manifest.json", "w"), indent=2)
shutil.copyfile(f"{ROOT}/BP/pack_icon.png", RES + "/pack_icon.png")
# ---- the pack for worlds with the port of Applied Energistics 2: ME wires on the crafting table
AE, AEP = load(f"{DATA}/ae2.json"), ROOT + "/compat/AE2_BP"
shutil.rmtree(AEP, ignore_errors=True)
os.makedirs(AEP + "/recipes")
os.makedirs(AEP + "/items")
for r in AE["crafting_with_theirs"]:
    (many, colours), = [(k, v) for k, v in r["key"].items() if isinstance(v, list)]          # all cables of one colour: they have no tag a recipe could use
    for c in colours:
        name = r["id"].replace("/", "_") + "_" + c.split(":")[1].replace("_glass_cable", "")
        json.dump({"format_version": "1.21.0", "minecraft:recipe_shaped": {"description": {"identifier": f"{MI}:{name}"}, "tags": ["crafting_table"], "unlock": [{"item": c}], "pattern": r["pattern"],
                   "key": {k: {"item": c if k == many else v} for k, v in r["key"].items()}, "result": {"item": r["out"], "count": r["n"]}}}, open(f"{AEP}/recipes/{name}.json", "w"), indent=2)
json.dump({"format_version": "1.21.0", "minecraft:item": {"description": {"identifier": f"{MI}:pack_for_ae2", "menu_category": {"category": "none"}}, "components": {"minecraft:icon": f"{MI}:wrench"}}}, open(AEP + "/items/pack_for_ae2.json", "w"), indent=2)      # tells the scripts that this pack is there
json.dump({"format_version": 2,
           "header": {"name": "Modern Industrialization + AE2", "description": "ME wires on the crafting table. Needs Modern Industrialization Complete and Project Energistics (by yuuki).",
                      "uuid": "2d1f0a64-7f5b-4a0e-9c1d-6a9b3e58c7d4", "version": V, "min_engine_version": main["header"]["min_engine_version"]},
           "modules": [{"type": "data", "uuid": "94c6e0b3-1a7d-4b52-8e2f-d30c5b7a61f8", "version": V}],
           "dependencies": [{"uuid": main["header"]["uuid"], "version": V}], "metadata": main["metadata"]}, open(AEP + "/manifest.json", "w"), indent=2)
shutil.copyfile(f"{ROOT}/BP/pack_icon.png", AEP + "/pack_icon.png")
print(len(os.listdir(AEP + "/recipes")), "crafting recipes with items of Applied Energistics 2")
print(len(names) - swaps - others, "crafting recipes of this port,", others, "of Mekanism (not:", ", ".join(sorted(set(both))) or "none", "- this port makes something else that way),", swaps, "swaps in the stonecutter; left to Mekanism:", sorted(set(clashes)))
