"""Where everything sits on the machine screens, taken from the Java screen classes.

One description feeds three outputs: the JSON UI files and pictures (build_ui.py), and the block containers, the
hidden display items and the script tables (build_bp.py). A Bedrock screen can only show what lies in the slots of
the block, so gauges, tanks, buttons and texts are items in extra slots behind the real ones:

    slots 0..n-1     the item slots of the machine
    then             the slots of the panel on the right (redstone module, upgrades, hull, overdrive module)
    then             the display slots; `spec` tells the script what to put there
"""
from common import *

MAX_SLOTS = 54                                                 # limit of minecraft:block_entity
MODULE = {"REDSTONE_MODULE": "redstone", "UPGRADES": "upgrade", "CASINGS": "casing", "OVERDRIVE_MODULE": "overdrive"}
SEGMENT, SEGMENTS = 25, 4                                      # the 100 px bars are drawn in four pieces
CHEST = "configurable_chest"
TANK_SIZES = [3, 5, 5]

# Java's default font, advance in pixels
WIDTH = {**{c: 2 for c in "!.,:;|i'"}, **{c: 3 for c in "l`"}, **{c: 4 for c in "tI[] "}, **{c: 5 for c in "fk<>(){}*\""}, "@": 7, "~": 7}
text_width = lambda s: sum(WIDTH.get(c, 6 if ord(c) < 0x2000 else 9) for c in s)

# reactor cells: columns and rows 1..9 of the largest grid. Small to Large fit completely; Extreme scrolls in rows 3 to 6.
LARGE = [(c, r) for r in range(1, 10) for c in range(1, 10) if abs(c - 5) <= 3 and abs(r - 5) <= {0: 3, 1: 3, 2: 2, 3: 1}[abs(c - 5)]]
CELLS = LARGE + [(c, r) for r in range(3, 7) for c in range(1, 10) if (c, r) not in LARGE]


def shape_texts(m, texts):
    """The widest label of the shape panel, over all languages with Latin or Cyrillic letters."""
    w = 0
    for line in m["ui"]["shape_selection"]:
        for k in line["translations"]:
            for lang_, t in texts.items():
                if lang_[:2] not in ("ja", "ko", "zh"):
                    w = max(w, text_width(t.get(k, "").replace("%s", "9")))
    return w


