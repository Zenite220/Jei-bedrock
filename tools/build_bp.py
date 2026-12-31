#!/usr/bin/env python3
"""Generates the behaviour pack definitions (BP/) and script data (BP/scripts/data) from data/*.json and RP/.

Hand-written files (BP/scripts/** outside data/, BP/pack_icon.png) are left alone.   usage: build_bp.py
"""
import collections
import re
import shutil

from PIL import Image

from common import *
import geometry as geo
from build_world import build_world
import jei_layout
from ui_layout import NAMELESS, SCRIPT_TEXTS, layouts, display_items, screen_texts

BP = os.path.join(ROOT, "BP")
FV = "1.26.70"
VERSION = [1, 29, 0]
R, B, I, M, F, P, MISC, TAGS, MB = (load(f"{DATA}/{n}.json") for n in ("render", "blocks", "items", "machines", "fluids", "pipes", "misc", "tags", "multiblocks"))
TAGS = load_tags()
SIDES = ("front", "back", "left", "right", "top", "bottom")      # values of mi:output; without facing: north, south, west, east, up, down
DIRS = ("down", "up", "north", "south", "west", "east")

for d in ("blocks", "items", "entities", "loot_tables", "scripts/data", "recipes", "features", "feature_rules", "trading"):
    shutil.rmtree(f"{BP}/{d}", ignore_errors=True)
for d in ("entity", "render_controllers"):
    shutil.rmtree(f"{RP}/{d}", ignore_errors=True)

perms = collections.Counter()
ORES = {}
TOOL_LOOT = []                                         # blocks whose loot table asks for a tool: nothing drops in an explosion unless a script does it
TIERS = ("stone", "copper", "iron", "diamond", "netherite")


def mats(d, extra=None):
    return {k: {"texture": t, "render_method": "alpha_test", **(extra or {})} for k, t in d.items()}


def cond(state, value):
    v = f"'{value}'" if isinstance(value, str) else str(value)
    if isinstance(value, bool):
        return ("" if value else "!") + f"query.block_state('{state}')"
    return f"query.block_state('{state}') == {v}"


def mining(s, b):
    c = {"minecraft:destructible_by_mining": {"base_time_to_destroy": b["hardness"]}, "minecraft:destructible_by_explosion": {"explosion_resistance": b["resistance"]},
         "minecraft:map_color": b["mapColor"]}
    tags = []
    if "mineable/pickaxe" in b.get("tools", []):
        tags.append("minecraft:is_pickaxe_item_destructible")
        if "needs_stone_tool" in b["tools"]:
            tags.append("minecraft:stone_tier_destructible")
    if tags:
        c["minecraft:tags"] = tags
    return c


def item_entry(item):
    return {"type": "item", "name": item}


def loot(s, b):
    """Java loot: needs a pickaxe of stone tier or better when requiresTool is set."""
    drop = b.get("drop")
    if drop == "self" and not b.get("requiresTool"):
        return None                                   # engine default
    path = f"loot_tables/blocks/{s}.json"
    if drop == "self_with_contents" or drop is None:
        table = {"pools": []}                         # dropped by script, contents included
    else:
        tool = []
        if b.get("requiresTool"):
            tool = [{"condition": "match_tool", "minecraft:match_tool_filter_all": ["minecraft:is_pickaxe"]}]
            if "needs_stone_tool" in b["tools"]:
                tool.append({"condition": "match_tool", "minecraft:match_tool_filter_any": [f"minecraft:{t}_tier" for t in TIERS]})
        if drop != "self":
            ORES[s] = [f"{MI}:{s}" if drop["silkTouch"] == f"{MI}:{s}" else drop["silkTouch"], drop["else"], b["ore"].get("xp", [0, 0]) if isinstance(b.get("ore"), dict) else [0, 0],
                       int(bool(b.get("requiresTool"))) + int("needs_stone_tool" in b["tools"])]
            table = {"pools": []}                     # silk touch and fortune need a script: loot conditions cannot be negated
            dump_pretty(f"{BP}/{path}", table)
            return path
        pools = [{"rolls": 1, "conditions": tool, "entries": [item_entry(f"{MI}:{s}")]}]
        table = {"pools": pools}
        TOOL_LOOT.append(s)
    dump_pretty(f"{BP}/{path}", table)
    return path


def block(s, desc, comp, ps=None, count=1, kind="cube"):
    if not re.fullmatch(r"[a-z0-9_]+", s):
        raise ValueError(s)
    perms[kind] += count
    comp = {k: v for k, v in comp.items() if v is not None}
    dump_pretty(f"{BP}/blocks/{s}.json", {"format_version": FV, "minecraft:block": {
        "description": {"identifier": f"{MI}:{s}", **desc}, "components": comp, **({"permutations": ps} if ps else {})}})


# ---------------------------------------------------------------- plain blocks, tanks, barrels
# A comparator reads any redstone source behind it: mi:signal is the strength, mi:read says which faces have a comparator (core/comparator.js)
READ_FACES = [[], ["north"], ["south"], ["west"], ["east"], ["north", "south"], ["west", "east"], ["north", "south", "west", "east"]]


def comparator_source(states, comp, ps):
    """Returns how many times more permutations the block has."""
    states.update({"mi:signal": {"values": {"min": 0, "max": 15}}, "mi:read": {"values": {"min": 0, "max": len(READ_FACES) - 1}}})
    comp["minecraft:redstone_producer"] = {"power": 0, "connected_faces": ["north"]}
    for i, faces in enumerate(READ_FACES):
        for n in range(1, 16 if faces else 1):
            ps.append({"condition": cond("mi:read", i) + " && " + cond("mi:signal", n), "components": {"minecraft:redstone_producer": {"power": n, "connected_faces": faces}}})
    return 16 * len(READ_FACES)


CATEGORY = {"category": "construction"}
STATEFUL = {"TankBlock": "storage", "BarrelBlock": "storage", "CreativeStorageUnitBlock": "machine"}
storage = {}
plain_cubes = []                                             # blocks of the mod that can stand in front of a pipe
for s, b in B.items():
    r = R.get("block:" + s)
    if not r or r["kind"] in ("pipe", "machine"):
        continue
    comp = {**mining(s, b), "minecraft:geometry": {"identifier": r["geometry"]}, "minecraft:material_instances": mats(r["materials"]), "minecraft:loot": loot(s, b)}
    if b["class"] == "ForgeHammerBlock":
        box = [{"min": [round(16 * n) for n in (a, y, c)], "max": [round(16 * n) for n in (d, e, f)]} for a, y, c, d, e, f in b["shape"]]
        comp.update({"minecraft:selection_box": {"origin": [-7, 0, -7], "size": [14, 15, 14]}, "minecraft:collision_box": box, "minecraft:light_dampening": 0, "minecraft:tick": {"interval_range": [100, 100], "looping": True},
                     f"{MI}:screen": {}, f"{MI}:forge_hammer": {}})
    if s == "trash_can":
        comp.update({"minecraft:tick": {"interval_range": [8, 8], "looping": True}, f"{MI}:trash": {}})
    if b["class"] in STATEFUL:
        comp["minecraft:block_entity"] = {"dynamic_properties": True}
        comp["minecraft:tick"] = {"interval_range": [10, 10], "looping": True}
        comp["minecraft:movable"] = {"movement_type": "immovable"}
        comp[f"{MI}:machine"] = {}
        if b["class"] != "CreativeStorageUnitBlock":
            cap = b.get("capacityMb", b.get("capacityStacks"))
            storage[s] = {"k": "tank" if "capacityMb" in b else "barrel", "cap": 0 if cap == "creative" else cap, "cr": int(cap == "creative")}
        if b["class"] == "TankBlock":
            comp["minecraft:light_dampening"] = 0
            if s in storage and not storage[s]["cr"]:
                comp["minecraft:tags"] = comp.get("minecraft:tags", []) + ["dorios:fluid"]       # other add-ons look for a tank here, see scripts/compat/fluid.js
    if b["class"] not in STATEFUL and b["class"] != "ForgeHammerBlock":
        plain_cubes.append(f"{MI}:{s}")
    desc, ps, count = {"menu_category": CATEGORY}, [], 1
    if s in storage and not storage[s]["cr"]:
        desc["states"] = {}
        count = comparator_source(desc["states"], comp, ps)
    block(s, desc, comp, ps, count)
    if s in storage and storage[s]["k"] == "barrel" and not storage[s]["cr"]:      # the same with a container, while a bus of Applied Energistics 2 is attached, see scripts/storage/storage.js
        block(s + "_with_bus", {**desc, "menu_category": {"category": "none"}}, {**comp, "minecraft:display_name": f"tile.{MI}:{s}.name",
              "minecraft:block_entity": {**comp["minecraft:block_entity"], "container": {"slot_count": min(27, storage[s]["cap"]), "title": "mi:barrel", "show_ui_on_interaction": False}}}, ps, count)

