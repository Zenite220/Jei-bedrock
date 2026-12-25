#!/usr/bin/env python3
"""Writes a throw-away behaviour pack that registers every block and item with the converted RP assets.

It exists only to let a Bedrock server validate the Phase 1 output (geometry names, material instances, icons,
state counts). It has no gameplay and is never shipped.   usage: smoke_pack.py <output dir>
"""
import collections
import sys

from common import *

out = sys.argv[1]
R, B, I, M = (load(f"{DATA}/{n}.json") for n in ("render", "blocks", "items", "machines"))
perms = collections.Counter()
FV = "1.26.70"


def mats(d):
    return {k: {"texture": t, "render_method": "alpha_test"} for k, t in d.items()}


for s, b in B.items():
    r = R.get("block:" + s)
    if not r or r["kind"] == "pipe":
        continue
    desc = {"identifier": f"{MI}:{s}", "menu_category": {"category": "construction"}}
    comp = {"minecraft:destructible_by_mining": {"base_time_to_destroy": b["hardness"]}, "minecraft:map_color": b["mapColor"]}
    ps, count = [], 1
    if r["kind"] == "machine":
        m = M[s]
        o, c = r["overlays"], R["casings"][short(r["casing"])]
        states = {}
        desc["traits"] = {"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"]}}
        count = 4
        for i, (d, rot) in enumerate((("north", 0), ("west", 90), ("south", 180), ("east", 270))):
            ps.append({"condition": f"query.block_state('minecraft:cardinal_direction') == '{d}'", "components": {"minecraft:transformation": {"rotation": [0, rot, 0]}}})
        base = {"*": c["side"], "casing_side": c["side"], "casing_top": c["top"], "casing_bottom": c["bottom"], **o["idle"],
                **{k: o[k] for k in ("output", "item_auto", "fluid_auto") if k in o}}
        vis = {}
        for f in ("front", "back", "left", "right", "top", "bottom"):
            vis["overlay_" + f] = f in o["idle"] or f in o["active"]
            for k in ("output", "item_auto", "fluid_auto"):
                vis[f"{k}_{f}"] = False
        for f in ("front", "back", "left", "right", "top", "bottom"):
            base.setdefault(f, c["side"])
        orient = m["orientation"]
        if m.get("hasActiveState"):
            states["mi:active"] = [False, True]
            ps.append({"condition": "query.block_state('mi:active')", "components": {"minecraft:material_instances": mats({**base, **o["active"]})}})
        if orient["hasOutput"]:
            states["mi:output"] = list(range(6))
            for i, f in enumerate(("front", "back", "left", "right", "top", "bottom")):
                vis["output_" + f] = f"query.block_state('mi:output') == {i}"
                for k, h in (("item_auto", "hasExtractItems"), ("fluid_auto", "hasExtractFluids")):
                    if orient[h]:
                        vis[f"{k}_{f}"] = f"query.block_state('mi:output') == {i} && query.block_state('mi:{k}')"
        for k, h in (("item_auto", "hasExtractItems"), ("fluid_auto", "hasExtractFluids")):
            if orient[h]:
                states["mi:" + k] = [False, True]
        n = 5 if m.get("casingUpgrades") else len(R["casings"]) + 1 if "hatchInput" in m or "hatch" in s else 1
        if n > 1:
            states["mi:casing_a"] = list(range(min(n, 16)))
            if n > 16:
                states["mi:casing_b"] = [False, True]
        for v in states.values():
            count *= len(v)
        desc["states"] = states
        comp["minecraft:geometry"] = {"identifier": r["geometry"], "bone_visibility": vis}
        comp["minecraft:material_instances"] = mats(base)
    else:
        comp["minecraft:geometry"] = {"identifier": r["geometry"]}
        comp["minecraft:material_instances"] = mats(r["materials"])
    perms[r["kind"]] += count
    dump_pretty(f"{out}/blocks/{s}.json", {"format_version": FV, "minecraft:block": {"description": desc, "components": comp, **({"permutations": ps} if ps else {})}})
for p, t in R["pipes"].items():
    masks = [{"condition": " && ".join(("" if m >> i & 1 else "!") + f"query.block_state('mi:{d}')" for i, d in enumerate(("down", "up", "north", "south", "west", "east"))),
              "components": {"minecraft:geometry": {"identifier": f"geometry.mi.pipe.m{m}"}}} for m in range(64)]
    dump_pretty(f"{out}/blocks/{p}.json", {"format_version": FV, "minecraft:block": {
        "description": {"identifier": f"{MI}:{p}", "states": {f"mi:{d}": [False, True] for d in ("down", "up", "north", "south", "west", "east")}},
        "components": {"minecraft:geometry": {"identifier": "geometry.mi.pipe.m0"}, "minecraft:material_instances": mats({"*": t["pipe"], "center": t["pipe"]})}, "permutations": masks}})
    perms["pipe"] += 64
for i, ic in R["icons"].items():
    if "block:" + i in R or i in R["pipes"]:
        continue
    dump_pretty(f"{out}/items/{i}.json", {"format_version": FV, "minecraft:item": {"description": {"identifier": f"{MI}:{i}", "menu_category": {"category": "items"}},
                "components": {"minecraft:icon": ic, "minecraft:max_stack_size": I[i].get("maxStack", 64), "minecraft:display_name": {"value": f"item.{MI}:{i}.name"}}}})
write(out + "/scripts/main.js", """import { world, system, BlockTypes, ItemTypes, BlockPermutation } from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(() => {
  const mi = (l) => l.filter((x) => x.id.startsWith("modern_industrialization:"));
  let bad = 0;
  for (const b of mi(BlockTypes.getAll())) { try { BlockPermutation.resolve(b.id); } catch (e) { bad++; console.warn("BAD " + b.id + " " + e); } }
  console.warn("SMOKE blocks=" + mi(BlockTypes.getAll()).length + " items=" + mi(ItemTypes.getAll()).length + " bad=" + bad);
  console.warn("PROBE END");
});
""")
dump_pretty(out + "/manifest.json", {"format_version": 2, "header": {"name": "MI smoke test", "description": "temporary", "uuid": "6b1f7a52-93c1-4a0e-8a43-0f0d1f3f9a01", "version": [1, 0, 0], "min_engine_version": [1, 26, 70]},
    "modules": [{"type": "data", "uuid": "0a3a7d36-0c62-4e0c-9a3f-1f0a5a5d7e02", "version": [1, 0, 0]}, {"type": "script", "language": "javascript", "entry": "scripts/main.js", "uuid": "4d2d5d3b-5a0c-4c61-8c5e-9b7f3c0b6e03", "version": [1, 0, 0]}],
    "dependencies": [{"module_name": "@minecraft/server", "version": "2.12.0"}]})
print("planned permutations", dict(perms), "total", sum(perms.values()))
