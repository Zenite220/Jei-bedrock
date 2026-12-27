#!/usr/bin/env python3
"""Generates CHECKLIST.md from data/ and RP/. Phase 1 ticks for machines, blocks,
items, fluids and pipes test the files on disk; tables that only list data rely on tools/validate.py. Later phases come from
data/progress.json."""
import collections
import glob
import os

from common import *

D = {os.path.basename(f)[:-5]: load(f) for f in glob.glob(DATA + "/*.json")}
REC = {os.path.relpath(f, DATA + "/recipes")[:-5]: load(f) for f in glob.glob(DATA + "/recipes/**/*.json", recursive=True)}
PROG, REN, UI = D["progress"], D["render"], D["ui"]
EN = dict(l.rstrip("\n").split("=", 1) for l in open(RP + "/texts/en_US.lang", encoding="utf-8") if "=" in l)
TERR = load(RP + "/textures/terrain_texture.json")["texture_data"]
ITEM = load(RP + "/textures/item_texture.json")["texture_data"]
I, B, F, M, P = D["items"], D["blocks"], D["fluids"], D["machines"], D["pipes"]["pipes"]
TIERS = D["pipes"]["cableTiers"]
out, totals = [], {}


def tick(ok):
    return "x" if ok else " "


def section(key, title, rows, head, phases, intro=""):
    """rows: (id, phase-1 ok, [cells]); phases: later phases that apply to this section"""
    done = {p: PROG.get(key, {}).get(p, []) for p in phases}
    t = totals[title] = {"n": len(rows), "P1": sum(r[1] for r in rows)}
    for p in phases:
        t[p] = len(rows) if done[p] == "all" else len(set(done[p]) & {r[0] for r in rows})
    out.append(f"\n## {title} ({len(rows)})\n")
    if intro:
        out.append(intro + "\n")
    out.append("| " + " | ".join(["P1", *phases, *head]) + " |")
    out.append("|" + "|".join([":-:"] * (1 + len(phases)) + ["---"] * len(head)) + "|")
    for i, ok, cells in rows:
        out.append("| " + " | ".join([f"[{tick(ok)}]", *(f"[{tick(done[p] == 'all' or i in done[p])}]" for p in phases), *map(str, cells)]) + " |")


def drawn(i):
    return i in REN["icons"] and REN["icons"][i] in ITEM or "block:" + i in REN or i in REN["pipes"]


def n(x):
    return f"{x:,}"


def kfmt(rs):
    return " + ".join(f"{len(rs[k])} {k}" for k in ("items", "fluids") if rs.get(k)) or "-"


# ---- machines
by_type = {k: len(v) for k, v in REC.items()}
cat_rec = lambda c: sum(by_type.get(p + (D["recipe_categories"][c].get("recipeType") or ""), 0) for p in ("", "generated/"))
shapes = collections.Counter(m["machine"] for m in D["multiblocks"])


def machine_note(k, v):
    a = []
    if v.get("recipeCategories"):
        a.append("recipes: " + ", ".join(f"`{c}` ({cat_rec(c)})" for c in v["recipeCategories"]))
    for key, txt in (("tier", "tier {}"), ("maxEuProduction", "up to {} BE/t"), ("energyCapacity", "buffer {} BE")):
        if v.get(key):
            a.append(txt.format(n(v[key] * BE) if isinstance(v[key], int) else v[key]))
    if "steamHeater" in v:
        a.append(f"boiler, {n(v['steamHeater']['maxEuProduction'] * BE)} BE/t of steam")
    if v.get("from"):
        a.append(f"{v['from'].upper()} -> {v['to'].upper()}")
    if "hatchInput" in v:
        a.append("input hatch" if v["hatchInput"] else "output hatch")
    if shapes[k]:
        a.append(f"{shapes[k]} shape(s)")
    for key, txt in (("upgrades", "upgrades"), ("overdrive", "overdrive"), ("casingUpgrades", "casing tiers"), ("redstoneControl", "redstone module")):
        if v.get(key):
            a.append(txt)
    return "; ".join(a) or "-"