# ---------------------------------------------------------------- machines
FLAG = {"playerInsert": 1, "playerExtract": 2, "playerLockable": 4, "pipesInsert": 8, "pipesExtract": 16}
def burns(m):
    """What a generator burns: its own list of fluids, or every fuel with twice its energy (`ofFluidFuels(…, 2.0)` in Java)."""
    f = m["fluidFuels"]
    return {"fuel": 0, "fmul": 2} if f["standardFuels"] else {"fuel": f["accepted"]}


KIND = {"SteamCraftingMachineBlockEntity": "steam", "ElectricCraftingMachineBlockEntity": "electric", "BoilerMachineBlockEntity": "boiler", "GeneratorMachineBlockEntity": "generator",
        "SteamWaterPumpBlockEntity": "steam_pump", "ElectricWaterPumpBlockEntity": "electric_pump", "StorageMachineBlockEntity": "storage_unit", "TransformerMachineBlockEntity": "transformer",
        "ConfigurableChestMachineBlockEntity": "chest", "ConfigurableTankMachineBlockEntity": "fluid_chest", "ReplicatorMachineBlockEntity": "replicator",
        "ItemHatch": "item_hatch", "FluidHatch": "fluid_hatch", "EnergyHatch": "energy_hatch", "LargeTankHatch": "large_tank_hatch",
        "SteamCraftingMultiblockBlockEntity": "mb_steam", "SteamBoilerMultiblockBlockEntity": "mb_boiler", "GeneratorMultiblockBlockEntity": "mb_generator",
        "LargeTankMultiblockBlockEntity": "mb_tank", "NuclearReactorMultiblockBlockEntity": "mb_reactor",
        **{c + "BlockEntity": "mb_electric" for c in ("ElectricCraftingMultiblock", "ElectricBlastFurnace", "DistillationTower", "FusionReactor")}}


def kind_of(m):
    return ("nuclear_fluid_hatch" if m["isFluid"] else "nuclear_item_hatch") if m["class"] == "NuclearHatch" else KIND[m["class"]]


HATCH_KINDS = ("item_hatch", "fluid_hatch", "energy_hatch", "large_tank_hatch", "nuclear_item_hatch", "nuclear_fluid_hatch")
CABLE = list(P["cableTiers"])
# Hatches show the casing of the multiblock they belong to (mi:casing: 0 = their own). Tank and nuclear hatches always look like their multiblock.
HATCH_CASINGS = sorted({m["hatchCasing"] for m in MB})
EBF_COILS = [32, 128]                                        # ElectricBlastFurnaceBlockEntity: cupronickel, kanthal
machines = {}
DYES = "white light_gray gray black brown red orange yellow lime green cyan light_blue blue purple magenta pink".split()


def machine_block(s):
    b, m, r = B[s], M[s], R["block:" + s]
    o, own = r["overlays"], R["casings"][short(r["casing"])]
    # Java: OrientationComponent.Params.noFacing for storage units, transformers and hatches
    kind = kind_of(m)
    facing = kind not in ("storage_unit", "transformer", *HATCH_KINDS)
    orient, hatch = m["orientation"], "hatchInput" in m
    states, desc, ps = {}, {"menu_category": CATEGORY}, []
    if facing:
        desc["traits"] = {"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"], "y_rotation_offset": 180}}
        for d, rot in (("north", 0), ("west", 90), ("south", 180), ("east", 270)):
            ps.append({"condition": cond("minecraft:cardinal_direction", d), "components": {"minecraft:transformation": {"rotation": [0, rot, 0]}}})
    casings = [own]
    if m.get("casingUpgrades"):
        casings = [R["casings"][P["cableTiers"][t]["casing"]] for t in CABLE]
        states["mi:casing"] = list(range(len(casings)))
    elif hatch:
        casings += [R["casings"][short(c)] for c in HATCH_CASINGS]
        states["mi:casing"] = list(range(len(casings)))
    if m.get("hasActiveState"):
        states["mi:active"] = [False, True]

    def materials(c, active):
        d = {"*": c["side"], "casing_side": c["side"], "casing_top": c["top"], "casing_bottom": c["bottom"], **o["idle"], **(o["active"] if active else {}),
             **{k: o[k] for k in ("output", "item_auto", "fluid_auto") if k in o}}
        for f in SIDES:
            d.setdefault(f, c["side"])
        return mats(d)

    vis = {}
    for f in SIDES:
        vis["overlay_" + f] = f in o["idle"] or f in o["active"]
        for k in ("output", "item_auto", "fluid_auto"):
            vis[f"{k}_{f}"] = False
    if orient["hasOutput"]:
        states["mi:output"] = list(range(6))
        for i, f in enumerate(SIDES):
            vis["output_" + f] = f"query.block_state('mi:output') == {i}"
            for k, h in (("item_auto", "hasExtractItems"), ("fluid_auto", "hasExtractFluids")):
                if orient[h]:
                    vis[f"{k}_{f}"] = f"query.block_state('mi:output') == {i} && query.block_state('mi:{k}')"
    for k, h in (("item_auto", "hasExtractItems"), ("fluid_auto", "hasExtractFluids")):
        if orient[h]:
            states["mi:" + k] = [False, True]
            if not orient["hasOutput"]:               # nuclear hatches: always the top
                vis[k + "_top"] = f"query.block_state('mi:{k}')"
    for i, c in enumerate(casings):
        for active in states.get("mi:active", [False]):
            cs = ([cond("mi:casing", i)] if len(casings) > 1 else []) + ([cond("mi:active", active)] if "mi:active" in states else [])
            if i or active:
                ps.append({"condition": " && ".join(cs), "components": {"minecraft:material_instances": materials(c, active)}})
    count = 4 if facing else 1
    for v in states.values():
        count *= len(v)
    if states:
        desc["states"] = states
    items = m.get("items", [])
    screen = LAYOUTS.get(s)                           # a container with the item slots; those behind them catch what pipes of other add-ons push in. The screen is that of an entity: scripts/ui/host.js
    comp = {**mining(s, b), "minecraft:geometry": {"identifier": r["geometry"], "bone_visibility": vis}, "minecraft:material_instances": materials(own, False), "minecraft:loot": loot(s, b),
            "minecraft:block_entity": {**({"container": {"slot_count": 39 if s == "configurable_chest" else 54, "title": f"mi:{s}", "show_ui_on_interaction": False}} if screen else {}), "dynamic_properties": True},
            "minecraft:tick": {"interval_range": [10, 10], "looping": True}, "minecraft:movable": {"movement_type": "immovable"}, f"{MI}:machine": {}}
    comp[f"{MI}:screen"] = {}                         # a click is for the script, also with an empty hand
    reads = kind in ("storage_unit", "large_tank_hatch", "mb_tank") or s == "large_tank"
    if reads:
        count *= comparator_source(states, comp, ps)     # a source cannot be a consumer as well; the script reads the power around storage units
        desc["states"] = states
    elif m.get("redstoneControl"):
        comp["minecraft:redstone_consumer"] = {"min_power": 0, "propagates_power": False}
        comp[f"{MI}:redstone"] = {}
    block(s, desc, comp, ps, count, "hatch" if hatch else "machine")
    flags = [set(x["flags"]) for x in items]
    boxed = not hatch and kind in ("steam", "electric", "replicator") and any("pipesExtract" in f for f in flags) and any("pipesInsert" in f for f in flags)
    if boxed:                                         # stands there while pipes of Pipez are joined to it: no container, see scripts/compat/pipez.js
        block(s + "_with_pipe", {**desc, "menu_category": {"category": "none"}}, {**comp, "minecraft:display_name": f"tile.{MI}:{s}.name", "minecraft:block_entity": {"dynamic_properties": True}}, ps, count)

    def slot(x):
        f = sum(FLAG[k] for k in x["flags"])
        return [f] + ([x.get("capacity", 0)] if "capacity" in x or "locked" in x else []) + ([x["locked"]] if "locked" in x else [])
    e = {"k": kind, "it": [slot(x) for x in items], "fl": [slot(x) for x in m.get("fluids", [])], "face": int(facing), "out": int(orient["hasOutput"]),
         "xi": int(orient["hasExtractItems"]), "xf": int(orient["hasExtractFluids"]), "act": int(bool(m.get("hasActiveState"))), "rs": int(bool(m.get("redstoneControl")))}
    if boxed:
        e["pz"] = 1
    if kind in ("steam", "electric"):
        if kind == "electric":
            e.update(up=1, od=1)
        n = m["slotCounts"]
        t = MISC["machineTiers"][m["tier"].lower()]
        e.update(type=m["type"], ni=n[0], nf=n[2], base=t["baseEu"], max=t["maxEu"])
        assert n[0] + n[1] == len(items) and n[2] + n[3] == len(e["fl"]), s
    if kind == "replicator":
        e.update(ni=1, nf=1)
    if m.get("casingUpgrades"):
        e["cas"] = 1
    if kind == "boiler":
        h, q = m["steamHeater"], m["fuelBurning"]
        e["heat"] = {"max": h["maxEuProduction"], "deg": h["euPerDegree"], "tmax": h["temperatureMax"], "mul": q["burningItemEuMultiplier"], "low": 1, "high": 0, "cont": 0}
        assert h["acceptLowPressure"] and not h["acceptHighPressure"] and not h["requiresContinuousOperation"]
    if kind == "generator":
        e.update(eu=m["energyCapacity"], prod=m["maxEuProduction"], tier=CABLE.index(m["outputTier"]), **burns(m))
        assert not m["itemFuels"]["standardFuels"] and not m["itemFuels"]["accepted"]
    if kind in ("storage_unit", "transformer"):
        a, z = CABLE.index(m["from"]), CABLE.index(m["to"])
        e.update(eu=m["energyCapacity"], frm=a, to=z, rev=int(kind == "transformer" and a > z))
    if kind == "energy_hatch":
        e.update(eu=m["energyCapacity"], tier=CABLE.index(m["tier"]))
    if kind == "storage_unit":
        e["cmp"] = 1
    if hatch:
        e.update({"in": int(m["hatchInput"]), "hc": 1, "ht": kind[:-5] + ("input" if m["hatchInput"] else "output"), "st": int(bool(m.get("upgradesToSteel")))})
    elif kind in HATCH_KINDS:
        e["ht"] = kind[:-6]
    if kind == "nuclear_fluid_hatch" or kind == "mb_boiler":
        h = m["steamHeater"]
        e["heat"] = {"max": h["maxEuProduction"], "deg": h["euPerDegree"], "tmax": h["temperatureMax"], "low": int(h["acceptLowPressure"]), "high": int(h["acceptHighPressure"]),
                     "cont": int(h["requiresContinuousOperation"]), **({"mul": m["fuelBurning"]["burningItemEuMultiplier"]} if "fuelBurning" in m else {})}
    if kind == "mb_generator":
        e.update(prod=m["maxEuProduction"], **burns(m))
        assert not m["itemFuels"]["standardFuels"] and not m["itemFuels"]["accepted"]
    if kind in ("mb_steam", "mb_electric"):
        e["type"] = {"electric_blast_furnace": "blast_furnace"}.get(s, m.get("recipeType", s))
    if kind == "mb_electric":
        t = MISC["machineTiers"]["multiblock"]
        e.update(base=t["baseEu"], max=t["maxEu"], up=int(bool(m.get("upgrades"))), od=int(bool(m.get("overdrive"))))
        if s == "electric_blast_furnace":
            e["coils"] = EBF_COILS
        elif s == "distillation_tower":
            e["tower"] = 1
        elif s == "fusion_reactor":
            e.update(base=128000, max=2147483647, once=1)       # FusionReactorBlockEntity
    if kind in ("steam_pump", "electric_pump"):
        e["mul"] = 16 if kind == "electric_pump" else 1 if m["bronze"] else 2
    machines[s] = e


