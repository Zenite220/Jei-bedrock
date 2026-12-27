#!/usr/bin/env python3
"""Normalises the mod's data (jar files + dump of the running mod) into data/*.json."""
import collections
import glob
import os
import re

from common import *

NOTES = []
en = lang()
D = {n: load(os.path.join(DUMP, n + ".json")) for n in (
    "blocks", "items", "fluids", "machines", "materials", "multiblock_shapes",
    "rei", "statics", "compostables", "villager_trades")}

# ---------------------------------------------------------------- vanilla ids
B_ITEMS, B_BLOCKS = bedrock_ids("item"), bedrock_ids("block")
JAVA_ITEMS = [x["name"] for x in load(os.path.join(MCDATA, "pc/1.21.1/items.json"))]
J2B = collections.defaultdict(list)
for a, b in load(os.path.join(MCDATA, "bedrock/1.21.111/blocksJ2B.json")).items():
    a, b = a.split("[")[0], b.split("[")[0]
    if b not in J2B[a]:
        J2B[a].append(b)
COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
          "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"]
SPECIAL = {  # same name, different thing on Bedrock, or item-only renames
    "nether_brick": "netherbrick", "item_frame": "frame", "glow_item_frame": "glow_frame",
    "map": "empty_map", "zombified_piglin_spawn_egg": "zombie_pigman_spawn_egg",
}


def map_item(java):
    """Java item id -> {"id", optional "data"} or None when Bedrock has no equivalent."""
    n = java.split(":")[1]
    if n in SPECIAL:
        r = "minecraft:" + SPECIAL[n]
        return {"id": r} if r in B_ITEMS else None
    for i, c in enumerate(COLORS):
        if n == c + "_bed":
            return {"id": "minecraft:bed", "data": i}
        if n == c + "_banner":
            return {"id": "minecraft:banner", "data": 15 - i}
    cands = [b for b in J2B.get(java, []) if b in B_ITEMS and "double_slab" not in b]
    if java in cands or not cands:
        return {"id": java} if java in B_ITEMS else None
    return {"id": cands[0]}


VMAP = {"minecraft:" + n: map_item("minecraft:" + n) for n in JAVA_ITEMS}
VALID = set(VMAP) | set(D["items"])


def bedrock_item(java):
    return {"id": java} if java.startswith(MI) else VMAP.get(java)


BLOCK_STATES = {}
for a, b in load(os.path.join(MCDATA, "bedrock/1.21.111/blocksJ2B.json")).items():
    BLOCK_STATES[a] = b


def map_block(state):
    """Java block state string -> Bedrock {"id", "states"}."""
    m = re.match(r"(?:Block\{)?([a-z0-9_:/.]+)\}?(?:\[(.*)\])?$", state)
    bid, props = m.group(1), m.group(2)
    if bid.startswith(MI):
        return {"id": bid}
    key = f"{bid}[{props or ''}]"
    target = BLOCK_STATES.get(key)
    if target is None:  # property order differs between sources
        want = sorted((props or "").split(","))
        for a, b in BLOCK_STATES.items():
            if a.startswith(bid + "[") and sorted(a[len(bid) + 1:-1].split(",")) == want:
                target = b
                break
    if target is None:
        raise SystemExit("no Bedrock block for " + state)
    tid, tprops = target.rstrip("]").split("[")
    assert tid in B_BLOCKS, (state, tid)
    out = {"id": tid}
    if tprops:
        out["states"] = {k: (True if v == "true" else False if v == "false" else int(v) if v.lstrip("-").isdigit() else v)
                         for k, v in (p.split("=") for p in tprops.split(","))}
    return out


# ---------------------------------------------------------------------- tags
TAGS = {}
for root in (VANILLA + "/minecraft/data", VANILLA + "/neoforge/data", JAR + "/data"):
    for f in sorted(glob.glob(root + "/*/tags/**/*.json", recursive=True)):
        ns, _, reg, *rest = os.path.relpath(f, root).split(os.sep)
        key = (reg, ns + ":" + "/".join(rest)[:-5])
        d = load(f)
        t = TAGS.setdefault(key, [])
        if d.get("replace"):
            t.clear()
        t += [e if isinstance(e, str) else e["id"] for e in d["values"]]