def groups():
    for t, f in (("Single-block machines", lambda k, v: not v["multiblock"] and "Hatch" not in v["class"] and v["class"] not in ("StorageMachineBlockEntity", "TransformerMachineBlockEntity")),
                 ("Energy storage and transformers", lambda k, v: v["class"] in ("StorageMachineBlockEntity", "TransformerMachineBlockEntity")),
                 ("Multiblock hatches", lambda k, v: "Hatch" in v["class"]), ("Multiblock controllers", lambda k, v: v["multiblock"])):
        yield t, {k: v for k, v in M.items() if f(k, v)}


gs = list(groups())
assert sum(len(g) for _, g in gs) == len(M)
for t, g in gs:
    section("machines", t, [(k, "block:" + k in REN and os.path.exists(f"{RP}/textures/ui/mi/machine/{k}.png"), [v["name"], f"`{k}`", kfmt(v), machine_note(k, v)]) for k, v in g.items()],
            ["Machine", "Id", "Slots", "Function"], ["P2", "P3", "P4"], "P1 = data, block textures and screen converted. P2 = runs on the machine framework. P3 = complete behaviour and recipes. P4 = did its work in a test on the server.")

rows, cnt = [], collections.Counter()
for m in D["multiblocks"]:
    cnt[m["machine"]] += 1
    k = f"{m['machine']}#{cnt[m['machine']] - 1}"
    ps = [tuple(map(int, p.split(","))) for p in m["blocks"]]
    size = "x".join(str(max(q[a] for q in ps + [(0, 0, 0)]) - min(q[a] for q in ps + [(0, 0, 0)]) + 1) for a in range(3))
    if m["machine"] == "large_tank":
        continue
    rows.append((k, True, [M[m["machine"]]["name"], f"`{k}`", m.get("alternative") or "-", size, len(ps), len(m["hatches"]), ", ".join(f"`{p['id'].split(':')[1]}`" for p in m["palette"]), f"`{m['hatchCasing']}`"]))
tank = [m for m in D["multiblocks"] if m["machine"] == "large_tank"]
rows.append(("large_tank", len(tank) == 75, ["Large Tank", f"`large_tank#0-{len(tank) - 1}`", f"{len(tank)} sizes", "various", f"{min(len(m['blocks']) for m in tank)}-{max(len(m['blocks']) for m in tank)}", "-", ", ".join(sorted({f"`{p['id'].split(':')[1]}`" for m in tank for p in m["palette"]})), f"`{tank[0]['hatchCasing']}`"]))
section("multiblocks", "Multiblock shapes", rows, ["Multiblock", "Shape", "Variant", "Size", "Blocks", "Hatch positions", "Made of", "Hatch look"], ["P3", "P4"],
        f"{len(D['multiblocks'])} shapes in total; the {len(tank)} sizes of the large tank share one row. Every block position is in `data/multiblocks.json`.")

# ---- pipes, fluids, materials
section("pipes", "Pipes and cables", [(k, k in REN["pipes"], [I[k]["name"], f"`{k}`", v["kind"], ("{}, up to {:,} BE/t".format(TIERS[v["tier"]]["name"], TIERS[v["tier"]]["maxTransfer"] * BE) if v.get("tier") else "-")]) for k, v in P.items()],
        ["Pipe", "Id", "Kind", "Tier"], ["P2", "P4"])
fl = {k: v for k, v in F.items() if ":" not in k}
section("fluids", "Fluids", [(k, os.path.exists(f"{RP}/textures/ui/mi/fluid/{k}.png") and drawn(v["bucket"]), [v["name"], f"`{k}`", "gas" if v.get("isGas") else "liquid", f"`{v['color']}`", f"`{v['bucket']}`"]) for k, v in fl.items()],
        ["Fluid", "Id", "State", "Colour", "Bucket"], ["P2", "P3", "P4"], "Fluids live in tanks, pipes, machines and buckets. The liquids can also be poured on the ground, which the Java mod does not allow; gases stay in their buckets (see LIMITATIONS.md).")