LAYOUTS = layouts()
for s in M:
    machine_block(s)
machines["creative_storage_unit"] = {"k": "creative_eu", "it": [], "fl": [], "face": 0, "out": 0, "xi": 0, "xf": 0, "act": 0, "rs": 0}

# ---------------------------------------------------------------- pipes
PIPE_BLOCK = next(b for b in B.values() if b["class"] == "PipeBlock")


def pipe_boxes(mask):
    """Collision boxes of the default pipe slot (PipeShapeBuilder), Bedrock min/max in 0..16."""
    boxes = [{"min": [7, 7, 7], "max": [9, 9, 9]}]
    for i, d in enumerate(DIRS):
        if mask >> i & 1:
            neg = i % 2 == 0
            ax = {"y": 1, "z": 2, "x": 0}["yyzzxx"[i]]
            lo, hi = [7, 7, 7], [9, 9, 9]
            lo[ax], hi[ax] = (0, 7) if neg else (9, 16)
            boxes.append({"min": lo, "max": hi})
    return boxes


def union(boxes, pad=0):
    lo = [max(0, min(b["min"][i] for b in boxes) - pad) for i in range(3)]
    hi = [min(16, max(b["max"][i] for b in boxes) + pad) for i in range(3)]
    # Bedrock block space: x is mirrored and centred for selection boxes given as origin/size
    return {"origin": [lo[0] - 8, lo[1], lo[2] - 8], "size": [hi[i] - lo[i] for i in range(3)]}


pipe_common = {"minecraft:destructible_by_mining": {"base_time_to_destroy": PIPE_BLOCK["hardness"]}, "minecraft:destructible_by_explosion": {"explosion_resistance": PIPE_BLOCK["resistance"]},
               "minecraft:map_color": PIPE_BLOCK["mapColor"], "minecraft:light_dampening": 0, "minecraft:movable": {"movement_type": "immovable"},
               "minecraft:liquid_detection": {"detection_rules": [{"liquid_type": "water", "can_contain_liquid": True, "on_liquid_touches": "blocking"}]},
               "minecraft:block_entity": {"dynamic_properties": True}, "minecraft:tick": {"interval_range": [20, 20], "looping": True}, f"{MI}:pipe": {}}
if "mineable/pickaxe" in PIPE_BLOCK.get("tools", []):
    pipe_common["minecraft:tags"] = ["minecraft:is_pickaxe_item_destructible"]
dump_pretty(f"{BP}/loot_tables/blocks/scripted.json", {"pools": []})
pipe_common["minecraft:loot"] = "loot_tables/blocks/scripted.json"
pipe_item = load(f"{RP}/models/blocks/pipe_item.geo.json")["minecraft:geometry"][0]["description"]["identifier"]
MASKS = [(" && ".join(("" if m >> i & 1 else "!") + f"query.block_state('mi:{d}')" for i, d in enumerate(DIRS)), pipe_boxes(m)) for m in range(64)]
for p, t in R["pipes"].items():
    material = mats({"*": t["pipe"], "center": t["pipe"]})
    ps = [{"condition": c, "components": {"minecraft:geometry": {"identifier": f"geometry.mi.pipe.m{m}"}, "minecraft:collision_box": bx, "minecraft:selection_box": union(bx, 1)}}
          for m, (c, bx) in enumerate(MASKS)]
    block(p, {"menu_category": {"category": "items"}, "states": {f"mi:{d}": [False, True] for d in DIRS}},
          {**pipe_common, **({f"{MI}:screen": {}} if P["pipes"][p]["opensGui"] else {}), "minecraft:geometry": {"identifier": "geometry.mi.pipe.m0"}, "minecraft:material_instances": material, "minecraft:collision_box": pipe_boxes(0),
           "minecraft:selection_box": union(pipe_boxes(0), 1),
           "minecraft:item_visual": {"geometry": {"identifier": pipe_item}, "material_instances": mats({"*": t["pipe"]})}}, ps, 64, "pipe")
# ME wires: placed, the block makes way for a cable of the port of Applied Energistics 2 (scripts/compat/ae2.js). Without that add-on it only stands there
AE2 = load(f"{DATA}/ae2.json")
SECRET = {"menu_category": {"category": "none", "is_hidden_in_commands": True}}
for p, t in R["wires"].items():
    block(p, SECRET,
          {**pipe_common, "minecraft:geometry": {"identifier": "geometry.mi.pipe.m0"}, "minecraft:material_instances": mats({"*": t, "center": t}), "minecraft:collision_box": pipe_boxes(0),
           "minecraft:selection_box": union(pipe_boxes(0), 1), "minecraft:item_visual": {"geometry": {"identifier": pipe_item}, "material_instances": mats({"*": t})}}, kind="pipe")