def resolve(reg, tag, seen=()):
    out = []
    for e in TAGS.get((reg, tag), []):
        if e.startswith("#"):
            sub = rid(e[1:])
            if sub not in seen:
                out += resolve(reg, sub, seen + (sub,))
        else:
            out.append(rid(e))
    return list(dict.fromkeys(out))


USED_TAGS = {}


def tag_items(tag):
    if tag not in USED_TAGS:
        java = [i for i in resolve("item", tag) if i in VALID]
        bed = [b for b in map(bedrock_item, java) if b]
        lost = [i for i in java if not bedrock_item(i)]
        if lost:
            NOTES.append(f"tag {tag}: no Bedrock equivalent for {lost}")
        USED_TAGS[tag] = bed
    return USED_TAGS[tag]


class NoEquivalent(Exception):
    pass


def ingredient(o):
    """{"tag"} is kept (Bedrock members in tags.json), {"item"} becomes a Bedrock id, lists become {"any"}."""
    if isinstance(o, list):
        alts = [ingredient(x) for x in o]
        return alts[0] if len(alts) == 1 else {"any": alts}
    if "tag" in o:
        t = rid(o["tag"])
        if not tag_items(t):
            raise SystemExit("empty item tag " + t)
        return {"tag": t}
    b = bedrock_item(rid(o.get("item") or o["id"]))
    if not b:
        raise NoEquivalent(o.get("item") or o["id"])
    return {"item": b["id"], **({"data": b["data"]} if "data" in b else {})}


# ------------------------------------------------------------------- recipes
def conditions_ok(o):
    """Only the mod itself is 'loaded' on Bedrock."""
    def ev(c):
        t = c["type"]
        if t == "neoforge:mod_loaded":
            return c["modid"] in (MI, "minecraft")
        if t == "neoforge:not":
            return not ev(c["value"])
        raise SystemExit("unknown condition " + t)
    return all(ev(c) for c in o.get("neoforge:conditions", []))


def as_list(v):
    return v if isinstance(v, list) else [v] if v else []


def fluid_entry(o):
    if "tag" in o:
        ids = [f for f in resolve("fluid", rid(o["tag"])) if f in D["fluids"] or f.startswith("minecraft:")]
        if len(ids) != 1:
            raise SystemExit(f"fluid tag {o['tag']} -> {ids}")
        f = ids[0]
    else:
        f = rid(o["fluid"])
    assert f in D["fluids"] or f in ("minecraft:water", "minecraft:lava"), f
    return {"fluid": f, "amount": o.get("amount", 1), **prob(o)}


def prob(o):
    p = o.get("probability", 1)
    return {} if p == 1 else {"probability": p}


recipes = collections.defaultdict(list)
skipped = collections.Counter()
counts = collections.Counter()
def convert(rel, typ, d):
    r = {"id": rel}
    if typ == "minecraft:crafting_shaped":
        r.update(pattern=d["pattern"], key={k: ingredient(v) for k, v in d["key"].items()})
    elif typ == "minecraft:crafting_shapeless":
        r["ingredients"] = [ingredient(i) for i in d["ingredients"]]
    elif typ in ("minecraft:smelting", "minecraft:blasting"):
        r.update(ingredient=ingredient(d["ingredient"]), cookingtime=d["cookingtime"], experience=d.get("experience", 0))
    elif typ == "minecraft:smithing_transform":
        r.update({k: ingredient(d[k]) for k in ("template", "base", "addition")})
    elif typ == MI + ":forge_hammer":
        r.update(ingredient=ingredient(d["ingredient"]), count=d.get("count", 1), damage=d.get("damage", 0))
    else:
        r.update(eu=d["eu"], duration=d["duration"])
        for a, fn in (("item_inputs", ingredient), ("fluid_inputs", None), ("item_outputs", ingredient), ("fluid_outputs", None)):
            out = []
            for e in as_list(d.get(a)):
                if not conditions_ok(e):
                    skipped["conditional output (other mod)"] += 1
                    continue
                out.append({**fn(e), "amount": e.get("amount", 1), **prob(e)} if fn else fluid_entry(e))
            if out:
                r[a] = out
        extra = set(d) - {"type", "eu", "duration", "item_inputs", "fluid_inputs", "item_outputs", "fluid_outputs", "neoforge:conditions"}
        assert not extra, (rel, extra)
    if "result" in d:
        r["result"] = {**ingredient(d["result"]), "count": d["result"].get("count", 1)}
    return r