def layout(s, m, texts):
    """-> {width, height, slots, n, modules, spec, els}: els are dicts with t(ype), i(ndex) and the Java position."""
    g, ui = m["gui"], m.get("ui") or {}
    w, h = g["width"], g["height"]
    items, fluids = m.get("items") or [], m.get("fluids") or []
    els, spec = [], []
    n = len(items)
    modules = [MODULE[k] for k in ui.get("slot_panel", [])]
    first = n + len(modules)

    def show(what, *els_):
        i = first + len(spec)
        spec.append(what)
        els.extend({"i": i, **e} for e in els_)
        return i

    pic = lambda x, y, size=32, layer=6: {"t": "pic", "x": x, "y": y, "s": size, "l": layer}
    hint = lambda x, y, a, b: {"t": "hint", "x": x, "y": y, "w": a, "h": b}
    press = lambda x, y, k, name, tip=True, kind="press": {"t": kind, "x": x, "y": y, "w": k, "name": name, "tip": tip}
    label = lambda x, y, a, color, align="left", pad=0, shadow=False, layer=8: {"t": "label", "x": x, "y": y, "w": a, "color": color, "align": align, "pad": pad, "shadow": shadow, "l": layer}

    if "machine_problems_display" in ui:
        show(["problem"], *(pic(x["x"] - 2, x["y"] - 2, layer=2) for x in items + fluids if "playerInsert" not in x["flags"]))
    if s == CHEST:
        assert n == 27
        for k in range(9):                                     # three slots per item, there is no room for one each
            show(["frames", k * 3], pic(items[k * 3]["x"] - 1, items[k * 3]["y"] - 1, 64, 3))
    else:
        for i, x in enumerate(items):
            show(["frame", i], pic(x["x"] - 1, x["y"] - 1, layer=3), label(x["x"] - 1, x["y"] + 9, 18, "white", "right", shadow=True))
            show(["ghost", i], pic(x["x"], x["y"], 16, 5))
    for i, x in enumerate(fluids):
        show(["fluidframe", i], pic(x["x"] - 1, x["y"] - 1, layer=3))
        show(["fluid", i], pic(x["x"], x["y"], 16, 5), press(x["x"], x["y"], 16, "slot"))
    for i, x in enumerate(items):
        els.append({"t": "slot", "i": i, "x": x["x"] - 1, "y": x["y"] - 1})
    if modules:
        els.append({"t": "image", "x": w, "y": 10, "w": 31, "h": 14 + 20 * len(modules), "tex": f"panel_right_{len(modules)}", "l": 1})
        for j, k in enumerate(modules):
            y = 19 + 20 * j
            els += [{"t": "image", "x": w + 5, "y": y - 1, "w": 18, "h": 18, "tex": "slot/" + {"redstone": "redstone_module", "upgrade": "upgrades", "casing": "casings", "overdrive": "overdrive_module"}[k], "l": 2},
                    {"t": "slot", "i": n + j, "x": w + 5, "y": y - 1}]
    if "energy_bar" in ui:
        e = ui["energy_bar"]
        show(["energy"], pic(e["renderX"], e["renderY"]), hint(e["renderX"], e["renderY"], 13, 18))
    if "progress_bar" in ui:
        p = ui["progress_bar"]
        for part in range(0, p["width"], 20):
            show(["progress", p["progressBarType"], part // 20], pic(p["renderX"] + part, p["renderY"]))
    if "gunpowder_overclock_gui" in ui:
        p = ui["gunpowder_overclock_gui"]
        show(["gunpowder"], pic(p["renderX"], p["renderY"]), hint(p["renderX"], p["renderY"], 20, 20))
    for k, name in (("recipe_efficiency_bar", "efficiency"), ("temperature_bar", "temperature")):
        if k in ui:
            for part in range(SEGMENTS):
                x, y = ui[k]["renderX"] + part * SEGMENT, ui[k]["renderY"]
                show([name, part, *([ui[k]["temperatureMax"]] if k == "temperature_bar" else [])], pic(x, y), hint(x, y, SEGMENT, 2))
    bx = 152
    if g["lockButton"]:
        show(["lock"], pic(bx, 4), press(bx, 4, 20, "hover", kind="shift"))
        bx -= 22
    if "auto_extract" in ui:
        for k, name in (("hasExtractFluids", "fluid_auto"), ("hasExtractItems", "item_auto")):
            if ui["auto_extract"][k]:
                show([name, ui["auto_extract"]["display"].lower()], pic(bx, 4), press(bx, 4, 20, "hover"))
                bx -= 22
    if "crafting_multiblock_gui" in ui or "generator_multiblock_gui" in ui:
        show(["info"], label(10, 21, 156, "white", pad=1))
    if "shape_selection" in ui:
        lines = ui["shape_selection"]
        tw = shape_texts(m, texts)
        pw, ph = 25 + tw + 22, 46 + 16 * (len(lines) - 1) - 10 + 12 + 5 + 3        # ShapeSelectionClient.Renderer
        inner = []
        for k, line in enumerate(lines):
            y = 46 + 16 * k
            for step, x, a in ((-1, -pw + 8, "previous"), (1, -17, "next")):
                i = show(["shape", k, step, int(line["useArrows"])])
                inner += [{**pic(x, y), "i": i}, {**press(x, y, 12, "hover_small", False), "i": i}]
            i = show(["shapename", k, line["translations"]])
            inner.append({**label(-pw + 25, y + 2, tw, "dark", "center"), "i": i})
        if "large_tank_fluid_display" in ui:
            i = show(["volume"])
            inner.append({**label(-pw + 14, 24, pw - 19, "dark"), "i": i})
        els.append({"t": "shapes", "w": pw, "h": ph, "els": inner})
    if "large_tank_fluid_display" in ui:
        show(["tank"], *(pic(77 + 16 * a, 19 + 16 * b, 16, 4) for a in range(2) for b in range(3)), hint(77, 19, 32, 48))
        for row in range(3):
            show(["tankempty", row], pic(77, 19 + 16 * row, layer=5))
        els.append({"t": "image", "x": 77, "y": 19, "w": 32, "h": 48, "tex": "tank/scale", "l": 7})
    if "nuclear_reactor_gui" in ui:
        for c, r in CELLS:
            x, y = 7 + 18 * (c - 1), 7 + 18 * (r - 1)
            show(["cell", c, r], pic(x, y), {"t": "heat", "x": x, "y": y}, hint(x, y, 18, 18))
        show(["mode"], pic(152, 4), press(152, 4, 20, "hover", kind="shift"))
        show(["neutrons"], pic(152, 150), press(152, 150, 20, "hover", kind="shift"))
        show(["reactortext"], label(8, 16, 140, "white"), {**press(8, 15, 140, "none", False), "h": 10})
    slots = first + len(spec)
    assert slots <= MAX_SLOTS, (s, slots)
    return {"width": w, "height": h, "invY": g["inventoryY"], "slots": slots, "n": n, "modules": modules, "spec": spec, "els": els, "titleWidth": bx + 22 - 8}


# ------------------------------------------------------------------ display items
def fluid_items():
    return [short(f).replace("minecraft:", "") for f in load(f"{DATA}/fluids.json")]


NUCLEAR_FLUIDS = ["water", "high_pressure_water", "heavy_water", "high_pressure_heavy_water"]


def display_items():
    """Hidden item -> translation key of its name (None: the script always names it)."""
    data, ui = load(f"{DATA}/items.json"), load(f"{DATA}/ui.json")
    T = f"text.{MI}."
    fluid_key = lambda f: f"tile.{f}.name" if f in ("water", "lava") else f"tile.{MI}:{f}.name"
    out = {"none": None, "slot": T + "Empty", "text": None, "problem": None, "gunpowder": None, "item_player": None, "item_machine": None, "fluid_player": None, "fluid_machine": None, "fluid_none": T + "Empty"}
    out |= {f"frames_{k}": None for k in range(1, 8)}
    out |= {f"energy_{k}": None for k in range(19)}
    for p, v in ui["progress"].items():
        for part in range(0, v["width"], 20):
            out |= {f"{p}{part // 20 or ''}_{k}": None for k in range((v["height"] if v["vertical"] else 20) + 1)}
    out |= {f"bar_{k}": None for k in range(SEGMENT + 1)}
    out |= {f"{b}_{a}": None for b in ("lock", "item_auto", "fluid_auto", "previous", "next", "minus", "plus") for a in ("on", "off")}
    out |= {"fluid_" + f: fluid_key(f) for f in fluid_items()}
    out |= {f"empty_{k}": None for k in range(1, 17)}
    out |= {"cell_item": T + "Empty", "cell_fluid": T + "Empty"}
    out |= {"cell_" + short(k): f"item.{k}.name" for k, v in nuclear_items().items()}
    out |= {"cell_" + f: fluid_key(f) for f in NUCLEAR_FLUIDS}
    out |= {f"mode_{k}": None for k in range(6)} | {f"neutrons_{k}": None for k in range(3)}
    return {"ui_" + k: v for k, v in out.items()}


def nuclear_items():
    return {f"{MI}:{k}": v for k, v in load(f"{DATA}/items.json").items() if "nuclear" in v}


# ------------------------------------------------------------------ texts
TEXTS = """Empty Progress BaseEuRecipe CurrentEuRecipe EfficiencyTicks EfficiencyFactor EfficiencyEu EfficiencyDefaultMessage EfficiencyMaxOverclock Temperature MaxTemp GunpowderTime
MachineMultipleRecipes1 MachineMultipleRecipes2 MultiblockShapeValid MultiblockShapeInvalid MultiblockStatusActive GeneratorCurrentEu GeneratorMaxEu EuT EuMaxed
ItemAutoInsertOn ItemAutoInsertOff ItemAutoExtractOn ItemAutoExtractOff FluidAutoInsertOn FluidAutoInsertOff FluidAutoExtractOn FluidAutoExtractOff LockingModeOn LockingModeOff
ShapeTextWidth ShapeTextHeight ShapeTextDepth ShapeTextSmall ShapeTextMedium ShapeTextLarge ShapeTextExtreme NuclearFuelMode TemperatureMode NeutronAbsorptionMode NeutronFluxMode
NeutronGenerationMode EuGenerationMode FastNeutron ThermalNeutron Both NeutronsRate EfficiencyNuclear be.ReactorRows""".split()


def screen_texts():
    """The first line of an item's tooltip is its name, which cannot be translated by the client. The script picks these by the viewer's language."""
    out = {}
    for f in sorted(glob.glob(f"{RP}/texts/*.lang")):
        t = dict(l.split("=", 1) for l in open(f, encoding="utf-8").read().splitlines() if "=" in l and not l.startswith("#"))
        d = {k: t[f"text.{MI}.{k}"] for k in TEXTS}
        d |= {k: v for k, v in t.items() if k.startswith("ebf_tier.")}
        out[os.path.basename(f)[:-5]] = d
    return out


def layouts():
    texts = {k: {(a if a.startswith("ebf") else f"text.{MI}.{a}"): b for a, b in v.items()} for k, v in screen_texts().items()}
    return {s: layout(s, m, texts) for s, m in load(f"{DATA}/machines.json").items() if s != "large_tank_hatch"}