coil = lambda x: R["block:superconductor_coil"]["materials"][x]
face = lambda t, u, v, w, h: {"uv": [u, v], "uv_size": [w, h], "material_instance": t}
plate = lambda o, s: {"origin": o, "size": s, "uv": {d: face("end", 4, 4, 8, 8) for d in DIRS}}
dump_pretty(f"{RP}/models/blocks/p2p_tunnel.geo.json", {"format_version": "1.21.0", "minecraft:geometry": [{"description": {
    "identifier": "geometry.mi.p2p_tunnel", "texture_width": 16, "texture_height": 16, "visible_bounds_width": 2, "visible_bounds_height": 2, "visible_bounds_offset": [0, 0.5, 0]},
    "bones": [{"name": "tunnel", "pivot": [0, 0, 0], "cubes": [
        {"origin": [-6, 2, -6], "size": [12, 12, 12], "uv": {d: face("*", 2, 2, 12, 12) for d in DIRS}},
        plate([-4, 0, -4], [8, 2, 8]), plate([-4, 14, -4], [8, 2, 8]), plate([-4, 4, -8], [8, 8, 2]), plate([-4, 4, 6], [8, 8, 2]), plate([-8, 4, -4], [2, 8, 8]), plate([6, 4, -4], [2, 8, 8])]}]}]})
block("energy_p2p_tunnel", SECRET,
      {**{k: v for k, v in pipe_common.items() if k not in (f"{MI}:pipe", "minecraft:liquid_detection")}, f"{MI}:machine": {}, "minecraft:geometry": {"identifier": "geometry.mi.p2p_tunnel"},
       "minecraft:tags": pipe_common.get("minecraft:tags", []) + ["dorios:energy"],          # the cables of that add-on reach out to blocks with this tag
       "minecraft:material_instances": mats({"*": coil("*"), "end": coil("up")})}, kind="pipe")
# up to three pipes in one block: drawn by the entity pipe_bundle, the block itself is invisible
block("pipe_bundle", {"menu_category": {"category": "none"}},
      {**pipe_common, f"{MI}:screen": {}, "minecraft:geometry": {"identifier": "geometry.mi.empty"}, "minecraft:material_instances": mats({"*": R["pipes"]["item_pipe"]["pipe"]}),
       "minecraft:collision_box": [{"min": [4, 4, 4], "max": [12, 12, 12]}], "minecraft:selection_box": {"origin": [-8, 0, -8], "size": [16, 16, 16]}}, kind="pipe")
station = load(f"{BP}/blocks/pipe_bundle.json")["minecraft:block"]["components"]          # the same with a container, see scripts/pipes/host.js
block("pipe_station", {"menu_category": {"category": "none"}}, {**station, "minecraft:block_entity": {**station.get("minecraft:block_entity", {}), "container": {"slot_count": 9, "title": "mi:pipe", "show_ui_on_interaction": False}}}, kind="pipe")
dump_pretty(f"{RP}/models/blocks/empty.geo.json", {"format_version": "1.12.0", "minecraft:geometry": [{"description": {
    "identifier": "geometry.mi.empty", "texture_width": 16, "texture_height": 16, "visible_bounds_width": 1, "visible_bounds_height": 1, "visible_bounds_offset": [0, 0.5, 0]},
    "bones": [{"name": "root", "pivot": [0, 0, 0]}]}]})

# ---------------------------------------------------------------- helper entities
fluids = {rid(f, MI): {"b": f"{MI}:{v['bucket']}" if ":" not in v["bucket"] else v["bucket"], **({"eu": v["euPerMb"]} if "euPerMb" in v else {}), **({"g": 1} if v.get("isGas") else {}), "c": int(v["color"][1:], 16)}
          for f, v in F.items() if v.get("bucket") and ":" not in f}
fluids = {"minecraft:water": {"b": "minecraft:water_bucket", "c": 0x3F76E4}, "minecraft:lava": {"b": "minecraft:lava_bucket", "c": 0xFF6A00}, **fluids}
FLUID_IDS, PIPE_IDS = list(fluids), list(P["pipes"])

# ---------------------------------------------------------------- liquids on the ground (player/liquids.js); gases stay in their buckets
# ticks per block, as in the PneumaticCraft port: oils crawl, spirits run
THICK = ("crude_oil", "sulfuric_crude_oil", "shale_oil", "heavy_fuel", "sulfuric_heavy_fuel", "steam_cracked_heavy_fuel", "creosote", "acrylic_glue", "soldering_alloy", "molten_redstone",
         "nylon", "polyethylene", "polyvinyl_chloride", "styrene_butadiene_rubber", "synthetic_rubber")
THIN = ("ethanol", "diethyl_ether", "liquid_air", "cryofluid", "naphtha", "sulfuric_naphtha", "steam_cracked_naphtha", "light_fuel", "sulfuric_light_fuel", "steam_cracked_light_fuel", "benzene", "toluene")
LIQUIDS = {f: {"b": v["b"], "t": 20 if short(f) in THICK else 3 if short(f) in THIN else 5} for f, v in fluids.items() if f.startswith(MI) and not v.get("g")}
assert {*THICK, *THIN} <= {short(f) for f in LIQUIDS}


def liquid_block(s):
    mat = lambda end: {"texture": f"mi.fluid.{s}_{end}", "render_method": "blend", "face_dimming": True, "ambient_occlusion": 0.0}
    look = lambda i: {"minecraft:geometry": {"identifier": f"geometry.mi.liquid_{i}", "culling": f"{MI}:culling.liquid", "bone_visibility": {f"top_{k}": cond("mi:flow", k) for k in range(5)}}}
    box = lambda h: {"origin": [-8, 0, -8], "size": [16, h, 16]}
    # only sources can be aimed at, to take them up with a bucket
    ps = [{"condition": cond("mi:depth", d), "components": {**look(9 if d > 7 else 8 - d), "minecraft:selection_box": box(16) if d == 9 else False}} for d in range(1, 10)]
    block(s, {"menu_category": {"category": "none"}, "states": {"mi:depth": {"values": {"min": 0, "max": 9}}, "mi:flow": {"values": {"min": 0, "max": 4}}}},
          {"minecraft:display_name": f"tile.{MI}:{s}.name", **look(8), "minecraft:material_instances": {"*": mat("still"), "flow": mat("flow")}, "minecraft:collision_box": False, "minecraft:selection_box": box(14),
           "minecraft:destructible_by_mining": {"base_time_to_destroy": 100}, "minecraft:destructible_by_explosion": {"explosion_resistance": 100}, "minecraft:replaceable": {},
           "minecraft:movable": {"movement_type": "popped"}, "minecraft:map_color": F[s]["color"], "minecraft:light_dampening": 2, "minecraft:loot": "loot_tables/blocks/scripted.json", f"{MI}:liquid": {}}, ps, 50, "liquid")


for f in LIQUIDS:
    liquid_block(short(f))


def helper(name, props, **more):
    dump_pretty(f"{BP}/entities/{name}.json", {"format_version": "1.26.70", "minecraft:entity": {
        "description": {"identifier": f"{MI}:{name}", "is_spawnable": False, "is_summonable": True,
                        **({"properties": {k: {"type": "int", "range": [0, n], "default": 0, "client_sync": True} for k, n in props.items()}} if props else {})},
        "components": {"minecraft:physics": {"has_gravity": False, "has_collision": False}, "minecraft:collision_box": {"width": 0, "height": 0},
                       "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]}, "minecraft:health": {"value": 1, "max": 1},
                       "minecraft:fire_immune": {}, "minecraft:breathable": {"breathes_water": True, "breathes_air": True, "suffocate_time": 0},
                       "minecraft:persistent": {}, **more}}})


STEPS = 32
helper("tank_fluid", {"mi:fluid": len(FLUID_IDS) - 1, "mi:level": STEPS})
helper("large_tank_fluid", {"mi:fluid": len(FLUID_IDS) - 1, "mi:level": STEPS, "mi:x": 5, "mi:y": 5, "mi:z": 5})
helper("energy_link", {})                               # invisible: hands energy to the cables of other add-ons, see scripts/compat/energy.js
helper("machine_crate", {}, **{"minecraft:inventory": {"container_type": "container", "inventory_size": 27, "private": False, "restrict_to_owner": False, "can_be_siphoned_from": False}})      # the items of a machine beside pipes of Pipez, see scripts/compat/pipez.js
helper("guide_gui", {}, **{"minecraft:inventory": {"container_type": "container", "inventory_size": 185, "private": False, "restrict_to_owner": False, "can_be_siphoned_from": False},
                          "minecraft:collision_box": {"width": 1.6, "height": 1.6}, "minecraft:health": {"value": 1000000, "max": 1000000}, 
                          "minecraft:knockback_resistance": {"value": 1, "max": 1}})      # the screen of the guidebook, see scripts/ui/tablet.js