for path, d in jar_json("recipe/**/*.json"):
    rel = path[len("recipe/"):]
    if rel.startswith("compat/"):
        skipped["compat (" + rel.split("/")[1] + ")"] += 1
        continue
    if not conditions_ok(d):
        skipped["condition false"] += 1
        continue
    typ = rid(d["type"])
    try:
        recipes[typ].append(convert(rel, typ, d))
        counts[typ] += 1
    except NoEquivalent as e:
        skipped["item does not exist on Bedrock"] += 1
        NOTES.append(f"recipe {rel} dropped: {e} does not exist on Bedrock")

# Recipes the mod generates at runtime (RecipeConversions.java)
generated = {"furnace": [], "cutting_machine": [], "centrifuge": []}


def vanilla_ingredient(v):
    alts = v if isinstance(v, list) else [v]
    items = []
    for a in alts:
        if "tag" in a:
            return {"tag": rid(a["tag"])} if len(alts) == 1 and tag_items(rid(a["tag"])) else None
        b = bedrock_item(rid(a["item"]))
        if b:
            items.append(b)
    return None if not items else {"item": items[0]["id"]} if len(items) == 1 else {"any": [{"item": i["id"]} for i in items]}


for f in sorted(glob.glob(VANILLA + "/minecraft/data/minecraft/recipe/*.json")):
    d = load(f)
    if d["type"] not in ("minecraft:smelting", "minecraft:stonecutting"):
        continue
    n = os.path.basename(f)[:-5]
    ing, res = vanilla_ingredient(d["ingredient"]), bedrock_item(rid(d["result"]["id"]))
    if not ing or not res:
        NOTES.append(f"vanilla recipe {n}: not representable on Bedrock")
        continue
    r = {"id": "minecraft/" + n, "eu": 2, "duration": d.get("cookingtime", 200), "item_inputs": [{**ing, "amount": 1}]}
    if d["type"].endswith("stonecutting"):
        r["fluid_inputs"] = [{"fluid": MI + ":lubricant", "amount": 1}]
    r["item_outputs"] = [{"item": res["id"], "amount": d["result"].get("count", 1)}]
    generated["furnace" if d["type"].endswith("smelting") else "cutting_machine"].append(r)
for r in recipes["minecraft:smelting"]:
    generated["furnace"].append({"id": r["id"], "eu": 2, "duration": r["cookingtime"], "item_inputs": [{**r["ingredient"], "amount": 1}],
                                 "item_outputs": [{**{k: v for k, v in r["result"].items() if k != "count"}, "amount": r["result"]["count"]}]})
for java, p in sorted(D["compostables"].items()):
    b = bedrock_item(java)
    if not b:
        NOTES.append(f"compostable {java}: no Bedrock item")
        continue
    # Java computes (long)(float * 1000f); round() guards against 0.65*1000 == 649.99
    generated["centrifuge"].append({"id": java.split(":")[1] + "_to_plant_oil", "eu": 8, "duration": 200,
                                    "item_inputs": [{"item": b["id"], "amount": 1}],
                                    "fluid_outputs": [{"fluid": MI + ":plant_oil", "amount": round(p * 1000)}]})

for old in glob.glob(DATA + "/recipes/**/*.json", recursive=True):
    os.remove(old)
for typ, rs in recipes.items():
    dump_lines(f"{DATA}/recipes/{typ.split(':')[1]}.json", rs)
for n, rs in generated.items():
    dump_lines(f"{DATA}/recipes/generated/{n}.json", rs)

