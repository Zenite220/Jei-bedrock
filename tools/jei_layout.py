"""The recipe viewer beside every machine screen (JEI): where a recipe has its slots, and which slots of the block draw it.

The positions are those of the Java categories (client/compat/viewer/usage), seen through JEI, which cuts 4 px off every side.
One description feeds the JSON UI and pictures (jei_ui.py, called by build_ui.py) and the script tables (build_bp.py).

A block has at most 54 slots, so the viewer shares them with the machine: a small list of items beside the screen has its own,
and while a recipe is open the slots that draw gauges and buttons of the machine show the recipe instead."""
from collections import OrderedDict

from common import *

MAX_SLOTS = 54
CELLS, TABS, STATIONS, PER_PAGE, KEYS = 12, 5, 4, 3, "abcdefghijklmnopqrstuvwxyz_<"
# ---- what the shared slots show, recipes and search
O = {"cat": 0, "page": 1, "back": 2, "ways": 3, "tabs": 4, "stations": 4 + TABS, "cells": 4 + TABS + STATIONS}
O["text"] = O["cells"] + CELLS
O["plus"] = O["text"] + PER_PAGE
SHARED = O["plus"] + PER_PAGE
S = {"query": 0, "page": 1, "back": 2, "keys": 3, "found": 3 + len(KEYS) // 2}
FOUND = SHARED - S["found"]
WINDOW, AREA = (200, 166), (36, 160)                      # size, and where recipes begin and end
MARK = {k: f"§5§{c}" for k, c in {"open": "0", "recipes": "1", "search": "2", "steel": "3", "upgrade": "4", "lit": "5", "off": "6", "miss": "7", "small": "8"}.items()}
lay_mark = lambda n: f"§6§{n // 16:x}§6§{n % 16:x}"         # which layout a page has

BLANK = {"in": [], "fin": [], "out": [], "fout": [], "art": [], "bar": None, "icon": None, "text": [], "free": []}
DARK, NEUTRONS, FAST, THERMAL, HEAT, TEMP = (64, 64, 64), (0x29, 0xA3, 0x29), (0xBC, 0x1A, 0x1A), (0x0C, 0x27, 0xB7), (0x00, 0x73, 0xBA), (0xD9, 0x4A, 0x1E)
rgb = lambda v: (v >> 16, v >> 8 & 255, v & 255)
NEUTRONS, FAST, THERMAL, HEAT, TEMP = map(rgb, (2728745, 12327450, 796583, 29626, 14240286))        # TextHelper and NeutronInteractionCategory


def most_used():
    """type -> how many of each kind of slot any recipe fills"""
    out = {}
    for f in glob.glob(f"{DATA}/recipes/*.json") + glob.glob(f"{DATA}/recipes/generated/*.json"):
        t = os.path.basename(f)[:-5]
        for r in load(f):
            if "duration" in r:
                n = [len(r.get(k, [])) for k in ("item_inputs", "fluid_inputs", "item_outputs", "fluid_outputs")]
                out[t] = [max(a, b) for a, b in zip(out.get(t, [0] * 4), n)]
    return out


def machine(c, most):
    """MachineCategory.buildLayout and buildWidgets"""
    P = [p for k in ("itemInputs", "itemOutputs", "fluidInputs", "fluidOutputs") for p in c[k]]
    x, X, y, Y = min(p[0] for p in P), max(p[0] for p in P) + 16, min(p[1] for p in P), max(p[1] for p in P) + 16
    w, h = max(X - x + 15, 120), Y - y + 25
    dx, dy = int((w - X + x) / 2) - x - 4, 17 - y - 4
    at = lambda k: [(a + dx, b + dy) for a, b in c[k]]
    p = c["progressBar"]
    return {**BLANK, "w": w - 8, "h": h - 8, "in": at("itemInputs"), "fin": at("fluidInputs"), "out": at("itemOutputs"), "fout": at("fluidOutputs"), "most": most[c["recipeType"]],
            "bar": (p["renderX"] + dx, p["renderY"] + dy, p["progressBarType"]), "icon": True,
            "text": [(13, 1, 70, "left", DARK), (w - 1, 1, 60, "right", DARK)]}


# ---- the limits of the tiers: SingleBlockCraftingMachines.registerReiTiers, MultiblockMachines
ANY = 1 << 40
BY_NAME = {"steam_blast_furnace": (1, 4), "steam_quarry": (1, 4), "electric_quarry": (5, ANY), "electric_blast_furnace_cupronickel_coil": (5, 32), "electric_blast_furnace_kanthal_coil": (33, 128)}


def limits(cats):
    out, last = {}, {}
    for k in sorted(cats, key=lambda k: (cats[k]["recipeType"], [k.startswith(p) for p in ("bronze_", "steel_", "")].index(True))):
        t = cats[k]["recipeType"]
        if cats[k]["isMultiblock"]:
            out[k] = BY_NAME.get(k, (0, ANY))
            continue
        top = 2 if k.startswith("bronze_") else 4 if k.startswith("steel_") else ANY
        out[k] = (last.get(t, 0), top)
        last[t] = top + 1
    return out


def categories():
    """-> (categories in the order of JEI, layouts). A category: id, type of its recipes, limits of energy, machines, icon, name, layout, how it is powered (1 both, 2 steam, 3 electricity), multiblock?"""
    cats, most = load(f"{DATA}/recipe_categories.json"), most_used()
    out, lays, seen = [], [], {}

    def lay(l):
        k = json.dumps(l, sort_keys=True)
        if k not in seen:
            seen[k] = len(lays)
            most_ = l.get("most") or [len(l[k]) for k in ("in", "fin", "out", "fout")]
            cells, i = [], 0
            for kind, n in zip(("in", "fin", "out", "fout"), most_):
                cells += [(kind, *p) for p in l[kind][:n]]
            cells += [("free", *p) for p in l["free"]]
            assert len(cells) <= CELLS, (l, len(cells))
            room = AREA[1] - AREA[0]
            per = min(PER_PAGE, CELLS // max(1, len(cells)), room // (l["h"] + 4), l.get("per", 9))
            gap = (room - per * l["h"]) // (per + 1)
            lays.append({**l, "cells": cells, "most": most_, "per": per, "tops": [AREA[0] + gap + k * (l["h"] + gap) for k in range(per)]})
        return seen[k]

    M, V, limit = f"{MI}:", "minecraft:", limits(cats)
    # vanilla categories as JEI draws them, and the forge hammer
    grid = [(1 + 18 * x, 1 + 18 * y) for y in range(3) for x in range(3)]
    out.append(["crafting", "crafting", 0, ANY, [V + "crafting_table"], V + "crafting_table", "text." + MI + ".be.Craft_crafting", lay({**BLANK, "w": 116, "h": 54, "in": grid, "out": [(95, 19)], "bar": (61, 18, "arrow")})])
    burn = {**BLANK, "w": 82, "h": 54, "in": [(1, 1)], "out": [(61, 19)], "bar": (25, 18, "arrow"), "art": [("flame", 2, 20)], "text": [(82, 45, 60, "right", (128, 128, 128))]}
    for t, b in (("smelting", "furnace"), ("blasting", "blast_furnace")):
        out.append([t, t, 0, ANY, [V + b], V + b, f"text.{MI}.be.Craft_{t}", lay(burn)])
    out.append(["smithing", "smithing", 0, ANY, [V + "smithing_table"], V + "smithing_table", f"text.{MI}.be.Craft_smithing", lay({**BLANK, "w": 108, "h": 28, "in": [(1, 6), (19, 6), (37, 6)], "out": [(91, 6)], "bar": (61, 5, "arrow")})])
    sx, sy = 150 // 2 - 25 - 4, 40 // 2 - 18 - 4
    out.append(["forge_hammer", "forge_hammer", 0, ANY, [M + "forge_hammer"], M + "forge_hammer", f"tile.{MI}:forge_hammer.name", lay({**BLANK, "w": 142, "h": 32, "in": [(sx + 5, sy + 6)], "out": [(sx + 62, sy + 6)], "bar": (sx + 29, sy + 4, "arrow"),
                "art": [("hammer", sx - 24, sy + 5)], "text": [(sx - 24, 24, 130, "left", DARK)]})])
    fuels = [M + k for k in ("lv_diesel_generator", "mv_diesel_generator", "hv_diesel_generator", "large_diesel_generator", "large_steam_boiler", "advanced_large_steam_boiler", "high_pressure_large_steam_boiler",
                             "high_pressure_advanced_large_steam_boiler", "diesel_jetpack", "diesel_chainsaw", "diesel_mining_drill")]
    out.append(["fluid_fuels", "", 0, 0, fuels, M + "diesel_bucket", f"text.{MI}.FluidFuels", lay({**BLANK, "w": 142, "h": 27, "fin": [(11, 6)], "text": [(36, 10, 100, "left", DARK)]})])
    out.append(["multiblock", "", 0, 0, [M + "wrench"], M + "wrench", f"text.{MI}.MultiblockMaterials", lay({**BLANK, "w": 142, "h": 70, "per": 1, "out": [(63, 1)], "in": [(12 + 18 * (k % 6), 25 + 18 * (k // 6)) for k in range(11)]})])
    # NeutronInteractionCategory and ThermalInteractionCategory: one layout for each kind of page
    cx, cy, w = 71, 36, 142
    big = {**BLANK, "w": 142, "h": 82, "per": 1}
    title = (cx, cy - 34, 140, "center", DARK)
    hit = lambda kind, more, free: lay({**big, "in": [(62, cy)], "art": [(kind, 62 - 53, cy - 19)], "free": free, "text": [title, (42, cy - 15, 50, "center", DARK), (92, cy + 35, 50, "center", NEUTRONS), *more]})
    neutron = {"fast": hit("neutron_fast", [(122, cy + 20, 50, "center", FAST), (122, cy - 10, 50, "center", THERMAL)], [(110, cy)]), "thermal": hit("neutron_thermal", [], []),
               "fission": lay({**big, "in": [(48, cy)], "art": [("fission", 48 - 28, cy - 7)], "text": [title, (cx, cy + 35, 140, "center", NEUTRONS), (30, cy + 23, 50, "center", NEUTRONS), (103, cy + 23, 60, "center", DARK), (103, cy - 12, 60, "center", DARK)]}),
               "product": lay({**big, "in": [(27, cy)], "out": [(97, cy)], "bar": (50, cy - 2, "long_arrow"), "text": [title, (cx, cy + 20, 140, "center", DARK)]})}
    out.append(["neutron_interaction", "", 0, 0, [M + "nuclear_reactor"], M + "uranium_fuel_rod", f"text.{MI}.NeutronInteraction", neutron["fast"]])
    tall = {**BLANK, "w": 142, "h": 92, "per": 1, "in": [(62, 18)]}
    thermal = {"heat": lay({**tall, "text": [(71, 4, 140, "center", DARK), (71, 46, 140, "center", HEAT), (71, 58, 140, "center", TEMP)]}),
               "graph": lay({**tall, "art": [("graph", 6, 41)], "text": [(71, 4, 140, "center", DARK), (7, 82, 40, "left", (255, 255, 255)), (71, 82, 50, "center", (255, 255, 255)), (136, 82, 50, "right", (255, 255, 255)), (7, 43, 30, "left", (255, 255, 255)), (136, 72, 20, "right", (255, 255, 255))]})}
    out.append(["thermal_interaction", "", 0, 0, [M + "nuclear_reactor"], M + "small_heat_exchanger", f"text.{MI}.ThermalInteraction", thermal["heat"]])
    for k, c in cats.items():
        out.append([k, c["recipeType"], *limit[k], [M + s for s in c["workstations"]], M + c["workstations"][0], f"rei_categories.{MI}.{k}", lay(machine(c, most)), {"BOTH": 1, "STEAM_ONLY": 2, "ELECTRIC_ONLY": 3, "NEITHER": 0}[c["steamMode"]], c["isMultiblock"]])
    return out, lays, {**{"neutron_" + k: v for k, v in neutron.items()}, **{"thermal_" + k: v for k, v in thermal.items()}}


def plan(s, first, used):
    """Which slots of a machine the viewer gets: first is the first slot that draws, used how many the machine needs for itself."""
    free = MAX_SLOTS - first - used
    assert free >= 1, (s, free)
    n = min(28, free - 2)
    cols = 4 if n >= 12 else 3
    n = max(0, n - n % cols)
    flag = first + used
    own = range(flag + 1, flag + 2 + n) if n else range(0)
    keep = MAX_SLOTS - first - 1 - len(own) >= SHARED       # the list stays beside an open recipe
    shared = [i for i in range(first, MAX_SLOTS) if i != flag and not (keep and i in own)][:SHARED]
    assert len(shared) == SHARED, (s, len(shared))
    return {"flag": flag, "n": n, "cols": cols, "keep": keep, "shared": shared}


def script_data():
    cats, lays, kinds = categories()
    return {"O": O, "S": S, "KEYS": KEYS, "FOUND": FOUND, "MARK": MARK, "KINDS": kinds, "CATS": cats, "LAYS": [{"per": l["per"], "n": len(l["cells"]), "most": l["most"], "mark": lay_mark(i)} for i, l in enumerate(lays)]}