helper("machine_gui", {}, **{"minecraft:inventory": {"container_type": "container", "inventory_size": max(l["slots"] for l in LAYOUTS.values()), "private": False, "restrict_to_owner": False, "can_be_siphoned_from": False},
                            "minecraft:collision_box": {"width": 1.06, "height": 1.06}, "minecraft:health": {"value": 1000000, "max": 1000000},
                            "minecraft:knockback_resistance": {"value": 1, "max": 1}})    # the screen of the machine somebody looks at, see scripts/ui/host.js
helper("pipe_bundle", {**{f"mi:t{i}": len(PIPE_IDS) for i in range(3)}, **{f"mi:a{i}": 5 ** 6 - 1 for i in range(3)}})


def client(name, material, textures, geometry, controllers, animations=None):
    dump_pretty(f"{RP}/entity/{name}.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{MI}:{name}", "materials": {"default": material}, "textures": textures, "geometry": {"default": geometry}, "render_controllers": controllers,
        **(animations or {})}}})


tex = {}
for i, f in enumerate(FLUID_IDS):
    path = f"textures/ui/mi/fluid/{f.split(':')[-1]}"
    assert os.path.exists(f"{RP}/{path}.png"), f
    tex[f"f{i}"] = path
client("energy_link", "entity_alphatest", {"default": "textures/mi/block/pipes/copper_cable/pipe"}, "geometry.mi.empty", ["controller.render.mi.energy_link"])
client("machine_crate", "entity_alphatest", {"default": "textures/mi/block/pipes/copper_cable/pipe"}, "geometry.mi.empty", ["controller.render.mi.energy_link"])
client("tank_fluid", "entity_alphablend", tex, "geometry.mi.tank_fluid", ["controller.render.mi.tank_fluid"],
       {"animations": {"level": "animation.mi.tank_fluid.level"}, "scripts": {"animate": ["level"]}})
client("large_tank_fluid", "entity_alphablend", tex, "geometry.mi.large_tank_fluid", ["controller.render.mi.tank_fluid"],
       {"animations": {"level": "animation.mi.large_tank_fluid.level"}, "scripts": {"animate": ["level"]}})
dump_pretty(f"{RP}/animations/mi_tank_fluid.animation.json", {"format_version": "1.8.0", "animations": {"animation.mi.tank_fluid.level": {
    "loop": True, "bones": {"fluid": {"scale": [1, f"query.property('mi:level') / {STEPS}", 1]}}}, "animation.mi.large_tank_fluid.level": {
    "loop": True, "bones": {"fluid": {"scale": ["query.property('mi:x')", f"query.property('mi:y') * query.property('mi:level') / {STEPS}", "query.property('mi:z')"]}}}}})
rc = {"controller.render.mi.energy_link": {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}, "controller.render.mi.tank_fluid": {"arrays": {"textures": {"Array.fluid": [f"Texture.f{i}" for i in range(len(FLUID_IDS))]}}, "geometry": "Geometry.default",
                                          "materials": [{"*": "Material.default"}], "textures": ["Array.fluid[query.property('mi:fluid')]"]}}
terrain = load(f"{RP}/textures/terrain_texture.json")["texture_data"]
tex = {}
for i, p in enumerate(PIPE_IDS):
    t = terrain[R["pipes"][p]["pipe"]]["textures"]
    tex[f"p{i}"] = t if isinstance(t, str) else t["path"] if isinstance(t, dict) else t[0]
client("pipe_bundle", "entity_alphatest", tex, "geometry.mi.pipe_bundle", [{f"controller.render.mi.pipe_bundle_{i}": f"query.property('mi:t{i}') > 0"} for i in range(3)])
bones = [b["name"] for b in load(f"{RP}/models/entity/pipe_bundle.geo.json")["minecraft:geometry"][0]["bones"]]
for i in range(3):
    vis = [{"*": False}]
    for b in bones:
        m = re.fullmatch(rf"s{i}_(c_)?(\w+?)(?:_r(\d))?", b)
        if m:
            digit = f"math.mod(math.floor(query.property('mi:a{i}') / {5 ** DIRS.index(m[2])}), 5)"
            vis.append({b: f"{digit} == {0 if m[1] else m[3]}"})
    rc[f"controller.render.mi.pipe_bundle_{i}"] = {"arrays": {"textures": {"Array.pipe": [f"Texture.p{j}" for j in range(len(PIPE_IDS))]}}, "geometry": "Geometry.default",
                                                   "materials": [{"*": "Material.default"}], "textures": [f"Array.pipe[query.property('mi:t{i}') - 1]"], "part_visibility": vis}
dump_pretty(f"{RP}/render_controllers/mi.render_controllers.json", {"format_version": "1.10.0", "render_controllers": rc})

# ---------------------------------------------------------------- particles
def particle(name, texture, size, life, tint=("variable.color.r", "variable.color.g", "variable.color.b", 1), facing=None, material="particles_alpha", texture_size=(16, 16), motion={}):
    dump_pretty(f"{RP}/particles/{name}.particle.json", {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": f"{MI}:{name}", "basic_render_parameters": {"material": material, "texture": texture}},
        "components": {
            "minecraft:emitter_rate_instant": {"num_particles": 1}, "minecraft:emitter_lifetime_once": {"active_time": 0.1}, "minecraft:emitter_shape_point": {},
            "minecraft:particle_lifetime_expression": {"max_lifetime": life}, "minecraft:particle_initial_speed": 0,
            "minecraft:particle_appearance_billboard": {"size": [size, size], **(facing or {"facing_camera_mode": "rotate_xyz"}), "uv": {"texture_width": texture_size[0], "texture_height": texture_size[1], "uv": [0, 0], "uv_size": [texture_size[0]] * 2}},
            "minecraft:particle_appearance_tinting": {"color": list(tint)}, **motion}}})


for old in os.listdir(f"{RP}/particles"):
    os.remove(f"{RP}/particles/{old}")
particle("guide", "textures/mi/particle/guide", 0.3, 0.6)
# the y axis of the picture follows the slow movement along the arm, the picture turns around it towards the camera
particle("pipe_arrow", "textures/mi/particle/arrow", 0.16, 1.05, facing={"facing_camera_mode": "lookat_direction", "direction": {"mode": "derive_from_velocity", "min_speed_threshold": 0.01}},
         motion={"minecraft:emitter_shape_point": {"direction": [f"variable.dir.{a}" for a in "xyz"]}, "minecraft:particle_initial_speed": 0.05, "minecraft:particle_motion_dynamic": {}})
particle("pipe_fluid", "textures/mi/particle/ring", 0.18, 1.05, material="particles_blend")

# ---------------------------------------------------------------- items
registered = {s[:-5] for s in os.listdir(f"{BP}/blocks")}
FUEL_EU = sorted({v["euPerMb"] for v in F.values() if "euPerMb" in v})
CODE = MISC["code"]
GEAR, VARIANTS = {}, {}


# what Java puts into a tag of the game: material for campfires and the like
VANILLA_TAGS = {"lignite_coal": ["coals"]}


def item(i, comp, hidden=False, secret=False):
    """secret: not even in the completion of /give, for what belongs to an add-on that may not be there"""
    if i in VANILLA_TAGS:
        comp = {**comp, "minecraft:tags": {"tags": comp.get("minecraft:tags", {"tags": []})["tags"] + [f"minecraft:{t}" for t in VANILLA_TAGS[i]]}}
    dump_pretty(f"{BP}/items/{i}.json", {"format_version": FV, "minecraft:item": {"description": {"identifier": f"{MI}:{i}", "menu_category": {"category": "none" if hidden or secret else "items", **({"is_hidden_in_commands": True} if secret else {})}}, "components": comp}})


def digger(speed, *tools):
    tags = ", ".join(f"'minecraft:is_{t}_item_destructible'" for t in tools)
    return {"use_efficiency": False, "destroy_speeds": [{"block": {"tags": f"q.any_tag({tags})"}, "speed": round(speed)}]}


BAR = lambda n: {"max_durability": n, "damage_chance": {"min": 0, "max": 0}}          # shows the fill level; only scripts change it
TAGGED = lambda *t: {"tags": [f"minecraft:{x}" for x in t]}