# --------------------------------------------------------------------- items
rarity = lambda c: c.get("minecraft:rarity", "COMMON").lower()
items = {}
for order, (iid, v) in enumerate(D["items"].items()):
    s = short(iid)
    c = v["components"]
    o = {"name": en.get(f"block.{MI}.{s}") or en.get(f"item.{MI}.{s}")}
    assert o["name"], iid
    o["order"] = order
    o["class"] = v["class"].split(".")[-1]
    if v["isBlock"]:
        o["block"] = True
    if v["maxStack"] != 64:
        o["maxStack"] = v["maxStack"]
    if rarity(c) != "common":
        o["rarity"] = rarity(c)
    for k, val in c.items():
        if k in ("minecraft:rarity", "minecraft:damage"):
            continue
        k2 = {"minecraft:max_damage": "maxDamage", "minecraft:attribute_modifiers": "attributes"}.get(k, "component:" + k)
        o[k2] = int(val) if isinstance(val, str) and re.fullmatch(r"-?\d+", val) else val
    if v.get("attributes") and "attributes" not in o:
        o["attributes"] = v["attributes"]
    fields = v.get("fields") or {}
    if o["class"] in ("NuclearFuel", "NuclearAbsorbable", "NuclearComponentItem"):
        n = {k: x for k, x in fields.items() if k != "neutronBehaviour"}
        n.update({k.replace("val$", ""): x for k, x in fields.get("neutronBehaviour", {}).items() if k != "_class"})
        o["nuclear"] = n
    elif o["class"] == "PipeItem":
        t = fields["type"]
        o["pipe"] = {"type": short(t["identifier"]), "color": "#%06x" % (t["color"] & 0xFFFFFF), "opensGui": t["opensGui"]}
    elif o["class"] == "DieselToolItem":
        o["damage"] = fields["damage"]
    items[s] = o
dump_lines(DATA + "/items.json", items)

# -------------------------------------------------------------------- blocks
TOOL_TAGS = {}
for reg, t in list(TAGS):
    if reg == "block" and (t.startswith("minecraft:mineable/") or t.startswith("minecraft:needs_") or t.startswith("neoforge:needs_")):
        for b in resolve("block", t):
            if b.startswith(MI):
                TOOL_TAGS.setdefault(b, []).append(t.split(":")[1])
loot = {p[len("loot_table/blocks/"):]: d for p, d in jar_json("loot_table/blocks/*.json")}
blocks = {}
for bid, v in D["blocks"].items():
    s = short(bid)
    cls = v["class"].split(".")[-1]
    o = {"class": cls, "hardness": v["destroyTime"], "resistance": v["explosionResistance"]}
    if v["light"]:
        o["light"] = v["light"]
    if v["requiresTool"]:
        o["requiresTool"] = True
    if bid in TOOL_TAGS:
        o["tools"] = sorted(TOOL_TAGS[bid])
    o["sound"] = v["sound"].split(":")[1].replace("block.", "").replace(".place", "")
    o["mapColor"] = v["mapColor"]
    if v["shape"] != ["AABB[0.0, 0.0, 0.0] -> [1.0, 1.0, 1.0]"]:
        o["shape"] = [[float(x) for x in re.findall(r"-?\d+\.\d+", b)] for b in v["shape"]]
    f = v.get("fields") or {}
    beh = f.get("behavior")
    if cls == "TankBlock":
        o["capacityMb"] = beh.get("val$quantity", "creative")
    elif cls == "BarrelBlock":
        o["capacityStacks"] = beh.get("stackCapacity", "creative")
    elif cls == "OreBlock":
        p = f["params"]
        o["ore"] = {"material": f["materialName"], "set": p["set"], "generate": p["generate"],
                    "xp": [int(x) for x in re.findall(r"\d+", p["xpDropped"].split("[")[1])]}
    if s in loot:
        t = str(loot[s])
        if "silk_touch" in t:
            kids = loot[s]["pools"][0]["entries"][0]["children"]
            drop = [k["name"] for k in kids if k["name"] != bid][0]
            o["drop"] = {"silkTouch": bid, "else": bedrock_item(drop)["id"], "fortune": "ore_drops"}
        else:
            assert loot[s]["pools"][0]["entries"][0]["name"] == bid
            o["drop"] = "self"
    elif cls in ("TankBlock", "BarrelBlock"):
        o["drop"] = "self_with_contents"
    blocks[s] = o
dump_lines(DATA + "/blocks.json", blocks)

