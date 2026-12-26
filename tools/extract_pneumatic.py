#!/usr/bin/env python3
"""Reads what this port needs to know about the PneumaticCraft add-on for Bedrock and writes data/pneumatic.json: only ids, slot
numbers and which items a slot takes. No file of that add-on (GPL-3.0) is copied.

    python3 -I tools/extract_pneumatic.py /path/to/unpacked/BP"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP, NS = sys.argv[1], "pneumaticcraft:"
text = lambda f: open(f"{BP}/scripts/{f}.js", encoding="utf-8").read()
names = lambda kind: {os.path.basename(f)[:-5] for f in glob.glob(f"{BP}/{kind}/*.json")}
items, blocks = names("items") | names("blocks"), names("blocks")


def objects(s, start):
    """The text of the {...} that begins at `start`."""
    depth = 0
    for i in range(start, len(s)):
        depth += {"{": 1, "}": -1}.get(s[i], 0)
        if not depth:
            return s[start:i + 1]


def table(src, name):
    m = re.search(name + r"=\{", src)
    return re.findall(r'(?:^|[{,])"?([a-z_:0-9]+)"?:', objects(src, m.end() - 1))


r = text("generated/recipes")
r = objects(r, r.index("RECIPES={") + 8)
R = json.loads(re.sub(r"([\[:,])\.(\d)", r"\g<1>0.\2", re.sub(r"([{,])([A-Za-z_]\w*):", r'\1"\2":', r)).replace("!0", "true").replace("!1", "false"))
flat = lambda l: sorted({i for x in l for i in x["items"]})
own = lambda *l: [NS + i for i in l]

# ---- the fluids both mods have; Java lets them through each other by common fluid tags
FLUIDS = {"oil": "crude_oil", "diesel": "diesel", "biodiesel": "biodiesel", "ethanol": "ethanol", "lubricant": "lubricant", "vegetable_oil": "plant_oil"}
buckets = {f"{NS}{k}_bucket": f"modern_industrialization:{v}" for k, v in FLUIDS.items()}
fuel = [f if f == "lava" else k for k in [*FLUIDS, "lava"] for f in [k] if k in R["fuels"]]
to_ours = lambda k: f"minecraft:{k}" if k in ("water", "lava") else buckets[f"{NS}{k}_bucket"]

# ---- its machines: "in": [[slots, items it takes or null for everything, at most so many in a slot]], "out": slots, "tank": the
# fluids of this port it takes (null: all) if it has a slot that empties and fills buckets (0) and one for the result (1)
burn = [i for i in table(text("core/inventory"), "BURN_TIME") if not i.endswith("_bucket") and i != "minecraft:dried_kelp"] + own("glycerol")
chamber = flat(x for q in R["pressure_chamber"] for x in q["inputs"])
fluid_items = ["minecraft:bucket", "minecraft:water_bucket", "minecraft:lava_bucket", "minecraft:milk_bucket", *sorted(own(*(i for i in items if i.endswith("_bucket"))))]
tank = lambda fluids=None: {"in": [[[0], fluid_items]], "out": [1], "tank": fluids}
every = lambda n, ids=None, **k: {"in": [[list(range(n)), ids]], "out": list(range(n)), **k}
one = lambda ids, out=(0,), cap=64: {"in": [[[0], ids, cap] if cap != 64 else [[0], ids]], "out": list(out)}
M = {
    **{t: tank() for t in ("small_tank", "medium_tank", "large_tank", "huge_tank")},
    **{t: tank([to_ours(f) for f in fuel]) for t in ("liquid_compressor", "advanced_liquid_compressor", "kerosene_lamp")},
    "reinforced_chest": every(36, no=own("reinforced_chest", "smart_chest")),
    "smart_chest": every(72, no=own("reinforced_chest", "smart_chest")),
    "omnidirectional_hopper": every(5),
    "air_compressor": one(burn), "advanced_air_compressor": one(burn),
    "thermopneumatic_processing_plant": one(flat(q["itemIn"] for q in R["thermo_plant"] if "itemIn" in q), [1]),
    "fluid_mixer": {"in": [], "out": [0]},
    "pressure_chamber_interface": one(chamber),
    "charging_station": one(own(*table(text("core/itemair"), "ITEM_AIR")), cap=1),
    "assembly_controller": one(own(*sorted(i for i in items if i.startswith("assembly_program_"))), cap=1),
    "uv_light_box": {"in": [[[0], own("empty_pcb"), 1]], "out": [1], "pcb": "etchProgress"},
    "etching_tank": {"in": [[list(range(25)), own("empty_pcb"), 1]], "out": [25], "down": [26], "up": [26], "pcb": "successChance"},
    "sentry_turret": {"in": [[list(range(4)), own(*sorted(i for i in items if i.startswith("gun_ammo"))), 1]], "out": list(range(4))},
    "gas_lift": one(own("drill_pipe")),
    "air_cannon": one(None),
    "pressurized_spawner": one(own("spawner_core"), cap=1), "vacuum_trap": one(own("spawner_core"), cap=1),
}
for k, m in M.items():
    assert k in blocks, k
    for x in m["in"]:
        assert all(not i.startswith(NS) or i[len(NS):] in items for i in x[1] or []), (k, [i for i in x[1] if i[len(NS):] not in items])
power = sorted(NS + i for i in re.findall(r'(?:^|[{,])id:"([a-z_]+)"', text("machines/energy")) if i in blocks) or own("flux_compressor", "electric_compressor", "pneumatic_dynamo", "pneumatic_generator")

# ---- recipes of this port for its materials. Java has none; the amounts follow recipes of the same kind in both mods.
MI = "modern_industrialization:"
recipes = {
    "implosion_compressor": [["compat/pneumaticcraft/implosion_compressor/compressed_iron_ingot", 1, 10, [["minecraft:iron_ingot", 16], [MI + "industrial_tnt", 1]], [[NS + "ingot_iron_compressed", 16]], [], []],
                             ["compat/pneumaticcraft/implosion_compressor/compressed_iron_block", 1, 10, [["minecraft:iron_block", 4], [MI + "industrial_tnt", 1]], [[NS + "compressed_iron_block", 4]], [], []]],
    "assembler": [["compat/pneumaticcraft/assembler/compressed_iron_gear", 8, 200, [[NS + "ingot_iron_compressed", 4], ["minecraft:iron_ingot", 1]], [[NS + "compressed_iron_gear", 1]], [], []]],
    "vacuum_freezer": [["compat/pneumaticcraft/vacuum_freezer/plastic", 16, 100, [], [[NS + "plastic", 1]], [[MI + "polyethylene", 250]], []]],
}
manifest = json.load(open(f"{BP}/manifest.json", encoding="utf-8-sig"))
out = {"version": manifest["header"]["version"], "tags": {"c:nuggets/copper": own("copper_nugget")}, "buckets": buckets, "power": power, "machines": {NS + k: v for k, v in M.items()}, "recipes": recipes}
with open(f"{ROOT}/data/pneumatic.json", "w") as f:
    json.dump(out, f, indent=1)
print({k: len(v) for k, v in out.items()}, power)
