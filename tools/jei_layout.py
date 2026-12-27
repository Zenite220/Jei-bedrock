"""The recipe viewer beside every machine screen (JEI): where a recipe has its slots, and which slots of the block draw it.

The positions are those of the Java categories (client/compat/viewer/usage), seen through JEI, which cuts 4 px off every side.
One description feeds the JSON UI and pictures (jei_ui.py, called by build_ui.py) and the script tables (build_bp.py).

The screen is that of an entity (BP/scripts/ui/host.js), which has room enough: behind the slots of the machine lie those of the list at
the right edge of the screen (6 x 10 items) and of the window with recipes or the search. Every button has a slot of its own."""
from collections import OrderedDict

from common import *

CELLS, TABS, STATIONS, PER_PAGE, KEYS = 12, 5, 4, 3, "abcdefghijklmnopqrstuvwxyz_<"
SAVED_COLS, SAVED_ROWS = 3, 8                              # of the saved recipes at the left edge
SAVE = (48, 13)                                            # the longest word on the button to save, "Remover", with its edge
COLS, ROWS, FOUND, PAGES = 6, 10, 14, 45                  # of the list; results of a search on one page; so many pages of the list can be told apart by the text field
ITEMS, SAVED = COLS * ROWS, SAVED_COLS * SAVED_ROWS


def numbered(*names, **more):
    """name -> its first slot; more: name -> how many slots it has"""
    out, n = {}, 0
    for k, size in [*((k, 1) for k in names), *more.items()]:
        out[k] = n
        n += size
    return out, n


# The game writes the number of a slot in one byte, in a click and when it saves the entity: slot 256 would fall on slot 0, where the machine has
# its items. So no machine may have more than 256, and slots are scarce. What needs no picture or tooltip of its own has none: such a button
# stands on a slot that always holds something, the words of a place in the list ("names").
LIMIT = 256
# ---- the window: recipes, and the search in the same slots
O, _o = numbered("cat", "page", "ways", tabs=TABS, stations=STATIONS, cells=CELLS, text=PER_PAGE, plus=PER_PAGE, save=PER_PAGE)
S, _s = numbered("query", "page", found=FOUND)
OVER = max(_o, _s)
# ---- all slots of the viewer, counted from the first one behind the machine's. names: what the text field compares with; index: the same for whole pages
B, FIXED = numbered("book", "keys", "mine", "flag", "number", "saved_title", over=OVER, items=ITEMS, names=ITEMS)
B["saved"] = FIXED                                        # then the index; how many of both there are depends on the machine, see share()
# Where they lie in the container: the first ones at its end, the same for every machine, so that one window serves all of them. The pages stand
# before those, counted down, and the saved recipes right behind the slots of the machine.
TAIL = LIMIT - FIXED
fixed = lambda k, n=0: TAIL + B[k] + n
page_slot = lambda n: TAIL - 1 - n
_on = lambda n: B["names"] + n
B |= {k: _on(32 + n) for n, k in enumerate(("prev", "next", "saved_prev", "saved_next"))}
O |= {k: _on(n) - B["over"] for n, k in enumerate(("cat_prev", "cat_next", "page_prev", "page_next", "back", "search", "close"))}
S |= {"keys": _on(0) - B["over"], **{k: _on(28 + n) - B["over"] for n, k in enumerate(("page_prev", "page_next", "back", "close"))}}


def share(first):
    """(saved recipes on a page, pages of the list the text field can jump to) for a machine whose viewer begins at slot first"""
    room = LIMIT - first - FIXED
    saved = min(SAVED, max(6, (room - 30) // SAVED_COLS * SAVED_COLS))
    index = min(PAGES, room - saved)
    assert index >= 10, first
    return saved, index


WINDOW, AREA = (200, 166), (36, 160)                      # size, and where recipes begin and end
MARK = {k: f"§5§{c}" for k, c in {"open": "0", "recipes": "1", "search": "2", "steel": "3", "upgrade": "4", "lit": "5", "off": "6", "miss": "7", "small": "8", "ahead": "9", "behind": "a"}.items()}
lay_mark = lambda n: f"§6§{n // 16:x}§6§{n % 16:x}"         # which layout a page has

BLANK = {"in": [], "fin": [], "out": [], "fout": [], "art": [], "bar": None, "icon": None, "text": [], "free": []}
DARK, NEUTRONS, FAST, THERMAL, HEAT, TEMP = (64, 64, 64), (0x29, 0xA3, 0x29), (0xBC, 0x1A, 0x1A), (0x0C, 0x27, 0xB7), (0x00, 0x73, 0xBA), (0xD9, 0x4A, 0x1E)
rgb = lambda v: (v >> 16, v >> 8 & 255, v & 255)
NEUTRONS, FAST, THERMAL, HEAT, TEMP = map(rgb, (2728745, 12327450, 796583, 29626, 14240286))        # TextHelper and NeutronInteractionCategory


def place(l):
    """Where a recipe and its buttons stand in the window: (left edge, plus, save, what it needs besides); the last three from the top of the recipe."""
    W, (sw, sh), w, h = WINDOW[0], SAVE, l["w"], l["h"]
    if w > 178:                                              # as wide as the window: below it
        left = (W - w) // 2
        return left, (182, h + 1), (118, h + 1), (168, h + 1)
    left = max(3, (W - w - 2 - sw) // 2)
    x = min(left + w + 2, W - 3 - sw)
    return left, (x, h - 13), (x, h - 28 if l["icon"] else h - 13), (x + 16, h - 13)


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


def script_data():
    cats, lays, kinds = categories()
    return {"B": B, "TAIL": TAIL, "ITEMS": ITEMS, "OVER": OVER, "PAGES": PAGES, "O": O, "S": S, "KEYS": KEYS, "FOUND": FOUND, "MARK": MARK, "KINDS": kinds, "CATS": cats, "LAYS": [{"per": l["per"], "n": len(l["cells"]), "most": l["most"], "mark": lay_mark(i)} for i, l in enumerate(lays)]}