# ------------------------------------------------------- fluids and materials
fuels = {k: v["eu_per_mb"] for k, v in load(f"{JAR}/data/{MI}/data_maps/fluid/fluid_fuels.json")["values"].items() if k.startswith(MI)}
fluids = {}
for fid, v in D["fluids"].items():
    o = {k: v[k] for k in ("name", "color", "opacity", "isGas", "texture")}
    o["bucket"] = short(v["bucket"])
    if fid in fuels:
        o["euPerMb"] = fuels[fid]
    fluids[short(fid)] = o
for n, col, eu in (("water", "#3f76e4", None), ("lava", "#ff5500", None)):
    fluids["minecraft:" + n] = {"name": n.capitalize(), "color": col, "opacity": 255, "isGas": False, "texture": "vanilla", "bucket": f"minecraft:{n}_bucket"}
dump_lines(DATA + "/fluids.json", fluids)

materials = {}
for n, v in D["materials"].items():
    o = {k: x for k, x in v.items() if k != "parts"}
    o["parts"] = {p: (bedrock_item(x["item"]) or {"id": None})["id"] for p, x in v["parts"].items()}
    materials[n] = o
dump_lines(DATA + "/materials.json", materials)

# ------------------------------------------------------------------- pipes
CT = {k: v for k, v in D["statics"]["api.energy.CableTier"].items() if isinstance(v, dict) and "eu" in v}
tiers = {v["name"]: {"name": v["longEnglishName"], "short": v["shortEnglishName"], "eu": v["eu"], "maxTransfer": v["eu"] * 8, "hull": short(v["itemKey"]) if v["itemKey"] else None,
                     "casing": short(v["casing"]["key"])} for v in CT.values()}
cable_tier = {}
for mat, v in D["materials"].items():
    if "cable" in v["parts"]:
        cable_tier[short(v["parts"]["cable"]["item"])] = None
src = load(os.path.join(ROOT, "tools", "code_constants.json"))
pipes = {}
for s, o in items.items():
    if o["class"] == "PipeItem":
        kind = "fluid" if "fluid_pipe" in s else "item" if "item_pipe" in s else "electricity"
        pipes[s] = {"kind": kind, "color": o["pipe"]["color"], "opensGui": o["pipe"]["opensGui"]}
        if kind == "electricity":
            pipes[s]["tier"] = src["cableTiers"][s]
        elif kind == "fluid":
            pipes[s]["capacityMbPerNode"] = 1000
        else:
            pipes[s].update(filterSlots=21, baseTransfer=16, intervalTicks=60)
upg = {short(k): v["maxExtractedItems"] for k, v in load(f"{JAR}/data/{MI}/data_maps/item/item_pipe_upgrades.json")["values"].items()}
dump_pretty(DATA + "/pipes.json", {"maxPipesPerBlock": 3, "cableTiers": tiers, "itemPipeUpgrades": upg, "pipes": pipes})

# ----------------------------------------------------------------- machines
def slots(storage, pos, kind):
    out = []
    for i, s in enumerate(storage):
        o = {"x": pos["x"][i], "y": pos["y"][i]}
        if kind == "fluid":
            o["capacity"] = s["capacity"]
        elif s["maxCapacity"] != 64:
            o["capacity"] = s["maxCapacity"]
        flags = [f for f in ("playerInsert", "playerExtract", "playerLockable", "pipesInsert", "pipesExtract") if s[f]]
        o["flags"] = flags
        if s["lockedInstance"]:
            o["locked"] = s["lockedInstance"]
        out.append(o)
    return out


models = {}
for p in glob.glob(ASSETS + "/models/block/*.json"):
    m = load(p)
    if m.get("loader") == MI + ":machine":
        models[os.path.basename(p)[:-5]] = m