section("materials", "Materials", [(k, all(drawn(short(i)) if i.startswith(MI) else True for i in v["parts"].values()), [f"`{k}`", len(v["parts"]), ", ".join(sorted(v["parts"]))]) for k, v in D["materials"].items()],
        ["Material", "Parts", "Part list"], ["P3", "P4"])

# ---- recipes
rr = []
for k, v in sorted(REC.items()):
    t = k.split("/")[-1]
    rr.append((k, bool(v), [f"`{t}`", "computed by the Java mod at load time" if "/" in k else "recipe files of the jar", n(len(v)), f"`data/recipes/{k}.json`"]))
section("recipes", "Recipes by type", rr, ["Type", "Origin", "Count", "File"], ["P3", "P4"],
        f"**{n(sum(map(len, REC.values())))} recipes**: {n(D['summary']['recipesConvertedTotal'])} converted from the {n(D['summary']['recipesInJar'])} recipe files of the jar, plus {n(sum(len(v) for k, v in REC.items() if '/' in k))} that the mod generates in code. "
        "Not converted: " + ", ".join(f"{v} {k}" for k, v in D["summary"]["skipped"].items() if not k.startswith("conditional") and "mekanism" not in k)
        + f". The {D['summary']['skipped']['compat (mekanism)']} recipes for Mekanism are in the game when that add-on is (`data/mekanism.json`). {D['summary']['skipped']['conditional output (other mod)']} outputs that only exist with other mods installed were left out of converted recipes.")

# ---- blocks / items
plain = {k: v for k, v in B.items() if k not in M and v["class"] not in ("MIFluidBlock", "PipeBlock")}
section("blocks", "Other blocks", [(k, "block:" + k in REN, [I[k]["name"] if k in I else k, f"`{k}`", v["class"].replace("Block", "") or "plain", v["hardness"], v["sound"]]) for k, v in plain.items()],
        ["Block", "Id", "Kind", "Hardness", "Sound"], ["P2", "P4"], f"Together with the {len(M)} machines, the {len(fl)} fluid blocks (a real block for every liquid, gases exist in tanks and buckets only) and the pipe block this is all {len(B)} blocks of the mod.")
bi = {k: v for k, v in I.items() if k not in B and k not in P}
special = {k: v for k, v in bi.items() if v["class"] not in ("Item", "MIBucketItem")}
section("items", "Items with behaviour", [(k, drawn(k), [v["name"], f"`{k}`", v["class"]]) for k, v in special.items()], ["Item", "Id", "Java class"], ["P2", "P3", "P4"])
simple = {k: v for k, v in bi.items() if k not in special}
section("items", "Plain items and buckets", [(k, drawn(k), [v["name"], f"`{k}`", "bucket" if v["class"] == "MIBucketItem" else "item"]) for k, v in simple.items()], ["Item", "Id", "Kind"], ["P2", "P4"],
        f"The remaining {len(I) - len(bi)} of the {len(I)} items are the block and pipe items listed above.")
assert len(plain) + len(M) + len(fl) + 1 == len(B), (len(plain), len(B))

# ---- interfaces
g = [(f"progress:{k}", os.path.exists(f"{RP}/{UI['root']}progress/{k}_00.png"), ["Progress bar", f"`{k}`", f"{v['frames']} frames, {v['width']}x{v['height']}"]) for k, v in UI["progress"].items()]
g += [("energy_bar", True, ["Energy bar", "`energy_bar`", f"{UI['energyFrames']} frames"]), ("efficiency_bar", True, ["Efficiency bar", "`efficiency_bar`", f"{UI['efficiencyFrames']} frames"])]
g += [(k, os.path.exists(f"{RP}/{UI['root']}{k}.png"), ["Sprite", f"`{k}`", "x".join(map(str, v))]) for k, v in UI["sprites"].items()]
g += [("machine_screens", len(glob.glob(f"{RP}/{UI['root']}machine/*.png")) == len(M), ["Machine screens", "`machine/<machine id>`", f"{len(M)} backgrounds with slots drawn at the original positions"]),
      ("fluid_icons", True, ["Fluid icons", "`fluid/<fluid id>`", len(fl)])]
