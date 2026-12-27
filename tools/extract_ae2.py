#!/usr/bin/env python3
"""Reads what this port needs to know about "Project Energistics", the Bedrock port of Applied Energistics 2, and writes data/ae2.json:
only ids, colours and the titles of its screens. No file of that add-on is copied (its art is CC BY-NC-SA 3.0). The recipes are those the
Java mod has for Applied Energistics 2 (data/modern_industrialization/recipe/compat/ae2 of the jar).

    python3 -I tools/extract_ae2.py /path/to/unpacked/ABK_BP /path/to/unpacked/ABK_RP .work/jar"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP, RP, JAR = sys.argv[1:4]
AE, MI = "applied_energistics_2:", "modern_industrialization:"
load = lambda f: json.load(open(f, encoding="utf-8"))
ids = {load(f)[k]["description"]["identifier"] for k, d in (("minecraft:item", "items"), ("minecraft:block", "blocks")) for f in glob.glob(f"{BP}/{d}/**/*.json", recursive=True)}
names = load(f"{JAR}/assets/modern_industrialization/lang/en_us.json")

# ---- its network: what a cable or a tunnel can be connected to
src = open(f"{BP}/scripts/defs.js", encoding="utf-8").read()
table = src[src.index("export const DEVICES = {"):]
devices = re.findall(r"^  'applied_energistics_2:([a-z0-9_]+)': \{", table[:table.index("\n};")], re.M)
assert len(devices) > 50 and all(AE + d in ids for d in devices), [d for d in devices if AE + d not in ids]
assert "COMPAT_UNITS_PER_AE = 2;" in src                   # 1 AE = 2 of the units add-ons exchange = 2 BE
COLOURS = ["white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime", "green", "cyan", "light_blue", "blue", "purple", "magenta", "pink"]
wires = {("" if c == "fluix" else c + "_") + "me_wire": c for c in ["fluix", *COLOURS]}
KINDS = ("glass", "covered", "smart", "covered_dense", "smart_dense")
assert all(f"{AE}{c}_{k}_cable" in ids for c in wires.values() for k in KINDS)

# ---- the recipes of the Java mod
tags = {f"ae2:{k}_cable": [f"{AE}{c}_{k}_cable" for c in wires.values()] for k in KINDS}
tags |= {f"c:dyes/{c}": [f"minecraft:{c}_dye"] for c in COLOURS}
tags |= {MI + "me_wires": [MI + w for w in wires], "c:silicon": [AE + "silicon"], "c:gems/diamond": ["minecraft:diamond"], "c:ingots/gold": ["minecraft:gold_ingot"], "c:gems/certus_quartz": [AE + "certus_quartz_crystal"]}
to_id = lambda i: AE + i[4:] if i.startswith("ae2:") else i


def some(x):
    l = tags[x["tag"]] if "tag" in x else [to_id(x["item"])]
    for i in l:
        assert not i.startswith(AE) or i in ids, i
    return l[0] if len(l) == 1 else l


def row(l, what):
    return [[some(x) if what else x["fluid"], x["amount"]] + ([x["probability"]] if x.get("probability", 1) != 1 else []) for x in l]


machines, craft, needs = {}, [], []
at = f"{JAR}/data/modern_industrialization/recipe/compat/ae2"
for f in sorted(glob.glob(at + "/**/*.json", recursive=True)):
    r, rid = load(f), "compat/ae2/" + os.path.relpath(f, at)[:-5]
    if r["type"] == "minecraft:crafting_shaped":
        cells = [c for line in r["pattern"] for c in line if c != " "]
        key = {c: some(v) for c, v in r["key"].items()}
        entry = {"id": rid, "pattern": r["pattern"], "key": key, "out": r["result"]["id"], "n": r["result"]["count"], "count": {c: cells.count(c) for c in key}}
        (needs if any(i.startswith(AE) for v in key.values() for i in ([v] if isinstance(v, str) else v)) else craft).append(entry)
        continue
    machines.setdefault(r["type"].split(":")[1], []).append([rid, r["eu"], r["duration"], row(r.get("item_inputs", []), 1), row(r.get("item_outputs", []), 1), row(r.get("fluid_inputs", []), 0), row(r.get("fluid_outputs", []), 0)])
# Java turns any tunnel of AE2 into the one for EU by using a superconductor cable on it. Here its tunnels are out of reach once they are placed.
machines["packer"].append(["compat/ae2/energy_p2p_tunnel", 8, 200, [[AE + "me_p2p_tunnel", 1], [MI + "superconductor_cable", 1, 0.0]], [[MI + "energy_p2p_tunnel", 1]], [], []])

# ---- its screens
hook = load(f"{RP}/ui/chest_screen.json")["small_chest_screen"]["modifications"]
screens = {m["value"]["requires"].replace("$new_container_title", "$mi_book_title"): m["value"]["$screen_content"] for m in hook}
other = load(f"{ROOT}/data/other_screens.json")
other["applied_energistics_2"] = screens
with open(f"{ROOT}/data/other_screens.json", "w") as f:
    json.dump(other, f, indent=1)
    f.write("\n")

with open(f"{ROOT}/data/ae2.json", "w") as f:
    json.dump({"wires": {w: {"cable": f"{AE}{c}_glass_cable", "name": names["item.modern_industrialization." + w]} for w, c in wires.items()},
               "tunnel": names["item.modern_industrialization.energy_p2p_tunnel"], "devices": [AE + d for d in devices],
               "takers": [AE + x for x in ("energy_acceptor", "controller", "charger", "inscriber")], "recipes": machines, "crafting": craft, "crafting_with_theirs": [r["id"] for r in needs]}, f, indent=1)
    f.write("\n")
print({k: len(v) for k, v in machines.items()}, len(craft), "crafting recipes,", len(needs), "that need items of AE2;", len(devices), "devices,", len(screens), "screens")