cats = D["rei"]["categories"]
SCREEN = {}
machines = {}
for mid, v in D["machines"].items():
    s = short(mid)
    g, inv = v["gui"], v["inventory"]
    comps = {}
    for c in v["components"]:
        if isinstance(c, dict):
            comps.setdefault(c["_class"], c)
    o = {"name": en[f"block.{MI}.{s}"], "class": v["class"], "multiblock": "MultiblockMachineBlockEntity" in v["hierarchy"],
         "gui": {"width": g["backgroundWidth"], "height": g["backgroundHeight"], "inventoryX": g["playerInventoryX"],
                 "inventoryY": g["playerInventoryY"], "lockButton": g["lockButton"]}}
    ori = comps["OrientationComponent"]["params"]
    o["orientation"] = {k: ori[k] for k in ("hasOutput", "hasExtractItems", "hasExtractFluids", "canBeVertical")}
    if inv["itemStorage"]:
        o["items"] = slots(inv["itemStorage"], inv["itemPositions"], "item")
    if inv["fluidStorage"]:
        o["fluids"] = slots(inv["fluidStorage"], inv["fluidPositions"], "fluid")
    if "MachineInventoryComponent" in comps:
        m = comps["MachineInventoryComponent"]
        o["slotCounts"] = [m[k] for k in ("itemInputCount", "itemOutputCount", "fluidInputCount", "fluidOutputCount")]
    ui = {}
    for c in v["guiComponents"]:
        p = c["params"]
        if isinstance(p, dict):
            p = {k: x for k, x in p.items() if k != "_class"}
        elif p == "INSTANCE":
            p = True
        elif c["id"].endswith("shape_selection"):
            p = [{k: x for k, x in l.items() if k != "_class"} for l in p]
        ui[c["id"].split(":")[1]] = p
    o["ui"] = ui
    o.update({k: x for k, x in v["derived"].items()})
    for f in ("tier", "input", "from", "to", "outputTier", "steelTier", "bronze", "highPressure", "isFluid", "upgradesToSteel", "recipeType"):
        if f in v["fields"]:
            x = v["fields"][f]
            if isinstance(x, dict):
                x = x.get("name") or short(x.get("id") or x.get("key") or str(x))
            if f == "input":
                f = "hatchInput"
            o[f] = x
    if "type" in v["fields"] and isinstance(v["fields"]["type"], (str, dict)):
        x = v["fields"]["type"]
        o["type"] = short(x.get("id", str(x))) if isinstance(x, dict) else x
    for cl, key, names in (("SteamHeaterComponent", "steamHeater", ("maxEuProduction", "euPerDegree", "acceptHighPressure", "acceptLowPressure", "requiresContinuousOperation", "temperatureMax")),
                           ("FuelBurningComponent", "fuelBurning", ("maxEuProduction", "euPerDegree", "burningItemEuMultiplier")),
                           ("TemperatureComponent", "temperature", ("temperatureMax",))):
        if cl in comps:
            o[key] = {n: comps[cl][n] for n in names if n in comps[cl]}
    if "OverclockComponent" in comps:
        o["overclock"] = [{"item": c["resourceLocation"], "multiplier": c["multiplier"], "ticks": c["ticks"]} for c in comps["OverclockComponent"]["catalysts"]]
    for cl, key in (("CasingComponent", "casingUpgrades"), ("UpgradeComponent", "upgrades"), ("OverdriveComponent", "overdrive"),
                    ("RedstoneControlComponent", "redstoneControl"), ("IsActiveComponent", "hasActiveState")):
        if cl in comps:
            o[key] = True
    mdl = models[s]
    o["model"] = {"casing": short(mdl["casing"])}
    cc = D["rei"]["machineToClickAreaCategory"].get(mid)
    if cc:
        o["recipeCategories"] = [short(x["category"]) for x in cc]
    machines[s] = o
dump_lines(DATA + "/machines.json", machines)

categories = {}
for cid, c in cats.items():
    o = {"name": c["englishName"]}
    for a in ("itemInputs", "itemOutputs", "fluidInputs", "fluidOutputs"):
        o[a] = list(zip(c[a]["x"], c[a]["y"]))
    o["progressBar"] = {k: x for k, x in c["progressBarParams"].items() if k != "_class"}
    o["workstations"] = [short(w) for w in c.get("workstations", [])]
    rt = c.get("recipeType")
    o["recipeType"] = short(rt["id"]) if isinstance(rt, dict) and "id" in rt else None
    for k in ("isMultiblock", "steamMode"):
        if k in c:
            o[k] = c[k]
    categories[short(cid)] = o
dump_lines(DATA + "/recipe_categories.json", categories)