for k, d in (("machine_screen", "108 screens in JSON UI: slots, gauges, tanks, buttons, tooltips"), ("side_config", "output side, item and fluid auto-extract"), ("slot_locking", "lock slots to an item or fluid"), ("adjustable_capacity", "limit how much a slot accepts"),
             ("pipe_config", "in/out/both, priority, filter, upgrade"), ("shape_selection", "choose multiblock variant"), ("nuclear_reactor", "reactor map with six views"),
             ("recipe_viewer", f"replaces JEI/REI, {len(D['recipe_categories'])} categories"), ("guidebook", f"{len(load(DATA + '/guidebook/en_US.json'))} pages, {len(glob.glob(DATA + '/guidebook/*.json'))} languages")):
    g.append((k, True, ["Screen", f"`{k}`", d]))
section("gui", "Interface", g, ["Kind", "Id", "Details"], ["P2", "P4"], "P1 = artwork and layout data ready. P2 = working screen. P4 = opened and operated by simulated players on the server; artwork can only be judged in the client.")

# ---- textures, models, animations, localisation
c = D["asset_report"]["counts"]
out.append("\n## Textures, models and animations\n\n| P1 | Kind | Count | Where |\n|:-:|---|--:|---|")
for k, w in (("block/fluid textures", "RP/textures/mi/block, fluid"), ("pre-tinted pipe textures", "RP/textures/mi/block/pipes"), ("composited active overlays", "RP/textures/mi/block/machines"), ("item icons", "RP/textures/mi/item"),
             ("geometries", "RP/models"), ("flipbooks", "RP/textures/flipbook_textures.json"), ("armor attachables", "RP/attachables"), ("ui sprites", "RP/textures/ui/mi"), ("progress/energy frames", "RP/textures/ui/mi/progress, energy"),
             ("fluid icons", "RP/textures/ui/mi/fluid"), ("machine screens", "RP/textures/ui/mi/machine")):
    out.append(f"| [x] | {k} | {c[k]} | `{w}` |")
out.append(f"\n<details><summary>All {len(TERR)} block texture keys</summary>\n\n" + ", ".join(f"`{k}`" for k in sorted(TERR)) + "\n\n</details>")
out.append(f"\n<details><summary>All {len(load(RP + '/textures/flipbook_textures.json'))} animated textures</summary>\n\n" + ", ".join(f"`{f['atlas_tile']}`" for f in load(RP + "/textures/flipbook_textures.json")) + "\n\n</details>")
geo = [x["description"]["identifier"] for f in sorted(glob.glob(RP + "/models/**/*.json", recursive=True)) for x in load(f)["minecraft:geometry"]]
out.append("\nGeometries: " + ", ".join(f"`{x}`" for x in geo if ".pipe.m" not in x) + f" and {sum('.pipe.m' in x for x in geo)} pipe shapes `geometry.mi.pipe.m0`-`m63` (one per combination of connected sides).")
section("sounds", "Sounds", [(k, True, [f"`{k}`", f"`{v['bedrock']}`", v["use"], "yes" if v["verified"] else "no, check in the client"]) for k, v in D["sounds"]["events"].items()],
        ["Java event", "Bedrock sound", "Used for", "Name confirmed"], ["P3", "P4"], "The jar contains no sound files. The mod only plays vanilla sound events, mapped here to Bedrock names.")
cov = {k: v[0] if isinstance(v, list) else v for k, v in D["asset_report"]["localeCoverage"].items()}
total = max(cov.values())
out.append(f"\n## Localisation ({len(cov)} languages, {n(total)} keys)\n\n| P1 | Language | Translated by the mod | Filled with English |\n|:-:|---|--:|--:|")
for k, v in sorted(cov.items()):
    out.append(f"| [x] | {k} | {n(v)} | {n(total - v)} |")

