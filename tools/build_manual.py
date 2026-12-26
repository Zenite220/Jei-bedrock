#!/usr/bin/env python3
"""The manual in the pause menu: RP/ui/pause_screen.json, its pictures and its texts. Runs last, after build_tablet.py.

No script is part of it. A button at the top of the pause menu is a toggle, and so are the chapters and pages behind it; what a page shows is bound to its toggle.
What it says is in data/manual/*.txt, which page has what in manual_pages.py; numbers, recipes, structures and names come from the data of the add-on.
Multiblocks are put together block by block in half a minute: every piece is a picture whose alpha and offset are animated, in an endless loop."""
import sys
import unicodedata
from multiprocessing import Pool

sys.argv = sys.argv[:1]
from guide_art import *
import guide_art as art
import preview_ui
from manual_pages import CHAPTERS, WORDS_IN, HATCHES, SHAPE_OF, RECIPES_OF

ART, URL = f"{RP}/textures/ui/mi/manual", "textures/ui/mi/manual/"
WHITE = "textures/ui/white_background"
data = lambda f, n: json.loads(re.search(rf"export const {n} = (.*?);\n", open(f"{ROOT}/BP/scripts/data/{f}.js", encoding="utf-8").read(), re.S)[1])
RECIPES, CRAFT, SHAPES, MACHINE = data("recipes", "RECIPES"), data("book", "CRAFT"), data("shapes", "SHAPES"), data("machines", "MACHINES")
STORAGE, DRAWN, FLAT = data("machines", "STORAGE"), set(json.loads(re.search(r'DRAWN = (".*?");', open(f"{ROOT}/BP/scripts/data/icons.js").read())[1]).split("|")), data("icons", "FLAT")
MATERIALS, FLUIDS, SCREENS = load(f"{DATA}/materials.json"), load(f"{DATA}/fluids.json"), load(f"{DATA}/manual_screens.json")
CASING = {(x["machine"]): x["hatchCasing"] for x in load(f"{DATA}/multiblocks.json")}
OURS = set(load(f"{DATA}/items.json")) | set(load(f"{DATA}/blocks.json"))
BE = 10
first = lambda x: x if isinstance(x, str) else x[0]
full = lambda i: i if ":" in i else f"{MI}:{i}"
os.makedirs(ART, exist_ok=True)
SAMPLE_ROOT = SAMPLES[:-len("textures/")]

# ---------------------------------------------------------------- pictures of items


pic_cache = {}


def art_of(i, px):
    """Any item, by the picture the forms show for it (build_icons.py), or drawn when it has to be bigger."""
    if (i, px) in pic_cache:
        return pic_cache[i, px]
    if i.startswith("fluid|"):
        im = Image.open(f"{RP}/textures/ui/mi/fluid/{i[6:].split(':')[-1]}.png").convert("RGBA")
        im = im.crop((0, 0, im.width, im.width)).resize((px, px), 0)
    elif i.startswith(MI) and px > 32 and look(i):
        im = draw([((0, 0, 0), i)], (px, px))
    else:
        k = i.replace("minecraft:", "v_").replace(MI + ":", "")
        rel = f"ui/mi/item/{k}" if k in DRAWN else FLAT.get(k) or f"items/{i.split(':')[1]}"
        f = next(p for d in (RP + "/textures/", SAMPLES) for e in (".png", ".tga") if os.path.exists(p := d + rel + e))
        im = Image.open(f).convert("RGBA")
        im = im.crop((0, 0, im.width, min(im.width, im.height)))
        im = im.resize((px, px), 0 if px >= im.width else Image.Resampling.BOX)
    pic_cache[i, px] = im
    return im


def digits(im, n, x, y, k):
    """A small number with its right end at x and its lower end at y."""
    s = str(n)
    for shade, c in ((1, (40, 40, 40, 255)), (0, (255, 255, 255, 255))):
        for j, d in enumerate(s):
            for q, bit in enumerate(DIGITS.get(d, "")):
                if bit == "1":
                    X, Y = x - 6 * (len(s) - j) + q % 5 + shade, y - 8 + q // 5 + shade
                    im.paste(c, (X * k, Y * k, (X + 1) * k, (Y + 1) * k))


saved = {}