# -------------------------------------------------------------- multiblocks
multi = []
for sh in D["multiblock_shapes"]:
    pal, layout = {}, {}
    for pos, st in sh["members"].items():
        b = map_block(st)
        if b["id"] == "minecraft:glass":
            b = {"id": "minecraft:glass", "tag": "c:glass_blocks"}
        k = json.dumps(b, sort_keys=True)
        i = pal.setdefault(k, len(pal))
        layout[pos] = i
    hats, hpal = {}, {}
    for pos, hs in sh["hatches"].items():
        i = hpal.setdefault(json.dumps([short(h) for h in hs]), len(hpal))
        hats[pos] = i
    key = lambda p: tuple(int(x) for x in p.split(","))
    multi.append({"machine": short(sh["machine"]), "alternative": sh["alternative"], "hatchCasing": short(sh["hatchCasing"]["key"]),
                  "palette": [json.loads(k) for k in pal], "blocks": {p: layout[p] for p in sorted(layout, key=key)},
                  "hatchPalette": [json.loads(k) for k in hpal], "hatches": {p: hats[p] for p in sorted(hats, key=key)}})
dump_lines(DATA + "/multiblocks.json", multi)
glass = []
for g in resolve("block", "c:glass_blocks"):
    if "minecraft:" in g:
        b = next((x for x in J2B[g] if x in B_BLOCKS), None)
        if b:
            glass.append(b)
dump_lines(DATA + "/tags.json", {t: [b["id"] if "data" not in b else b for b in v] for t, v in sorted(USED_TAGS.items())} | {"block:c:glass_blocks": glass})

# ------------------------------------------------------------- nuclear, misc
nc = D["statics"]["nuclear.NuclearConstant"]
reg = {}
for f, c in D["statics"]["nuclear.FluidNuclearComponent"]["registry"].items():
    nb = {k.replace("val$", ""): x for k, x in c["neutronBehaviour"].items() if k != "_class"}
    prod = c["neutronProduct"]
    reg[f] = {"heatConduction": c["heatConduction"], **nb, "product": prod["stack"].split()[-1] if prod else None,
              "productAmount": c["neutronProductAmount"], "productProbability": c["neutronProductProbability"]}
dump_pretty(DATA + "/nuclear.json", {"constants": nc, "fluids": reg})

dm = lambda ns, p: load(f"{JAR}/data/{ns}/data_maps/{p}.json")["values"]
psu = D["statics"]["items.PortableStorageUnit"]
furnace_fuels = {}
for k, v in dm("neoforge", "item/furnace_fuels").items():
    for i in ([b["id"] for b in tag_items(k[1:])] if k.startswith("#") else [k]):
        furnace_fuels[i] = v["burn_time"]
vf = {}
for f in glob.glob(VANILLA + "/neoforge/data/neoforge/data_maps/item/furnace_fuels.json"):
    for k, v in load(f)["values"].items():
        for i in (tag_items(k[1:]) if k.startswith("#") else [bedrock_item(k)]):
            if i and not re.search("crimson_|warped_", i["id"]):          # the same file takes #minecraft:non_flammable_wood out again
                vf.setdefault(i["id"], v["burn_time"])
dump_pretty(DATA + "/misc.json", {
    "machineUpgrades": {short(k): v["extraMaxEu"] for k, v in dm(MI, "item/machine_upgrades").items()},
    "furnaceFuels": furnace_fuels, "vanillaFurnaceFuels": vf,
    "itemTooltips": {short(k): [c["translate"] for c in v["components"]] for k, v in dm(MI, "item/item_tooltips").items()},
    "machineTiers": {t["name"]: {k: t[k] for k in ("steam", "baseEu", "maxEu")} for t in D["statics"]["machines.init.MachineTier#enum"]},
    "lubricantMbPerTick": D["statics"]["machines.components.LubricantHelper"]["mbPerTick"],
    "hatchTypes": sorted(short(k) for k in D["statics"]["machines.multiblocks.HatchTypes"]["registeredHatches"]),
    "batteries": {short(k): v for k, v in psu["CAPACITY_PER_BATTERY"].items()}, "maxBatteryCount": psu["MAX_BATTERY_COUNT"],
    "steamDrillFullWater": D["statics"]["items.SteamDrillItem"]["FULL_WATER"],
    "dieselToolCapacityMb": D["statics"]["items.diesel_tools.DieselToolItem"]["CAPACITY"],
    "jetpackCapacityMb": D["statics"]["items.armor.JetpackItem"]["CAPACITY"],
    "gravichestplate": D["statics"]["items.armor.GraviChestPlateItem"],
    "code": src["constants"],
})