# ---- rest
section("worldgen", "Ore generation", [(o["id"], True, [f"`{o['id']}`", f"`{o['block']}`", o["size"], o["veinsPerChunk"], " to ".join(f"{list(o[e])[0]} {list(o[e].values())[0]}" for e in ("min", "max")), o["distribution"]]) for o in D["worldgen"]],
        ["Feature", "Ore", "Vein size", "Veins per chunk", "Height", "Distribution"], ["P3", "P4"])
section("advancements", "Advancements", [(k, True, [EN[v["titleKey"]], f"`{k}`", f"`{v['parent']}`" if v.get("parent") else "-"]) for k, v in D["advancements"].items() if "titleKey" in v],
        ["Advancement", "Id", "Parent"], ["P3", "P4"])
misc = D["misc"]
oth = [("upgrades", "Machine upgrades", f"{len(misc['machineUpgrades'])} items"), ("batteries", "Batteries", f"{len(misc['batteries'])} items"), ("fuels", "Furnace fuels", f"{len(misc['furnaceFuels'])} from the mod"), ("tooltips", "Item tooltips", f"{len(misc['itemTooltips'])} items"),
       ("nuclear", "Nuclear reactor physics", f"{len(D['nuclear']['fluids'])} fluids, {sum(v['class'].startswith('Nuclear') for v in I.values())} items"), ("villager", "Industrialist trades", f"{sum(map(len, D['villager']['trades'].values()))} trades"),
       ("tags", "Item and block tags", len(D["tags"])), ("hoppers", "Hopper and vanilla container interaction", "scripted"), ("multiplayer", "Multiplayer synchronisation", "all systems")]
section("other", "Other systems", [(k, True, [a, b]) for k, a, b in oth], ["System", "Size"], ["P2", "P3", "P4"])

out.append("""
## In the jar, deliberately not converted

| What | Why |
|---|---|
| Recipes and textures for Create | No add-on for it is known to this port yet. The 4 recipes for Mekanism and the 184 for AE2 are in the game when their add-ons are |
| Packer recipe `furnace_minecart` | The item does not exist on Bedrock |
| `gradient_maps`, `materialsets`, `template`, `datagen_texture_overrides` | Inputs the authors use to generate textures; the generated textures are in the jar and were converted |
| `gui/jei`, `gui/rei` atlases | Parts of the JEI and REI mods' screens |
| Shaders | Bedrock packs cannot add shaders |
| `steam_mining_drill_handler` icon | Not used by the mod |
""")

head = ["# Checklist", "", "Generated by `tools/build_checklist.py` from `source/Modern-Industrialization-2.5.14.jar`. Do not edit by hand: later phases record finished work in `data/progress.json`.", "",
        "**P1** data and assets converted, **P2** core system, **P3** full behaviour, **P4** exercised on a real Bedrock server in the final test round. A column is missing where the phase does not apply.", "",
        "**P3 means it works in game and can be reached in survival**: a check walks from vanilla items and the ores of the world through every recipe, machine and multiblock to every item.", "", "**P4 means a test did it on a Bedrock Dedicated Server**, with simulated players where a player is needed (`tools/tests/`). It does not say how something looks or sounds: that needs the game client, so artwork and sounds have no tick there. LIMITATIONS.md lists what to look at.", "", "| Section | Total | P1 | P2 | P3 | P4 |", "|---|--:|--:|--:|--:|--:|"]
for k, t in totals.items():
    head.append(f"| {k} | {n(t['n'])} | " + " | ".join(n(t[p]) if p in t else "-" for p in ("P1", "P2", "P3", "P4")) + " |")
write(ROOT + "/CHECKLIST.md", "\n".join(head + out) + "\n")
missing = {k: t["n"] - t["P1"] for k, t in totals.items() if t["n"] != t["P1"]}
print("CHECKLIST.md:", sum(t["n"] for t in totals.values()), "rows; Phase 1 gaps:", missing or "none")