def save(im, name, colors=128):
    im = im.quantize(colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    im.save(f"{ART}/{name}.png", optimize=True)
    saved[name] = im.size
    return URL + name


# ---------------------------------------------------------------- names in every language
BEDROCK_KEYS = {"brick_block": "tile.brick_block", "cobblestone": "tile.cobblestone", "coal": "item.coal", "paper": "item.paper", "stone": "tile.stone.stone", "lapis_lazuli": "item.dye.blue", "bone_meal": "item.dye.white",
                "oak_planks": "tile.planks.oak", "white_wool": "tile.wool.white", "water_bucket": "item.bucketWater", "lava_bucket": "item.bucketLava", "acacia_leaves": "tile.leaves.acacia", "acacia_planks": "tile.planks.acacia", "acacia_log": "tile.log.acacia",
                "allium": "tile.red_flower.allium", "red_sand": "tile.sand.red", "nether_star": "item.netherStar", "netherite_upgrade_smithing_template": "upgrade.netherite_upgrade", "black_dye": "item.dye.black", "sea_lantern": "tile.seaLantern", "iron_chain": "item.chain", "enchanted_golden_apple": "item.appleEnchanted", **{x: f"tile.stone.{x}" for x in ("andesite", "diorite", "granite")},
                **{f"{x}_coral{s}": t.format(c) for x, c in (("tube", "blue"), ("brain", "pink"), ("bubble", "purple"), ("fire", "red"), ("horn", "yellow")) for s, t in (("", "tile.coral.{}"), ("_block", "tile.coral_block.{}"), ("_fan", "tile.coral_fan.{}_fan"))}}


class Lang:
    def __init__(self, code):
        self.code = code
        self.own = dict(l.split("=", 1) for l in open(f"{RP}/texts/{code}.lang", encoding="utf-8").read().splitlines() if "=" in l and not l.startswith("mi.m."))
        self.game = {}
        for c in ("en_US", code):
            for l in open(f"{SAMPLE_ROOT}texts/{c}.lang", encoding="utf-8-sig").read().splitlines():
                if "=" in l and not l.startswith("#"):
                    k, v = l.split("=", 1)
                    self.game[k] = v.split("\t")[0].strip()

    def name(self, i):
        i = i[6:] if i.startswith("fluid|") else full(i)
        if i.startswith(MI):
            return next(self.own[k] for k in (f"tile.{i}.name", f"item.{i}.name") if k in self.own)
        n = i.split(":")[1]
        dye = re.match(r"(.*)_(dye|wool|carpet|concrete|terracotta|stained_glass|stained_glass_pane)$", n)
        for k in (BEDROCK_KEYS.get(n, ""), f"item.{n}", f"tile.{n}", f"tile.{n}.default", *((f"{'item' if dye[2] == 'dye' else 'tile'}.{dye[2]}.{dye[1]}",) if dye else ())):
            if k + ".name" in self.game:
                return self.game[k + ".name"]
        missing.add(i)
        return n


missing = set()


def read_texts(f):
    """[page] Title / what it is for / > how to use it / * hints; a line of its own is a paragraph."""
    out, page = {}, None
    for l in open(f"{DATA}/manual/{f}.txt", encoding="utf-8").read().splitlines():
        if l.startswith("#") or not l.strip():
            continue
        if m := re.match(r"\[(.+?)\]\s*(.*)$", l):
            page = out.setdefault(m[1], {"t": m[2], "w": [], "u": [], "h": []})
        elif l[:2] in ("> ", "* "):
            page["u" if l[0] == ">" else "h"].append(l[1:].strip())
        else:
            page["w"].append(l.strip())
    return out


PROSE = {c: read_texts(c) for c in WORDS_IN}
LANGS = {os.path.basename(f)[:-5]: None for f in sorted(glob.glob(f"{RP}/texts/*.lang"))}
LANGS = {c: Lang(c) for c in LANGS}
lines = {c: {} for c in LANGS}
prose_of = lambda c: PROSE["pt_BR" if c.startswith("pt") else "en_US"]


def word(c, k, *with_):
    s = prose_of(c)["words." + k]["t"]
    for j, x in enumerate(with_):
        s = s.replace("{%d}" % j, digit(c, str(x)))
    return s


def digit(c, s):
    """12,800 is 12.800 in Portuguese, and 0.5 is 0,5"""
    return s.translate({44: ".", 46: ","}) if c.startswith("pt") else s


def say(key, f):
    """Defines a text in every language. f(code, language) -> text; the key is what the label shows."""
    for c, l in LANGS.items():
        s = f(c, l)
        s = re.sub(r"\{([a-z0-9_:|]+)\}", lambda m: l.name(m[1]), s)
        s = re.sub(r"\*\*(.+?)\*\*", "§l\\1§r", s)
        lines[c]["mi.m." + key] = s.replace("\n", "\\n")
    return "mi.m." + key


num = lambda n: f"{n:,}" if n < 10 ** 7 else next(f"{n / d:.4g} {s}" for d, s in ((10 ** 12, "T"), (10 ** 9, "G"), (10 ** 6, "M")) if n >= d)

# ---------------------------------------------------------------- recipes
STATION = {"crafting": "minecraft:crafting_table", "smelting": "minecraft:furnace", "blasting": "minecraft:blast_furnace", "smithing": "minecraft:smithing_table", "forge": f"{MI}:forge_hammer",
           **{k: f"{MI}:electric_{k}" for k in ("compressor", "cutting_machine", "furnace", "macerator", "mixer", "packer", "unpacker", "wiremill", "quarry")},
           **{k: f"{MI}:{k}" for k in ("assembler", "centrifuge", "chemical_reactor", "distillery", "electrolyzer", "polarizer", "coke_oven", "distillation_tower", "fusion_reactor", "heat_exchanger", "implosion_compressor", "oil_drilling_rig", "pressurizer", "vacuum_freezer")},
           "blast_furnace": f"{MI}:electric_blast_furnace"}
STEAM_ONLY = {"blast_furnace": f"{MI}:steam_blast_furnace", "quarry": f"{MI}:steam_quarry", **{k: f"{MI}:bronze_{k}" for k in ("compressor", "cutting_machine", "furnace", "macerator", "mixer")}, **{k: f"{MI}:steel_{k}" for k in ("packer", "unpacker", "wiremill")}}
ALL = []                                                # (id, station, inputs, fluids in, outputs, fluids out, grid, BE/t, seconds)
for k, l in CRAFT.items():
    for r in l:
        ALL.append((r[0], k, [(first(x[0]), x[1], 1) for x in r[1]], [], [(r[2], r[3], 1)], [], r[4] if len(r) > 4 else None, 0, 0))
for r in data("gear", "HAMMER_RECIPES"):
    ALL.append((r[0], "forge", [(first(r[1][0] if isinstance(r[1][0], (str, list)) else r[1]), r[2] or 1, 1)], [], [(r[4], r[5] if len(r) > 5 and isinstance(r[5], int) else 1, 1)], [], None, 0, 0, r[3]))
for k, l in RECIPES.items():
    for r in l:
        c = lambda x: (first(x[0]), x[1], x[2] if len(x) > 2 else 1)
        ALL.append((r[0], k, [c(x) for x in r[3]], [c(x) for x in r[5]], [c(x) for x in r[4]], [c(x) for x in r[6]], None, r[1] * BE, r[2] / 20))
BY_ID = {}
for r in ALL:
    BY_ID.setdefault((r[1], r[0]), r)
MADE, USES = {}, {}
for r in ALL:
    for x in r[4]:
        MADE.setdefault(x[0], []).append(r)
    for x in r[5]:
        MADE.setdefault("fluid|" + x[0], []).append(r)
    for x in r[2]:
        USES.setdefault(x[0], []).append(r)
    for x in r[3]:
        USES.setdefault("fluid|" + x[0], []).append(r)
PART = {i: (m, p) for m, v in MATERIALS.items() for p, i in v["parts"].items()}
ORDER = ["crafting", "smithing", "mixer", "assembler", "compressor", "cutting_machine", "wiremill", "blast_furnace", "smelting", "vacuum_freezer", "polarizer", "chemical_reactor", "electrolyzer", "centrifuge", "implosion_compressor", "packer", "coke_oven",
         "heat_exchanger", "distillery", "distillation_tower", "macerator", "pressurizer", "oil_drilling_rig", "fusion_reactor", "furnace", "quarry", "forge", "blasting", "unpacker"]


def rank(r, i):
    """Low: a good recipe to show for item i. Packing, unpacking and recycling come last."""
    p = ORDER.index(r[1])
    m, part = PART.get(i, (None, None))
    for x in r[2]:
        m2, p2 = PART.get(x[0], (None, None))
        if m and m2 == m and len(r[2]) <= 2 and p2 in ("block", "nugget", "tiny_dust", "hot_ingot" if part != "ingot" else "", "raw_metal_block") and part not in ("block", "nugget", "tiny_dust", "raw_metal_block"):
            p += 60
        if m and m2 == m and r[1] == "macerator" and p2 not in ("ingot", "gem", "raw_metal", "ore", "crushed_dust"):
            p += 60
        if m and m2 == m and part == "dust" and p2 in ("ingot", "gem", "plate"):
            p += 60                                      # back to dust again
        if p2 == "double_ingot" and part == "plate":
            p += 20
        if x[0] == i:
            p += 80
    if r[1] == "unpacker" or "recycl" in r[0] or r[1] == "furnace" or "compat/" in r[0]:
        p += 70
    if r[1] == "crafting" and len(r[2]) == 1 and any(q[1] == "crafting" and len(q[2]) == 1 and q[2][0][0] == i for q in MADE.get(r[2][0][0], [])):
        p += 60                                          # only turns one into the other
    if r[1] == "macerator" and not m:
        p += 70
    if r[1] == "oil_drilling_rig" or r[1] == "electrolyzer" and i.startswith("fluid|") and i != "fluid|minecraft:water":
        p -= 20
    return p


def ways(i, n):
    """The n best recipes of an item or fluid, each on another machine."""
    out = []
    for r in sorted(MADE.get(i, []), key=lambda r: rank(r, i)):
        if r[1] not in [x[1] for x in out] and not (r[1] == "blasting" and "smelting" in [x[1] for x in out]):
            out.append(r)
    good = [r for r in out if rank(r, i) < 60]
    return (good or out[:1])[:n]


recipe_pics = {}


def flow(r):
    """A recipe of a machine: what goes in, the machine over the arrow, what comes out. 126 wide like the crafting grid."""
    k = 2
    ins, outs = [(*x, 0) for x in r[2]] + [("fluid|" + x[0], *x[1:], 1) for x in r[3]], [(*x, 0) for x in r[4]] + [("fluid|" + x[0], *x[1:], 1) for x in r[5]]
    cols = lambda l: 1 if len(l) == 1 else 2 if len(l) <= 4 else 3
    rows = lambda l: -(-len(l) // cols(l))
    H = max(38, 12 + 18 * max(rows(ins), rows(outs)))
    W = 126 if cols(ins) + cols(outs) < 6 else 150
    im = Image.new("RGBA", (W * k, H * k), (0, 0, 0, 0))
    rect = lambda c, x0, y0, x1, y1: im.paste(c, (x0 * k, y0 * k, x1 * k, y1 * k))
    for c, a in (((0, 0, 0, 255), (1, 0, W - 1, H)), ((0, 0, 0, 255), (0, 1, W, H - 1)), ((255, 255, 255, 255), (1, 1, W - 1, H - 1)), ((85, 85, 85, 255), (2, 2, W - 1, H - 1)), ((198, 198, 198, 255), (2, 2, W - 2, H - 2))):
        rect(c, *a)

    def put(l, x0):
        for j, (i, n, chance, fluid) in enumerate(l):
            x, y = x0 + j % cols(l) * 18, (H - 18 * rows(l)) // 2 + j // cols(l) * 18
            rect((55, 55, 55, 255), x, y, x + 17, y + 17)
            rect((255, 255, 255, 255), x + 1, y + 1, x + 18, y + 18)
            rect((139, 139, 139, 255), x + 1, y + 1, x + 17, y + 17)
            im.alpha_composite(art_of(i, 16 * k), ((x + 1) * k, (y + 1) * k))
            if n > 1 and not fluid:
                digits(im, n, x + 17, y + 17, k)
    put(ins, 6)
    put(outs, W - 6 - 18 * cols(outs))
    a, b = 6 + 18 * cols(ins), W - 6 - 18 * cols(outs)
    x = (a + b) // 2 - 11
    im.alpha_composite(art_of(machine_of(r), 16 * k), ((x + 3) * k, (H // 2 - 17) * k))
    for y in range(15):
        reach = 22 - abs(y - 7)
        x0 = 0 if abs(y - 7) <= 1 else 14
        if reach > x0:
            rect((110, 110, 110, 255), x + x0, H // 2 + 1 + y, x + reach, H // 2 + 2 + y)
    return im


def machine_of(r):
    if r[1] in STEAM_ONLY and r[7] <= (40 if r[1] in ("blast_furnace", "quarry") else 20) and not (r[1] == "blast_furnace" and len(r[3]) > 1):
        return STEAM_ONLY[r[1]]
    return STATION[r[1]]


art.icon = lambda i, px: art_of(i, px)


def picture_of(r):
    key = (r[1], r[0])
    if key not in recipe_pics:
        im = recipe(r[1], [(x[0], x[1]) for x in r[2]], r[6], r[4][0][0], r[4][0][1], 2) if r[1] in ("crafting", "smelting", "blasting") else flow(r)
        n = f"r{len(recipe_pics)}"
        recipe_pics[key] = (save(im, n, 64), im.width // 2, im.height // 2)
    return recipe_pics[key]


recipe_text = {}


def amounts(l, items, fluids, chances=False):
    pc = lambda x: "" if x[2] in (1, 0) or not chances else digit(l.code, f" ({x[2] * 100:.3g}%)")
    return ", ".join([f"{x[1]}x {l.name(x[0])}{pc(x)}" for x in items] + [f"{digit(l.code, num(x[1]))} mB {l.name(x[0])}{pc(x)}" for x in fluids])


def recipe_line(r):
    """§e where, §7 what goes in and comes out"""
    if (r[1], r[0]) not in recipe_text:
        def f(c, l):
            m = l.name(machine_of(r))
            t = f"§e{m}§r" + (digit(c, f" §7· {num(r[7])} BE/t · {r[8]:g} s§r") if r[7] else "") + "\n" + amounts(l, r[2], r[3], True)
            if len(r[4]) + len(r[5]) > 1 or r[5] or r[7]:
                t += f"\n§a> {amounts(l, r[4], r[5], True)}§r"
            return t + "\n "
        recipe_text[r[1], r[0]] = say(f"r{len(recipe_text)}", f)
    return recipe_text[r[1], r[0]]


# ---------------------------------------------------------------- the pieces of a page
TL = {"anchor_from": "top_left", "anchor_to": "top_left"}
color = lambda r, g, b, a=1.0, **k: {"type": "image", "texture": WHITE, "keep_ratio": False, "color": [round(x / 255, 3) for x in (r, g, b)], **({"alpha": a} if a != 1 else {}), **k}
label = lambda t, c=(0.86, 0.87, 0.9), **k: {"type": "label", "text": t, "color": list(c), "layer": 2, "size": ["100%", "default"], **k}
gap = lambda h: {"type": "panel", "size": ["100%", h]}
stack = lambda l, **k: {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **k, "controls": l}
bound = lambda source, prop="#toggle_state": [{"binding_type": "view", "source_control_name": source, "source_property_name": prop, "target_property_name": "#visible"}]
scroll = lambda content: {"scroll@common.scrolling_panel": {"$scrolling_content": f"pause.{content}", "$show_background": False, "$scroll_size": [5, "100%"], "$scroll_box_visible_touch": True, "$scroll_background_image_control": "common.empty_panel", "$allow_scrolling_even_when_content_fits": False}}
HEAD, BLUE = (1.0, 0.72, 0.3), (0.55, 0.8, 1.0)
UI = {}

# ---------------------------------------------------------------- structures that build themselves
BUILD, HOLD, IN, FALL = 30.0, 8.0, 0.3, 14
START, CYCLE = 0.5, 39.5
STEPS = 40
anims = {}


def chain(kind, a, b):
    """An endless animation, visible from second a to b. Every chain has five links and the same length, so that all stay together."""
    key = f"mi_m_{kind}{round(a * 100)}" + (f"_{round(b * 100)}" if kind == "a" else "")
    if key not in anims:
        hidden, shown = (0, 1) if kind == "a" else ([0, -FALL], [0, 0])
        links = [(hidden, hidden, a), (hidden, shown, IN), (shown, shown, b - a - IN), (shown, hidden if kind == "a" else shown, IN), (hidden if kind == "a" else shown, hidden if kind == "a" else shown, CYCLE - b - IN)]
        assert all(d > 0 for *_, d in links), (a, b)
        for j, (u, v, d) in enumerate(links):
            anims[f"{key}_{j}"] = {"anim_type": "alpha" if kind == "a" else "offset", "from": u, "to": v, "duration": round(d, 2), "easing": "out_cubic" if j in (1, 3) else "linear", "next": f"@pause.{key}_{(j + 1) % 5}"}
        assert abs(sum(anims[f"{key}_{j}"]["duration"] for j in range(5)) - CYCLE) < 1e-6
    return f"@pause.{key}_0"


def hatch_look(i):
    """`id|casing`: a hatch in a finished structure looks like the casing around it."""
    if "|" not in i:
        return LOOK(i)
    n, casing = i.split("|")
    geo, mat, bones = LOOK(n)
    c = RN["casings"][casing]
    return geo, lambda mi, f: material(c[mi[7:]]) if mi.startswith("casing_") else mat(mi, f), bones


LOOK = art.look
art.look = hatch_look
SCENE = (640, 400)


def structure(m):
    """-> [(position, id)] of the shape the manual shows, with one hatch of every kind it needs where the reader sees them."""
    if m in SHAPES:
        s = SHAPES[m][SHAPE_OF.get(m, 0)]
        at = {tuple(c[:3]): s["p"][c[3]][0] for c in s["b"]}
        kinds = {tuple(c[:3]): s["h"][c[4]] for c in s["b"] if c[4] >= 0}
    else:                                                # the large tank: 75 sizes, the smallest is shown
        s = min((x for x in load(f"{DATA}/multiblocks.json") if x["machine"] == m), key=lambda x: len(x["blocks"]))
        spot = lambda q: tuple(map(int, q.split(",")))
        at = {spot(q): s["palette"][n]["id"] for q, n in s["blocks"].items()}
        kinds = {spot(q): s["hatchPalette"][n] for q, n in s["hatches"].items()}
    free = sorted(kinds, key=lambda p: (p[2] != min(q[2] for q in kinds), -p[0], p[1], p[2]))            # the front first
    if m == "nuclear_reactor":
        free.sort(key=lambda p: (p[2], p[0]))
    for kind, h in HATCHES[m]:
        p = next((p for p in free if kind in kinds[p]), None)
        assert p, (m, kind)
        free.remove(p)
        at[p] = f"{full(h)}|{CASING[m]}"
    at[0, 0, 0] = full(m)
    return at


def groups_of(at):
    """Blocks in the order they are put down: layer by layer, from the back to the front, so that a later one always covers the ones before."""
    order = sorted(at, key=lambda p: (p[1], p[0] - p[2], p[0]))
    if len(order) <= STEPS:
        return [[p] for p in order]
    layers = {}
    for p in order:
        layers.setdefault(p[1], []).append(p)
    out = []
    for l in layers.values():
        n = max(1, round(len(l) * STEPS / len(order)))
        out += [l[len(l) * j // n:len(l) * (j + 1) // n] for j in range(n)]
    return out


def draw_piece(job):
    at, group = job
    full_ = list(at.items())
    im = draw([(p, at[p]) for p in group], SCENE, over=2, margin=4, frame=full_)
    a = np.array(im)
    a[..., 3] = np.where(a[..., 3] >= 84, 255, 0)                    # no half transparent edges, or lines show between the blocks
    im = Image.fromarray(a, "RGBA")
    box_ = im.getbbox()
    return (im.crop(box_), box_) if box_ else None


def caption(c, l, n, of, count):
    """What a layer is made of, as much of it as fits on a small screen."""
    names, long = [f"{k}x {l.name(i)}" for i, k in sorted(count.items(), key=lambda q: -q[1])], 62
    show = [x for j, x in enumerate(names) if j == 0 or sum(len(y) + 2 for y in names[:j + 1]) <= long]
    return f"§e{word(c, 'layer', n, of)}§r " + ", ".join(show) + (", ..." if len(show) < len(names) else "")


def scene(pid, m):
    at = structure(m)
    groups = groups_of(at)
    pieces = pool.map(draw_piece, [(at, g) for g in groups], 4)
    # all pieces on one picture
    order, x, y, high, W, spots = sorted((j for j, p in enumerate(pieces) if p), key=lambda j: -pieces[j][0].height), 0, 0, 0, 1024, {}
    for j in order:
        im = pieces[j][0]
        if x + im.width + 2 > W:
            x, y, high = 0, y + high + 2, 0
        spots[j] = (x, y)
        x, high = x + im.width + 2, max(high, im.height)
    sheet = Image.new("RGBA", (W, y + high), (0, 0, 0, 0))
    for j, (x, y) in spots.items():
        sheet.paste(pieces[j][0], (x, y))
    if pid:
        path = save(sheet, f"b_{pid}", 255)
    end = START + BUILD + HOLD
    time = lambda j: START + round(j * (BUILD - IN) / max(1, len(groups) - 1) * 4) / 4
    controls, layers = [], {}
    for j, g in enumerate(groups):
        layers.setdefault(g[0][1], []).append(j)
        if not pieces[j]:
            continue
        im, (x0, y0, x1, y1) = pieces[j]
        pc = lambda v, q: f"{v / q * 100:.3f}%"
        controls.append({f"b{j}": {"type": "panel", "size": [pc(x1 - x0, SCENE[0]), pc(y1 - y0, SCENE[1])], **TL, "offset": [pc(x0, SCENE[0]), pc(y0, SCENE[1])], "layer": j + 1, "controls": [
            {"p": {"type": "image", "texture": path, "uv": list(spots[j]), "uv_size": list(im.size), "bilinear": True, "size": ["100%", "100%"], "disable_anim_fast_forward": True, "alpha": chain("a", time(j), end), "offset": chain("f", time(j), end)}}]}})
    captions = []
    ys = sorted(layers)
    for n, y in enumerate(ys):
        a, b = time(layers[y][0]), time(layers[ys[n + 1]][0]) if n + 1 < len(ys) else START + BUILD + 0.5
        count = {}
        for p, i in at.items():
            if p[1] == y:
                count[i.split("|")[0]] = count.get(i.split("|")[0], 0) + 1
        captions.append((say(f"{pid}.l{n}", lambda c, l, n=n, count=count: caption(c, l, n + 1, len(ys), count)), a, b))
    captions.append((say(f"{pid}.l{len(ys)}", lambda c, l: "§a" + word(c, "ready") + "§r"), START + BUILD + 0.5, end))
    strip = [{f"s{n}": label(k, (1, 1, 1), shadow=False, layer=2, size=["100% - 8px", "default"], text_alignment="center", font_scale_factor=0.8, disable_anim_fast_forward=True, alpha=chain("a", a, max(a + 1, b) - 0.0))} for n, (k, a, b) in enumerate(captions)]
    total = {}
    for i in at.values():
        total[i.split("|")[0]] = total.get(i.split("|")[0], 0) + 1
    return controls, strip, total, len(ys)




# ---------------------------------------------------------------- pictures of machine screens and blocks
def item_or_number(x, px):
    if isinstance(x, int):
        im = Image.new("RGBA", (18, 19), (0, 0, 0, 0))
        digits(im, x, 18, 18, 1)
        return im
    return art_of(x, px)


def screen_picture(n):
    """The upper part of a machine's screen: from its title down to the word Inventory."""
    machine, slots = SCREENS[n]
    im = preview_ui.draw(machine, [s and [s[0], s[1], "", []] for s in slots], back=(0, 0, 0, 0), art=item_or_number)
    size = preview_ui.resolve(f"{machine}@{preview_ui.NSP}.window")["$size"]
    cut = 5 + size[1] - 96
    low = im.crop((0, 5 + size[1] - 4, im.width, 5 + size[1] + 1))
    out = Image.new("RGBA", (im.width, cut + low.height), (0, 0, 0, 0))
    out.paste(im.crop((0, 0, im.width, cut)))
    window = Image.new("L", out.size, 0)
    window.paste(255, (140, 0, 140 + size[0], out.height))
    out.paste(low.crop((140, 0, 140 + size[0], low.height)), (140, cut))
    # what hangs at the sides may reach lower than the cut
    x0, y0, x1, y1 = out.getbbox()
    out = out.crop((x0, y0, x1, y1))
    return out.resize((out.width * 2, out.height * 2), 0), 140 - x0, size[0]


def shelf(ids):
    """The items of a page, up to 30, side by side on one picture."""
    n = len(ids)
    cols = 1 if n == 1 else 2 if n <= 4 else 3 if n <= 9 else 4 if n <= 16 else 5 if n <= 25 else 6
    rows = -(-n // cols)
    px = {1: 224, 2: 150, 3: 112}.get(cols, 64)
    pad = 16 if cols < 4 else 12
    im = Image.new("RGBA", (cols * (px + pad), rows * (px + pad)), (0, 0, 0, 0))
    for j, i in enumerate(ids):
        last = n - j // cols * cols
        shift = (cols - min(cols, last)) * (px + pad) // 2
        im.alpha_composite(art_of(i, px), (j % cols * (px + pad) + pad // 2 + shift, j // cols * (px + pad) + pad // 2))
    return im


# ---------------------------------------------------------------- numbers of machines
def facts(c, l, p):
    """Lines with the numbers of what is on a page."""
    out, w = [], lambda *a: word(c, *a)
    for i in p.get("facts", []):
        n, d, k = l.name(i), load_machine.get(i, {}), MACHINE.get(i, {}).get("k")
        t = []
        if k in ("steam", "electric", "mb_steam", "mb_electric"):
            t.append(w("kinds", len(RECIPES[MACHINE[i]["type"]])))
        if k == "steam":
            t.append(w("upto", "20" if i.startswith("bronze") else "40"))
        if d.get("maxEuProduction"):
            t.append(w("makes", num(d["maxEuProduction"] * BE)))
        if d.get("steamHeater"):
            hp = d["steamHeater"]["acceptHighPressure"]
            t.append(w("steam_hp" if hp and k == "mb_boiler" else "steam", num(d["steamHeater"]["maxEuProduction"] // (8 if hp and k == "mb_boiler" else 1))))
        if d.get("energyCapacity"):
            t.append(w("stores", num(d["energyCapacity"] * BE)))
        if i in STORAGE and STORAGE[i]["cap"]:
            cap = STORAGE[i]["cap"]
            t.append(w("tank", num(cap // 1000)) if STORAGE[i]["k"] == "tank" else w("barrel", num(cap)))
        caps = sorted({f["capacity"] for f in d.get("fluids", [])})
        if caps:
            t.append(w("fluid", len(d["fluids"]), "/".join(num(x // 1000) for x in caps)))
        if d.get("class", "").find("Hatch") >= 0 and d.get("items"):
            t.append(w("slots", len(d["items"])))
        if i in UPGRADE:
            t.append(w("upgrade", num(UPGRADE[i] * BE)))
        if i in BATTERY:
            t.append(w("stores", num(BATTERY[i] * BE)))
        if t:
            out.append(f"§f{n}§r: " + "; ".join(t))
    return "\n".join(out)


load_machine = load(f"{DATA}/machines.json")
UPGRADE = load(f"{DATA}/misc.json")["machineUpgrades"]
BATTERY = {short(k): v for k, v in data("gear", "BATTERIES").items()}


def used_for(ids):
    """The items made with these, the ones that are no part of a material first."""
    seen = {}
    for i in ids:
        for r in USES.get(full(i) if not i.startswith("fluid|") else i, []):
            if r[1] in ("unpacker",) or "recycl" in r[0] or r[1] == "macerator" or "compat/" in r[0]:
                continue
            for x in r[4] + [("fluid|" + y[0],) for y in r[5]]:
                if short(x[0]) not in ids and x[0] not in ids and full(x[0]) not in [full(q) for q in ids]:
                    seen.setdefault(x[0], (x[0] in PART or x[0].startswith("minecraft:"), len(seen)))
    return sorted(seen, key=seen.get)


# ---------------------------------------------------------------- pages
covered = set()
n_page = 0


def build_page(p, idx, cat):
    pid = p["id"]
    text = lambda c: prose_of(c).get(p.get("text", pid)) or {"t": "", "w": [], "u": [], "h": []}
    has = lambda k: any(PROSE[c].get(p.get("text", pid), {}).get(k) for c in PROSE)
    title = say(f"{pid}.t", lambda c, l: text(c)["t"] or l.name(p.get("name", pid)))
    right = [{"title": label(title, HEAD, font_scale_factor=1.25)}]
    told = [0, []]                                       # everything between two pictures is one label: the menu opens faster with fewer controls

    def tell(f):
        told[1].append(f)

    def flush():
        if told[1]:
            parts, n = list(told[1]), told[0]
            right.append({f"t{n}": label(say(f"{pid}.{n}", lambda c, l: "".join(f(c, l) for f in parts).rstrip("\n") + "\n "))})
            told[0], told[1] = n + 1, []

    head = lambda w: tell(lambda c, l: f"§b§l{word(c, w)}§r\n")
    short_ = lambda x: len(re.sub(r"\{.*?\}", "0123456789", x)) < 64

    def listed(l):
        """Points under each other; long ones with a line between."""
        out = ""
        for a, b in zip(l, l[1:] + [""]):
            out += (a if re.match(r"\*\*\d", a) else "• " + a) + ("\n" if short_(a) and short_(b) and a[:2] + b[:2] != "****" else "\n\n")
        return out.rstrip("\n")
    tell(lambda c, l: " \n")
    if has("w"):
        tell(lambda c, l: "\n\n".join(text(c)["w"]) + "\n\n")
    left, total = [], None
    if p.get("mb"):
        pieces, strip, total, n_layers = scene(pid, p["mb"])
        head("materials")
        tell(lambda c, l: "\n".join(f"§f{n}x§r {l.name(i)}" for i, n in sorted(total.items(), key=lambda q: -q[1])) + "\n\n")
        covered.update(map(short, total))
        left.append({"strip": color(24, 26, 32, size=["100%", "19%"], anchor_from="bottom_middle", anchor_to="bottom_middle", layer=1, controls=strip)})
        left.append({"scene": {"type": "panel", "size": ["100%", f"{SCENE[1] / SCENE[0] * 100:.2f}%x"], "max_size": ["100%", "53%" if p.get("gui") else "80%"], "anchor_from": "bottom_middle", "anchor_to": "bottom_middle", "offset": [0, "-19.5%"], "layer": 1, "controls": pieces}})
    if has("u"):
        if pid not in ("fuels", "ores", "trouble", "progress", "addons"):          # these are lists, not things to do
            head("use")
        tell(lambda c, l: listed(text(c)["u"]) + "\n\n")
    if p.get("facts") and facts("en_US", LANGS["en_US"], p):
        head("numbers")
        tell(lambda c, l: facts(c, l, p) + "\n\n")
    chosen = RECIPES_OF.get(pid)
    if chosen:
        chosen = [r for x in chosen for r in (ways(full(x[1:]) if "|" not in x else x[1:], 1) if x[0] == "@" else [BY_ID[tuple(x.split(" ", 1))]])]
        assert len(chosen) >= len(RECIPES_OF[pid]), pid
    recipes = [("make", r) for r in chosen] if chosen else [("make", r) for i in p.get("make", []) for r in ways(full(i) if not i.startswith("fluid|") else i, p.get("ways", 1))]
    recipes += [("examples", BY_ID[tuple(x)]) for x in p.get("examples", [])]
    if pid.startswith("mat.") and not chosen:                           # not how to grind the ingot when there is something better to say
        good = [x for x in recipes if min(rank(x[1], full(i)) for i in p["make"] if any(o[0] == full(i) for o in x[1][4])) < 60]
        recipes = good or recipes[:1]
    now = None
    done = set()
    for w, r in recipes:
        if (r[1], r[0]) in done:
            continue
        done.add((r[1], r[0]))
        if w != now:
            head(w)
            now = w
        f, W, H = picture_of(r)
        flush()
        right.append({f"r{len(right)}": {"type": "image", "texture": f, "size": [W, H], "layer": 2, **TL}})
        right.append({f"l{len(right)}": label(recipe_line(r))})
    if p.get("uses"):
        l_ = used_for(p["uses"])
        if l_:
            head("used")
            tell(lambda c, l: ", ".join(l.name(i) for i in l_[:8]) + (" " + word(c, "more", len(l_) - 8) if len(l_) > 8 else "") + ".\n\n")
    if has("h"):
        head("hints")
        tell(lambda c, l: "\n\n".join("• " + x for x in text(c)["h"]))
    flush()
    for i in p.get("make", []) + p.get("show", []) + p.get("covers", []) + p.get("facts", []) + ([pid] if pid in OURS else []):
        covered.add(short(i.replace("fluid|", "")))
    UI[f"mi_m_text_{idx}"] = stack(right, **TL, size=["100% - 6px", "100%c"], offset=[2, 2])
    # ---- the left side
    if p.get("gui"):
        im, at, wide = screen_picture(p["gui"])
        f = save(im, f"g_{p['gui']}", 128)
        gw = 0.94 if not p.get("mb") else 0.66
        inner = [{"name": label(title if p["gui"] == pid else say(f"g.{p['gui']}", lambda c, l: l.name(p["gui"])), (0.25, 0.25, 0.25), shadow=False, layer=1, font_scale_factor=0.75 if gw > .8 else 0.6, size=[f"{(wide - (34 if p.get("mb") else 62)) / (im.width / 2) * 100:.1f}%", "default"], **TL, offset=[f"{(at + 8) / (im.width / 2) * 100:.1f}%", f"{(4 if p.get('mb') else 7) / (im.height / 2) * 100:.1f}%"])}]
        if p.get("mb") and MACHINE[p["mb"]]["k"] not in ("mb_reactor", "mb_tank"):
            done_ = START + BUILD + 0.5
            for q, keys, (t0, t1) in (("no", ("MultiblockShapeInvalid",), (START, done_)), ("yes", ("MultiblockShapeValid", "MultiblockStatusActive"), (done_, START + BUILD + HOLD))):
                inner.append({"state_" + q: label(say("status_" + q, lambda c, l, keys=keys, q=q: ("§c" if q == "no" else "") + "\n".join(l.own["text.modern_industrialization." + x] for x in keys)), (1, 1, 1), shadow=False, layer=1, font_scale_factor=0.6,
                                                 size=["60%", "default"], **TL, offset=[f"{(at + 11) / (im.width / 2) * 100:.1f}%", f"{23 / (im.height / 2) * 100:.1f}%"], disable_anim_fast_forward=True, alpha=chain("a", t0, t1))})
        if not p.get("mb") and MACHINE.get(p["gui"], {}).get("k", "").startswith("mb_") and "reactor" not in p["gui"]:
            inner.append({"state": label(say("status_yes", lambda c, l: "\n".join(l.own["text.modern_industrialization." + x] for x in ("MultiblockShapeValid", "MultiblockStatusActive"))), (1, 1, 1), shadow=False, layer=1, font_scale_factor=0.75,
                                         size=["60%", "default"], **TL, offset=[f"{(at + 11) / (im.width / 2) * 100:.1f}%", f"{23 / (im.height / 2) * 100:.1f}%"])})
        left.append({"gui": {"type": "image", "texture": f, "bilinear": True, "size": [f"{gw * 100:.0f}%", f"{gw * im.height / im.width * 100:.2f}%x"], "layer": 3, "anchor_from": "top_middle", "anchor_to": "top_middle", "offset": [0, "1.5%"], "controls": inner}})
    if not p.get("mb"):
        ids = [i if i.startswith("fluid|") else full(i) for i in (p.get("show") or [p.get("icon") or pid])][:36]
        im = shelf(ids)
        f = save(im, f"s_{pid.replace('.', '_')}", 128)
        room = (0.92, 0.50) if p.get("gui") else (0.88, 0.88)
        r = im.width / im.height                       # the panel is about 3 wide and 4 high; with a tall picture its height decides
        w = min(room[0], room[1] / 0.75 * r)
        left.append({"show": {"type": "image", "texture": f, "bilinear": True, "size": [f"{w * 100:.1f}%", f"{w / r * 100:.1f}%x"], "layer": 2, **({"anchor_from": "bottom_middle", "anchor_to": "bottom_middle", "offset": [0, "-3%"]} if p.get("gui") else {})}})
    # ---- both together
    return {f"page_{idx}": {"type": "panel", "size": ["100%", "100%"], "layer": 10, "bindings": bound(f"mi_m_ent_{idx}"), "controls": [{"body": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", "100%"], "controls": [
        {"left": color(30, 32, 39, size=["92%y" if p.get("mb") else "75%y", "100%"], max_size=["50%", "100%"], layer=1, controls=left)}, {"gap": {"type": "panel", "size": [4, "100%"]}},
        {"right": {"type": "panel", "size": ["fill", "100%"], "controls": [scroll(f"mi_m_text_{idx}")]}}]}}]}}


def main():
    icons = []
    for c in CHAPTERS:
        icons.append(full(c["icon"]))
        icons += [p.get("icon") or p["id"] for p in c["pages"]]
    icons = [i if i.startswith("fluid|") else full(i) for i in icons]
    names = list(dict.fromkeys(icons))
    sheet = Image.new("RGBA", (512, -(-len(names) // 16) * 32), (0, 0, 0, 0))
    where = {}
    for j, i in enumerate(names):
        where[i] = [j % 16 * 32, j // 16 * 32]
        sheet.paste(art_of(i, 32), tuple(where[i]))
    save(sheet, "icons", 255)
    uv = lambda i: where[i if i.startswith("fluid|") else full(i)]
    state = ["", "_hover", ""]
    UI["namespace"] = "pause"
    UI["mi_m_toggle@common.toggle"] = {"$radio_toggle_group": True, "checked_hover_control": "checked", "unchecked_locked_control": "unchecked", "checked_locked_control": "checked", "unchecked_locked_hover_control": "unchecked", "checked_locked_hover_control": "checked",
                                       "size": ["100%", "100%"], "controls": [{"unchecked@$look": {"$bg": "$bg_off"}}, {"unchecked_hover@$look": {"$bg": "$bg_hover"}}, {"checked@$look": {"$bg": "$bg_on"}}]}
    icon_ = lambda size, **k: {"icon": {"type": "image", "texture": URL + "icons", "uv": "$uv", "uv_size": [32, 32], "size": size, "layer": 2, **k}}
    plate = {"type": "image", "texture": WHITE, "keep_ratio": False, "color": "$bg", "layer": 1}
    UI["mi_m_row_look"] = {**plate, "size": ["100%", "100%"]}
    UI["mi_m_row_text"] = {"type": "panel", "size": ["100%", 18], "layer": 5, "anchor_from": "top_left", "anchor_to": "top_left", "controls": [icon_([14, 14], anchor_from="left_middle", anchor_to="left_middle", offset=[2, 0]),
                           {"name": {"type": "label", "text": "$name", "color": [0.92, 0.93, 0.96], "layer": 2, "font_scale_factor": 0.8, "size": ["100% - 20px", "default"], "max_size": ["100%", "100%"], "text_alignment": "left", "anchor_from": "left_middle", "anchor_to": "left_middle", "offset": [18, 0]}}]}
    UI["mi_m_cat_look"] = {**plate, "size": ["100%", "100% - 1px"]}
    UI["mi_m_cat_icon"] = icon_(["100%y - 2px", "100% - 2px"])["icon"]
    COLORS = {"$bg_off": [0.18, 0.192, 0.231], "$bg_hover": [0.27, 0.29, 0.35], "$bg_on": [0.24, 0.40, 0.62]}
    UI["mi_m_row@pause.mi_m_toggle"] = {"$look": "pause.mi_m_row_look", "$toggle_name": "mi_m_entry", **COLORS}
    UI["mi_m_cat@pause.mi_m_toggle"] = {"$look": "pause.mi_m_cat_look", "$toggle_name": "mi_m_category", **COLORS}
    cats, lists, pages, idx = [], [], [], 0
    for c, ch in enumerate(CHAPTERS):
        chapter = say(f"c{c}", lambda k, l: prose_of(k)[f"chapter.{ch['id']}"]["t"])
        rows = [{"title": label(chapter, HEAD, size=["100%", 12], text_alignment="left")}]
        for p in ch["pages"]:
            pages.append(build_page(p, idx, c))
            tall = max(max(len(lines[c]["mi.m." + p["id"] + ".t"]) for c in LANGS), 0)
            high = 18 if tall <= 24 else 25 if tall <= 50 else 32      # a long name in any language needs more lines
            rows.append({f"r{idx}": {"type": "panel", "size": ["100%", high + 1], "controls": [{f"mi_m_ent_{idx}@pause.mi_m_row": {"size": ["100%", high], "$toggle_group_forced_index": idx}}, {"text@pause.mi_m_row_text": {"size": ["100%", high], "$name": f"mi.m.{p['id']}.t", "$uv": uv(p.get("icon") or p["id"])}}]}})
            idx += 1
        UI[f"mi_m_list_{c}"] = stack(rows, **TL)
        cats.append({f"c{c}": {"type": "panel", "size": ["100%", f"{100 / len(CHAPTERS):.2f}%"], "controls": [{f"mi_m_cat_{c}@pause.mi_m_cat": {"$toggle_group_forced_index": c}}, {"icon@pause.mi_m_cat_icon": {"$uv": uv(ch["icon"]), "layer": 5}}]}})
        lists.append({f"list_{c}": {"type": "panel", "size": ["100%", "100%"], "bindings": bound(f"mi_m_cat_{c}"), "controls": [scroll(f"mi_m_list_{c}")]}})
    # the button: the guidebook on a dark plate
    b = Image.new("RGBA", (64, 64), (46, 49, 59, 255))
    b.alpha_composite(art_of(f"{MI}:guidebook", 48), (8, 8))
    save(b, "button", 128)
    UI["mi_m_button_look"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"edge": {**plate, "size": ["100%", "100%"]}}, {"pic": {"type": "image", "texture": URL + "button", "size": ["100% - 2px", "100% - 2px"], "layer": 2}}]}
    UI["mi_m_wall"] = {"type": "button", "focus_enabled": False, "button_mappings": [{"from_button_id": "button.menu_select", "to_button_id": "button.mi_nothing", "mapping_type": "pressed"}]}
    AT = "55.65% - 82px"                                # left of the player's name; the button of the PneumaticCraft add-on has its place 50 further right
    say("title", lambda c, l: word(c, "title"))
    say("close", lambda c, l: word(c, "close"))
    UI["mi_m_book"] = {"type": "panel", "size": ["100%", "100%"], "controls": [
        {"wall@pause.mi_m_wall": {"size": ["100%", "100%"], "layer": 0}},
        {"paper": color(46, 49, 59, size=["100%", "100%"], layer=1)},
        {"cover": color(60, 64, 77, size=["100%", 34], layer=2, **TL)},
        {"title": label("mi.m.title", (1, 1, 1), shadow=True, layer=3, size=["55.65% - 92px", "default"], text_alignment="left", anchor_from="top_left", anchor_to="top_left", offset=[8, 8])},
        {"close": label("mi.m.close", (1, 1, 1), shadow=True, layer=3, size=["40%", 10], text_alignment="left", anchor_from="top_left", anchor_to="top_left", offset=["55.65% - 46px", 13])},
        {"body": {"type": "panel", "size": ["100% - 8px", "100% - 40px"], "layer": 3, "anchor_from": "bottom_middle", "anchor_to": "bottom_middle", "offset": [0, -3], "controls": [
            {"parts": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", "100%"], "controls": [
                {"cats": {"type": "stack_panel", "orientation": "vertical", "size": [22, "100%"], "controls": cats}}, {"g1": {"type": "panel", "size": [2, "100%"]}},
                {"lists": {"type": "panel", "size": ["24%", "100%"], "min_size": [106, 0], "controls": lists}}, {"g2": {"type": "panel", "size": [3, "100%"]}},
                {"pages": {"type": "panel", "size": ["fill", "100%"], "controls": pages}}]}}]}}]}
    UI.update(anims)
    UI["skin_panel_interior"] = {"bindings": bound("mi_m_open", "(not #toggle_state)")}
    UI["pause_screen_content"] = {"modifications": [{"array_name": "controls", "operation": "insert_front", "value": [
        {"mi_m_book_button": {"type": "panel", "size": [30, 30], "layer": 190, **TL, "offset": [AT, 2], "controls": [{"mi_m_open@pause.mi_m_toggle": {"$look": "pause.mi_m_button_look", "$radio_toggle_group": False, "$toggle_name": "mi_m_book_open", "$bg_off": [0.07, 0.07, 0.07], "$bg_hover": [1, 1, 1], "$bg_on": [1, 1, 1]}}]}},
        {"mi_m_book_area": {"type": "panel", "size": ["100%", "100%"], "layer": 110, "bindings": bound("mi_m_open"), "controls": [{"book@pause.mi_m_book": {}}]}}]}]}
    dump_lines(f"{RP}/ui/pause_screen.json", UI)
    for f in glob.glob(ART + "/*.png"):
        if os.path.basename(f)[:-4] not in saved:
            os.remove(f)
    for c in LANGS:
        f = f"{RP}/texts/{c}.lang"
        old = [l for l in open(f, encoding="utf-8").read().splitlines() if not l.startswith("mi.m.")]
        write(f, "\n".join(old + [f"{k}={v}" for k, v in lines[c].items()]) + "\n")
    left_out = sorted(i for i in OURS if i not in covered and not i.startswith("ui_"))
    size = sum(os.path.getsize(f) for f in glob.glob(ART + "/*.png")) // 1024
    print(f"manual: {len(CHAPTERS)} chapters, {idx} pages, {len(recipe_pics)} recipes, {len(anims) // 5} animations, {len(saved)} pictures ({size} KB), {os.path.getsize(RP + '/ui/pause_screen.json') // 1024} KB of UI")
    if missing or left_out:
        print("no name:", sorted(missing), "\nnot in the manual:", len(left_out), " ".join(left_out)[:3000])
    write(f"{ROOT}/build/manual_left_out.txt", "\n".join(left_out))


if __name__ == "__main__":
    pool = Pool(4)
    main()