# ------------------------------------------- worldgen, advancements, trades
ores = []
placed = {p.split("/")[-1]: d for p, d in jar_json("worldgen/placed_feature/*.json")}
for p, d in jar_json("worldgen/configured_feature/*.json"):
    n = p.split("/")[-1]
    pl = {q["type"].split(":")[1]: q for q in placed[n]["placement"]}
    h = pl["height_range"]["height"]
    for t in d["config"]["targets"]:
        ores.append({"id": n, "block": short(t["state"]["Name"]), "replaces": t["target"]["tag"], "size": d["config"]["size"],
                     "discardOnAir": d["config"]["discard_chance_on_air_exposure"], "veinsPerChunk": pl["count"]["count"],
                     "distribution": h["type"].split(":")[1], "min": h["min_inclusive"], "max": h["max_inclusive"], "biomes": "overworld"})
dump_lines(DATA + "/worldgen.json", ores)

adv = {}
for p, d in jar_json("advancement/**/*.json"):
    disp = d.get("display")
    if not disp:
        adv[p[12:]] = {"criteria": d["criteria"]}
        continue
    ic = bedrock_item(disp["icon"]["id"])["id"]
    trig = {}
    for k, c in d["criteria"].items():
        cond = c.get("conditions") or {}
        its = [i["items"] for i in cond.get("items", [])] if "items" in cond else None
        trig[k] = {"trigger": c["trigger"], **({"items": its} if its else {"conditions": cond} if cond else {})}
    adv[p[12:]] = {"parent": short(d["parent"]) if "parent" in d else None, "icon": ic, "frame": disp.get("frame", "task"), "criteria": trig,
                   "titleKey": disp["title"]["translate"], "descriptionKey": disp["description"]["translate"], "hidden": disp.get("hidden", False),
                   **({"rewards": d["rewards"]} if "rewards" in d else {})}
dump_lines(DATA + "/advancements.json", adv)

trades = {}
for lvl, ts in D["villager_trades"].items():
    out = []
    for t in ts:
        a, b = t["itemStack"].split(" ")
        iid, n = (a, int(b[1:])) if b.startswith("x") else (b, int(a))
        out.append({"type": t["type"], "item": bedrock_item(iid)["id"], "count": n, "emeralds": t.get("emeraldAmount", t.get("emeraldCost")),
                    "maxUses": t["maxUses"], "xp": t["villagerXp"], "priceMultiplier": t["priceMultiplier"]})
    trades[lvl] = out
gift = [short(e["name"]) for _, d in jar_json("loot_table/gameplay/**/*.json") for e in d["pools"][0]["entries"]]
dump_pretty(DATA + "/villager.json", {"profession": "industrialist", "trades": trades, "heroGift": gift})

vm = {k: v for k, v in VMAP.items() if v != {"id": k}}
dump_lines(DATA + "/vanilla_id_map.json", dict(sorted(vm.items())))
dump_pretty(DATA + "/summary.json", {
    "source": "Modern Industrialization 2.5.14 (NeoForge 1.21.1)",
    "counts": {"blocks": len(blocks), "items": len(items), "fluids": len(D["fluids"]), "materials": len(materials), "machines": len(machines),
               "multiblockShapes": len(multi), "pipes": len(pipes), "advancements": len(adv), "oreGenerators": len(ores)},
    "recipesInJar": sum(counts.values()) + sum(v for k, v in skipped.items() if k != "conditional output (other mod)"),
    "recipesConverted": dict(sorted(counts.items())), "recipesConvertedTotal": sum(counts.values()),
    "recipesGenerated": {k: len(v) for k, v in generated.items()}, "skipped": dict(skipped), "notes": sorted(set(NOTES))})
print(json.dumps(load(DATA + "/summary.json"), indent=1))