def gear(i, v, comp):
    """Tools and armour: [(suffix of the hidden variant, components)]. One item type per digging speed and damage."""
    c, k = v["class"], f"{MI}:{i}"
    tool = {f"{MI}:tool": {}}
    armor = lambda slot, protection: {"minecraft:wearable": {"slot": f"slot.armor.{slot}", "protection": protection}}
    out = [("", {})]
    if c == "ForgeTool":
        out = [("", {"minecraft:durability": {"max_durability": v["maxDamage"], "damage_chance": {"min": 0, "max": 0}}, "minecraft:hand_equipped": True})]
    elif c == "DieselToolItem":
        saw = "chainsaw" in i
        kinds = ("axe", "hoe", "sword") if saw else ("pickaxe", "shovel")
        base = {**tool, "minecraft:hand_equipped": True, "minecraft:tags": TAGGED(*(f"is_{t}" for t in kinds), "is_tool", "netherite_tier")}
        GEAR[k] = {"k": "diesel", "mb": MISC["dieselToolCapacityMb"], "saw": int(saw)}
        out = [("", {**tool, "minecraft:hand_equipped": True})]
        for eu in FUEL_EU:
            out.append((f"_{eu}", {**base, "minecraft:digger": digger(1 + eu / 8, *kinds), "minecraft:damage": max(1, round(v["damage"] * eu / 600)), "minecraft:durability": BAR(MISC["dieselToolCapacityMb"]),
                                   "minecraft:enchantable": {"slot": "axe" if saw else "pickaxe", "value": 1}}))
    elif c == "SteamDrillItem":
        GEAR[k] = {"k": "drill", "water": MISC["steamDrillFullWater"]}
        base = {**tool, "minecraft:hand_equipped": True, "minecraft:durability": BAR(MISC["steamDrillFullWater"])}
        out = [("", base)] + [(s, {**base, "minecraft:digger": digger(CODE["SteamDrillItem"]["speed" + s[1:]], "pickaxe", "shovel"), "minecraft:damage": int(CODE["SteamDrillItem"]["damage"]),
                                   "minecraft:tags": TAGGED("is_pickaxe", "is_shovel", "is_tool", "diamond_tier"), "minecraft:enchantable": {"slot": "pickaxe", "value": 1}}) for s in ("_3x3", "_1x1")]
    elif c == "JetpackItem":
        GEAR[k] = {"k": "jetpack", "mb": MISC["jetpackCapacityMb"]}
        out = [("", {**armor("chest", 0), "minecraft:durability": BAR(MISC["jetpackCapacityMb"])})]
    elif c == "GraviChestPlateItem":
        GEAR[k] = {"k": "gravi", "eu": MISC["gravichestplate"]["ENERGY_CAPACITY"], "cost": MISC["gravichestplate"]["FLIGHT_COST"]}
        out = [("", {**armor("chest", 0), "minecraft:durability": BAR(1000)})]
    elif c == "PortableStorageUnit":
        GEAR[k] = {"k": "unit", "max": MISC["maxBatteryCount"]}
        out = [("", {**tool, "minecraft:durability": BAR(1000)})]
    elif c == "QuantumArmorItem":
        out = [("", armor({"helmet": "head", "chestplate": "chest", "leggings": "legs", "boots": "feet"}[i.split("_")[1]], 0))]
    elif c == "ArmorItem":
        slot = {"helmet": "head", "boots": "feet"}[i.split("_")[1]]
        out = [("", {**armor(slot, 1), "minecraft:durability": {"max_durability": v["maxDamage"]}, "minecraft:enchantable": {"slot": f"armor_{'head' if slot == 'head' else 'feet'}", "value": CODE["MIArmorMaterials.RUBBER"]["enchantability"]},
                         "minecraft:repairable": {"repair_items": [{"items": [CODE["MIArmorMaterials.RUBBER"]["repair"]], "repair_amount": "query.max_durability * 0.25"}]}})]
    elif c == "QuantumSword":
        out = [("", {"minecraft:damage": 255, "minecraft:hand_equipped": True, "minecraft:can_destroy_in_creative": False, "minecraft:tags": TAGGED("is_sword", "is_tool")})]
    elif c == "GuideBookItem":
        out = [("", tool)]
    for s, _ in out[1:]:
        VARIANTS[k + s] = k
    return out


for i, v in I.items():
    if i in registered or i not in R["icons"]:
        continue
    comp = {"minecraft:icon": R["icons"][i], "minecraft:max_stack_size": v.get("maxStack", 64), "minecraft:display_name": {"value": f"item.{MI}:{i}.name"}}
    if v["class"] in ("WrenchItem", "ConfigCardItem"):
        comp["minecraft:hand_equipped"] = v["class"] == "WrenchItem"
    if v["class"] == "ConfigCardItem":
        comp["minecraft:allow_off_hand"] = {"value": True}    # held there while placing pipes, it sets them up
    if i.endswith("_bucket") and f"{MI}:{i[:-7]}" in LIQUIDS:
        comp["minecraft:block_placer"] = {"block": f"{MI}:{i[:-7]}"}
    if v["class"] in ("WrenchItem", "ConfigCardItem", "RedstoneControlModuleItem", "MIBucketItem"):
        comp[f"{MI}:tool"] = {}
    if "component:minecraft:food" in v:
        n, sat = re.search(r"nutrition=(\d+), saturation=([\d.]+)", v["component:minecraft:food"]).groups()
        comp["minecraft:food"] = {"nutrition": int(n), "saturation_modifier": float(sat) / int(n) / 2, "can_always_eat": False}
        comp["minecraft:use_modifiers"] = {"use_duration": 1.6, "movement_modifier": 0.35}
        comp["minecraft:use_animation"] = "eat"
    fuel = MISC["furnaceFuels"].get(f"{MI}:{i}")
    if fuel:
        comp["minecraft:fuel"] = {"duration": fuel / 20}
    for extra, over in gear(i, v, comp):
        item(i + extra, {**comp, **over}, bool(extra))
    registered.add(i)
missing = {i for i in I if i not in registered and R["icons"].get(i)}
assert not missing, missing

# ---------------------------------------------------------------- script data
known = {f"{MI}:{i}" for i in registered}


def ok(item): return item.startswith("minecraft:") or item in known


HEADER = "// Generated by tools/build_bp.py from data/*.json. Do not edit.\n"
js = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))


def module(name, **exports):
    write(f"{BP}/scripts/data/{name}.js", HEADER + "".join(f"export const {k} = {v if isinstance(v, str) and v.startswith('[') else js(v)};\n" for k, v in exports.items()))


recipes, skipped = {}, 0
MEK = load(f"{DATA}/mekanism.json")                     # the Mekanism add-on, see tools/extract_mekanism.py
MEK_TAGS = list(MEK["tags"])
PNC = load(f"{DATA}/pneumatic.json")                    # the PneumaticCraft add-on, see tools/extract_pneumatic.py
PNC_TAGS = list(PNC["tags"])
mek_inputs, pnc_inputs = {}, {}                         # machine type -> [recipe, input, tag] where its items count as well
for t in sorted({e["type"] for e in machines.values() if "type" in e}):
    rows = load(f"{DATA}/recipes/{t}.json") if os.path.exists(f"{DATA}/recipes/{t}.json") else []
    if os.path.exists(f"{DATA}/recipes/generated/{t}.json"):
        rows = rows + load(f"{DATA}/recipes/generated/{t}.json")
    out = []
    for r in rows:
        def ing(x):
            ids = [x["item"]] if "item" in x else [y["item"] for y in x["any"]] if "any" in x else TAGS[x["tag"]]
            ids = sorted({i for i in (i["id"] if isinstance(i, dict) else i for i in ids) if ok(i)})
            e = [ids[0] if len(ids) == 1 else ids, x["amount"]]
            return ids and e + ([x["probability"]] if x.get("probability", 1) != 1 else [])
        ii = [ing(x) for x in r.get("item_inputs", [])]
        oo = [[x["item"], x["amount"], x.get("probability", 1)] + ([x["data"]] if "data" in x else []) for x in r.get("item_outputs", [])]
        fl = lambda k: [[x["fluid"], x["amount"]] + ([x["probability"]] if x.get("probability", 1) != 1 else []) for x in r.get(k, [])]
        if not all(ii) or not all(ok(x[0]) for x in oo):
            skipped += 1
            continue
        for x in oo:
            if len(x) == 3 and x[2] == 1:
                x.pop()
        out.append([r["id"], r["eu"], r["duration"], ii, oo, fl("fluid_inputs"), fl("fluid_outputs")])
        for found, known_tags in ((mek_inputs, MEK_TAGS), (pnc_inputs, PNC_TAGS)):
            found.setdefault(t, []).extend([r["id"], n, known_tags.index(x["tag"])] for n, x in enumerate(r.get("item_inputs", [])) if x.get("tag") in known_tags)
        assert all(x[0] in fluids for x in out[-1][5] + out[-1][6]), r
    recipes[t] = out
module("recipes", RECIPES=recipes)
module("machines", MACHINES=machines, STORAGE=storage)
module("fluids", FLUIDS=fluids, FLUID_INDEX={f: i for i, f in enumerate(fluids)})


def shape(m):
    """[x, y, z, palette index, hatch palette index or -1] for every position; `s` holds required block states."""
    pal, blocks, hatches = m["palette"], m["blocks"], m["hatches"]
    cells = [[*map(int, k.split(",")), p, hatches.get(k, -1)] for k, p in blocks.items()]
    assert set(hatches) <= set(blocks), m["machine"]
    st = {i: p["states"] for i, p in enumerate(pal) if "states" in p}
    return {"c": HATCH_CASINGS.index(m["hatchCasing"]) + 1, "p": [[p["id"]] if "tag" not in p else TAGS[p["tag"]] for p in pal], "h": m["hatchPalette"], "b": cells, **({"s": st} if st else {})}


SHAPES = {}
for m in MB:
    if m["machine"] != "large_tank":                  # 75 sizes, built by the same loop as in Java
        SHAPES.setdefault(m["machine"], {})[m["alternative"]] = shape(m)
SHAPES = {k: list(v.values()) for k, v in SHAPES.items()}
assert [len(SHAPES[k]) for k in ("electric_blast_furnace", "distillation_tower", "nuclear_reactor")] == [2, 9, 4]
GLASS = [i["id"] if isinstance(i, dict) else i for m in MB if m["machine"] == "large_tank" for p in m["palette"] if "tag" in p for i in TAGS[p["tag"]]]
# missing blocks of a multiblock appear as a see-through picture of the block; the chain uses the plain mark
GHOSTS = []
for b in sorted({"minecraft:glass"} | {w for l in SHAPES.values() for x in l for p in x["p"] for w in p if isinstance(w, str)}):
    path = {"minecraft:brick_block": "textures/blocks/brick", "minecraft:glass": "textures/blocks/glass"}.get(b)
    if b.startswith(MI + ":"):
        r = R["block:" + short(b)]["materials"]
        path = terrain[r.get("north") or r.get("side") or r["*"]]["textures"]
    if path:
        particle("ghost_" + b.split(":")[1], path, 0.33, 0.6, tint=(1, 1, 1, 0.75), material="particles_blend", texture_size=Image.open(f"{RP}/{path}.png").size if path.startswith("textures/mi/") else (16, 16))
        GHOSTS.append(b)
for k, name in display_items().items():                      # what the machine screens are drawn with; never seen outside of them
    dump_pretty(f"{BP}/items/{k}.json", {"format_version": FV, "minecraft:item": {"description": {"identifier": f"{MI}:{k}", "menu_category": {"category": "none", "is_hidden_in_commands": True}}, "components": {
        "minecraft:icon": f"mi.ui.{k[3:]}", "minecraft:max_stack_size": 64, "minecraft:display_name": {"value": name or NAMELESS}}}})
module("screens", SCREENS={s: {"n": l["n"], "mod": l["modules"], "spec": l["spec"], "jei": l["jei"], "saved": l["saved"], "index": l["index"]} for s, l in LAYOUTS.items()}, SCREEN_TEXT={l: {k: t[k] for k in SCRIPT_TEXTS} for l, t in screen_texts().items()})
module("jei", **jei_layout.script_data())
module("shapes", SHAPES=SHAPES, GLASS=sorted(set(GLASS)), GHOSTS=GHOSTS)
NUC = load(f"{DATA}/nuclear.json")
SLOW = {"ULTRA_LIGHT": 0.95, "LIGHT": 0.8, "MEDIUM": 0.5, "HEAVY": 0.15}      # NuclearConstant.ScatteringType.slowFraction


def nuclear(n):
    ab, sc = ([n.get(f"{t}Neutron{k}Barn", 0) for t in ("thermal", "fast")] for k in ("Absorption", "Scattering"))
    rel = [round(a / (a + b), 9) if a + b else 0 for a, b in zip(ab, sc)]
    return {"heat": n["heatConduction"], "pt": round(n.get("thermalProbability", 0), 9), "pf": round(n.get("fastProbability", 0), 9), "at": rel[0], "af": rel[1],
            "slow": SLOW[n["scatteringType"]] if "scatteringType" in n else 0.5}


NUC_ITEMS = {}
for i, v in I.items():
    if "nuclear" in v:
        n = v["nuclear"]
        e = NUC_ITEMS[f"{MI}:{i}"] = {**nuclear(n), "tmax": n["maxTemperature"], "max": n.get("desintegrationMax", 0)}
        if "neutronMultiplicationFactor" in n:
            e["fuel"] = {"mult": n["neutronMultiplicationFactor"], "size": int(n["size"]), "direct": n["directEUbyDesintegration"], "total": n["totalEUbyDesintegration"],
                         "lo": n["tempLimitLow"], "hi": n["tempLimitHigh"], "product": n["depletedVersionId"]}
module("nuclear", NUCLEAR={"maxTemp": NUC["constants"]["MAX_TEMPERATURE"], "euPerDegree": NUC["constants"]["EU_PER_DEGREE"], "fastEu": NUC["constants"]["EU_FOR_FAST_NEUTRON"]}, NUCLEAR_ITEMS=NUC_ITEMS,
       NUCLEAR_FLUIDS={k: {**nuclear(n), "product": n["product"], "amount": n["productAmount"], "prob": n["productProbability"]} for k, n in NUC["fluids"].items()})
module("liquids", LIQUIDS=LIQUIDS)
module("pipes", PIPES={p: {"k": v["kind"], **({"tier": CABLE.index(v["tier"])} if "tier" in v else {})} for p, v in P["pipes"].items()} | {w: {"k": "me"} for w in AE2["wires"]},
       TIERS=[{"id": k, "name": v["name"], "short": v["short"], "eu": v["eu"], "max": v["maxTransfer"], "hull": f"{MI}:{v['hull']}" if v["hull"] else None} for k, v in P["cableTiers"].items()],
       PIPE_UPGRADES={f"{MI}:{k}": v for k, v in P["itemPipeUpgrades"].items()}, FLUID_NODE_MB=1000, ITEM_BASE=MISC["code"]["MIServerConfig"]["baseItemPipeTransfer"],
       ITEM_INTERVAL=MISC["code"]["MIServerConfig"]["itemPipeIntervalTicks"])
# tags/item and tags/fluid replicator_blacklist.json; Bedrock has one bundle per colour, barrels are the tag modern_industrialization:barrels


class ShapeBuilder(geo.PipeBuilder):
    """PipeShapeBuilder: the boxes a click is tested against."""
    boxes = None

    def draw(self, length, cols, end=True):
        up, r = geo.mul(self.up(), 0.0625), geo.mul(self.right, 0.0625)
        a = geo.add(geo.add(self.pos, up), r)
        b = geo.add(geo.sub(geo.sub(self.pos, up), r), geo.mul(self.facing, length))
        self.boxes = (self.boxes or []) + [[round(f(a[i], b[i]) * 16, 3) for f in (min, max) for i in range(3)]]


def shapes(slot):
    """[centre box, {dir: {render type: boxes}}]"""
    c = ShapeBuilder(geo.SLOT_POS[slot], "north", None)
    c.forward(-0.125)
    c.draw(0.125, None)
    arms = []
    for d in DIRS:
        types = {0: [1], 1: [1, 2], 2: [1, 4, 3 if d in ("down", "north", "west") else 2]}[slot]
        a = {}
        for rt in types:
            b = ShapeBuilder(geo.SLOT_POS[slot], geo.initial_direction(slot, d, rt), None)
            b.arm(rt)
            a[rt] = b.boxes
        arms.append(a)
    return [c.boxes, arms]


module("pipe_shapes", SHAPES={i: shapes(i) for i in range(3)})
bl = ["minecraft:bundle", *(f"minecraft:{c}_bundle" for c in DYES), f"{MI}:portable_storage_unit", f"{MI}:uu_matter_bucket", *(f"{MI}:{s}" for s, v in storage.items() if v["k"] == "barrel")]
# CamouflageHelper.isReasonableCamouflage: full cubes that conduct redstone and have no block entity, plus the tag transparent_pipe_camouflage.
# data/full_blocks.json was measured in the game; what is left out here is a full cube on Bedrock only, no conductor in Java, a block entity, or not obtainable.
NOT_COVER = re.compile(r"sign$|^element|^(compound_creator|lab_table|material_reducer|chemical_heat|allow|deny|border_block|barrier|camera|unknown|reserved6|netherreactor|glowingobsidian)$|^info_update|^deprecated|^hard_"
                       r"|^(flowering_)?azalea$|copper_grate|^(suspicious_|chiseled_bookshelf|creaking_heart|crafter$|bee_nest|beehive|mob_spawner|trial_spawner|vault$|sculk_catalyst)"
                       r"|^(cauldron|composter|scaffolding|web|vine|kelp|glow_lichen|firefly_bush|red_shrub|small_dripleaf_block|dragon_egg|powder_snow|chorus_flower|stonecutter|respawn_anchor)$"
                       r"|^(ice|brittle_ice|glowstone|sea_lantern|tnt|redstone_block|observer)$")
full = [b for b in load(f"{DATA}/full_blocks.json") if not NOT_COVER.search(b)] + ["honey_block"]
clear = [b for b in full if re.search(r"glass$|leaves|^(mangrove_roots|slime|honey_block)$", b)]
module("camouflage", FULL_BLOCKS=full + sorted(plain_cubes), SEE_THROUGH=clear)
module("misc", TOOL_LOOT=sorted(TOOL_LOOT), ORES={f"{MI}:{k}": v for k, v in ORES.items()}, FUELS={**MISC["vanillaFurnaceFuels"], **{k: v for k, v in MISC["furnaceFuels"].items() if ok(k)}}, UPGRADES={f"{MI}:{k}": v for k, v in MISC["machineUpgrades"].items()},
       STEAM_PER_WATER=MISC["code"]["MIServerConfig"]["steamPerWater"], LUBRICANT_MB=MISC["lubricantMbPerTick"], REPLICATOR_BLACKLIST=bl)

for full, ticks in MISC["furnaceFuels"].items():
    b = full.split(":")[1]
    if b in B:                                               # a block item burns only when it has an item file of its own
        item(b, {"minecraft:display_name": {"value": f"tile.{full}.name"}, "minecraft:fuel": {"duration": ticks / 20}, "minecraft:block_placer": {"block": full, "replace_block_item": True}})
for w, v in AE2["wires"].items():                            # an item file too: only items can have a tag, and any ME wire can be dyed
    item(w, {"minecraft:display_name": {"value": f"tile.{MI}:{w}.name"}, "minecraft:tags": {"tags": [f"{MI}:me_wires"]}, "minecraft:block_placer": {"block": f"{MI}:{w}", "replace_block_item": True}}, secret=True)
crafting = build_world(module, known, TAGS, MISC, F, GEAR, VARIANTS)


def mek_slots():
    """machine -> [[[slots, items or the machine whose first list applies]...], output slots]"""
    o = {k: [[[[int(s)], l] for s, l in m["in"].items()], m["out"]] for k, m in MEK["machines"].items()}
    first = {"smelt": "energized_smelter", "crush": "crusher", "enrich": "enrichment_chamber", "infuse": "metallurgic_infuser"}
    for k, (kind, n) in MEK["factories"].items():
        like = "mekanism:" + first[kind]
        o[k] = [[[list(range(48, 48 + n)), like], *([[[4], MEK["machines"][like]["in"]["4"]]] if kind == "infuse" else [])], list(range(57, 57 + n))]
    return o


tag_rows = lambda f, key, tags=MEK_TAGS: [[r["id"], n, tags.index(x["tag"])] for r in load(f"{DATA}/recipes/{f}.json") for n, x in key(r) if x.get("tag") in tags]
by_cell = lambda r: list(enumerate(r["key"][k] for k in sorted(r["key"], key="".join(r["pattern"]).index)))
unique = lambda r: list(enumerate(x for n, x in enumerate(r["ingredients"]) if x not in r["ingredients"][:n]))


def twins(tags):
    """an item of this mod -> the same item of the other add-on"""
    o = {}
    for t, l in tags.items():
        mine = [i for i in (x["id"] if isinstance(x, dict) else x for x in TAGS.get(t, [])) if i.startswith(MI + ":") and ok(i)]
        o.update({i: l[min(n, len(l) - 1)] for n, i in enumerate(mine)})
    return o


module("mekanism", TWINS=twins(MEK["tags"]), ALIKE=[MEK["tags"][t] for t in MEK_TAGS], INPUTS={k: v for k, v in mek_inputs.items() if v},
       HAMMER=[[i, t] for i, _, t in tag_rows("forge_hammer", lambda r: [(0, r["ingredient"])])],
       CRAFT_INPUTS={"crafting": tag_rows("crafting_shaped", by_cell) + tag_rows("crafting_shapeless", unique)}, EXTRA=MEK["recipes"], SLOTS=mek_slots())
bucket = lambda i: f"{MI}:{F[short(i)]['bucket']}"
module("pneumatic", TWINS={**twins(PNC["tags"]), **{bucket(f): b for b, f in PNC["buckets"].items()}}, ALIKE=[PNC["tags"][t] for t in PNC_TAGS], INPUTS={k: v for k, v in pnc_inputs.items() if v},
       HAMMER=[[i, t] for i, _, t in tag_rows("forge_hammer", lambda r: [(0, r["ingredient"])], PNC_TAGS)], CRAFT_INPUTS={}, EXTRA=PNC["recipes"],
       BUCKETS=PNC["buckets"], POWER=PNC["power"], SLOTS=PNC["machines"])

row = lambda r: [r["id"], [[r["key"][k], r["count"][k]] for k in sorted(r["key"], key="".join(r["pattern"]).index)], r["out"], r["n"],
                 ["".join(" " if c == " " else chr(65 + sorted(r["key"], key="".join(r["pattern"]).index).index(c)) for c in p) for p in r["pattern"]]]
for r in AE2["crafting"]:
    name = r["id"].replace("/", "_")
    dump_pretty(f"{BP}/recipes/{name}.json", {"format_version": "1.21.0", "minecraft:recipe_shaped": {"description": {"identifier": f"{MI}:{name}"}, "tags": ["crafting_table"], "unlock": [{"item": f"{MI}:{w}"} for w in AE2["wires"]], "pattern": r["pattern"],
        "key": {k: {"tag": f"{MI}:me_wires"} if isinstance(v, list) else {"item": v} for k, v in r["key"].items()}, "result": {"item": r["out"], "count": r["n"]}}})
module("ae2", CABLES={w: v["cable"] for w, v in AE2["wires"].items()}, DEVICES=AE2["devices"], TAKERS=AE2["takers"], ALIKE=[], INPUTS={}, HAMMER=[], CRAFT_INPUTS={}, EXTRA=AE2["recipes"], CRAFTS={"crafting": [row(r) for r in AE2["crafting"] + AE2["crafting_with_theirs"]]},
       TUNNEL=f"{MI}:energy_p2p_tunnel", TUNNEL_EU=P["cableTiers"]["superconductor"]["maxTransfer"])

rp = load(f"{RP}/manifest.json")
rp["header"]["version"] = rp["modules"][0]["version"] = VERSION
dump_pretty(f"{RP}/manifest.json", rp)
dump_pretty(f"{BP}/manifest.json", {"format_version": 2, "header": {**rp["header"], "uuid": "c84a1a5e-3b0b-4d5e-9d0e-51b2a7f6e0b1", "version": VERSION},
    "modules": [{"type": "data", "uuid": "5f0e7c1a-7a65-4b38-9a43-1b9e0c7d2f64", "version": VERSION},
                {"type": "script", "language": "javascript", "entry": "scripts/main.js", "uuid": "e2b6d9f4-0c7f-4c0a-8d8a-6a3f5b1c9e27", "version": VERSION}],
    "dependencies": [{"uuid": rp["header"]["uuid"], "version": VERSION}, {"module_name": "@minecraft/server", "version": "2.12.0"}, {"module_name": "@minecraft/server-ui", "version": "2.4.0"}],
    "metadata": rp["metadata"]})
shutil.copyfile(f"{RP}/pack_icon.png", f"{BP}/pack_icon.png")
os.makedirs(f"{BP}/texts", exist_ok=True)
write(f"{BP}/texts/en_US.lang", "".join(l for l in open(f"{RP}/texts/en_US.lang", encoding="utf-8") if l.startswith("pack.")))
write(f"{BP}/texts/languages.json", '["en_US"]\n')
summary = {"permutations": dict(perms), "total": sum(perms.values()), "blocks": len(os.listdir(f"{BP}/blocks")), "items": len(os.listdir(f"{BP}/items")),
           "machineTypes": len(machines), "recipes": {k: len(v) for k, v in recipes.items()}, "skippedRecipes": skipped,
           "crafting": crafting, "craftingFiles": sum(f.endswith(".json") for f in os.listdir(f"{BP}/recipes")), "features": len(os.listdir(f"{BP}/features"))}
dump_pretty(f"{DATA}/bp_report.json", summary)
print(summary)
