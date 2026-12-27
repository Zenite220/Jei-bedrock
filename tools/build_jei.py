#!/usr/bin/env python3
"""The recipe viewer on the screens of the game itself: inventory, chests, furnaces, crafting table and every other container.
Runs after build_tablet.py: RP/ui/*_screen.json (where it hangs), RP/ui/mi/jei.json and the pictures of the recipes.

Scripts cannot see or change these screens, so everything here works inside the game's interface: toggles, bindings between
controls and ready-made pictures. The screens of our own machines have the viewer of BP/scripts/ui/jei.js instead.

To open quickly it has as few parts as possible. An item is a toggle, its picture, and a name that shows under the pointer; everything
it is made of and used for is ONE picture. The list and the search are the same controls: nothing exists twice."""
from PIL import Image

import shutil
import unicodedata

import jei_layout as J
from common import *
from guide_art import DIGITS, SAMPLES

NSP, T, PICS = "mi_jei", "textures/ui/mi/jei/", "textures/ui/mi/jei/r/"
COLS, ROWS = 6, 10
SIDE_W = 18 * COLS + 4                                     # what the list takes at the right edge
MAX = 6                                                    # recipes of one item; its machine shows them all
GAME = os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack/ui/ui_common.json"


def data(f, n):
    return json.loads(re.search(rf"export const {n} = (.*?);\n", open(f"{ROOT}/BP/scripts/data/{f}.js", encoding="utf-8").read(), re.S)[1])


CATS, LAYS, _ = J.categories()
NAMES, FLUIDS, SHAPES = data("book", "NAMES"), data("fluids", "FLUIDS"), data("shapes", "SHAPES")
DRAWN, FLAT = set(json.loads(re.search(r'DRAWN = (".*?");', open(f"{ROOT}/BP/scripts/data/icons.js", encoding="utf-8").read())[1]).split("|")), data("icons", "FLAT")
ITEMS = [i for i in NAMES if i.startswith(MI + ":")]
many = lambda x: [x] if isinstance(x, str) else x

# ---------------------------------------------------------------- every recipe: (category, id, [(ids, n, chance)] in, out, fluids in, fluids out, grid, BE/t, ticks)
BY_TYPE = {}
for c in CATS:
    if c[1]:
        BY_TYPE.setdefault(c[1], []).append(c)
order = {c[0]: n for n, c in enumerate(CATS)}
RECIPES = []


def recipe(kind, rid_, ins, outs, fin=(), fout=(), grid=None, eu=None, ticks=0):
    c = next((c for c in BY_TYPE.get(kind, ()) if eu is None or c[2] <= eu <= c[3]), None)
    assert c, (kind, rid_, eu)
    part = lambda l: [(many(x[0]), x[1], x[2] if len(x) > 2 and x[2] is not None else 1) for x in l]
    RECIPES.append((c, rid_, part(ins), part(outs), part(fin), part(fout), grid, eu, ticks))


for k, l in data("book", "CRAFT").items():
    for r in l:
        recipe(k, r[0], r[1], [(r[2], r[3])], grid=r[4] if len(r) > 4 else None)
for r in data("gear", "HAMMER_RECIPES"):
    recipe("forge_hammer", r[0], [(r[1], r[2] or 1)], [(r[4], r[5])], ticks=r[3])
for k, l in data("recipes", "RECIPES").items():
    for r in l:
        recipe(k, r[0], r[3], r[4], r[5], r[6], eu=r[1], ticks=r[2])
multiblock = next(c for c in CATS if c[0] == "multiblock")
for m, s in SHAPES.items():
    need = {}
    for b in s[0]["b"]:
        i = s[0]["p"][b[3]][0]
        need[i] = need.get(i, 0) + 1
    RECIPES.append((multiblock, m, [([i], n, 1) for i, n in need.items()], [([f"{MI}:{m}"], 1, 1)], [], [], None, None, 0))
RECIPES.sort(key=lambda r: (order[r[0][0]], r[1]))
MADE, USED = {}, {}
for r in RECIPES:
    for i in dict.fromkeys(i for x in r[3] + r[5] for i in x[0]):
        MADE.setdefault(FLUIDS[i]["b"] if i in FLUIDS else i, []).append(r)
    for i in dict.fromkeys(i for x in r[2] + r[4] for i in x[0]):
        USED.setdefault(FLUIDS[i]["b"] if i in FLUIDS else i, []).append(r)

# ---------------------------------------------------------------- pictures
TINY = {c: rows.split() for c, rows in {                    # 3 x 5
    "0": "### #.# #.# #.# ###", "1": ".#. ##. .#. .#. ###", "2": "### ..# ### #.. ###", "3": "### ..# ### ..# ###", "4": "#.# #.# ### ..# ..#", "5": "### #.. ### ..# ###", "6": "### #.. ### #.# ###",
    "7": "### ..# ..# ..# ..#", "8": "### #.# ### #.# ###", "9": "### #.# ### ..# ###", ".": "... ... ... ... .#.", "%": "#.# ..# .#. #.. #.#", "k": "#.. #.# ##. ##. #.#", "M": "#.# ### #.# #.# #.#", "x": "... #.# .#. #.# ..."}.items()}
BIG = {**{c: [v[i:i + 5] for i in range(0, 35, 5)] for c, v in DIGITS.items() if len(v) == 35}, **{c: ["".join("1" if q == "#" else "0" for q in r) for r in rows.split()] for c, rows in {      # 5 x 7
    "B": "####. #...# ####. #...# #...# #...# ####.", "E": "##### #.... ###.. #.... #.... #.... #####", "/": "....# ...#. ...#. ..#.. .#... .#... #....", "t": ".#... ###.. .#... .#... .#... .#... ..##.",
    "s": "..... ..... .#### #.... .###. ....# ####.", "k": "#.... #.... #..#. #.#.. ##... #.#.. #..#.", "M": "#...# ##.## #.#.# #...# #...# #...# #...#", ".": "..... ..... ..... ..... ..... ..... #....", " ": "..... ..... ..... ..... ..... ..... ....."}.items()}}
WIDE = {".": 2, " ": 4, "t": 5}
RGBA = lambda c: (*c, 255)


def write_text(im, s, x, y, color, right=False, shadow=False, tiny=False):
    wide = [4 if tiny else WIDE.get(c, 6) for c in s]
    x -= sum(wide) - 1 if right else 0
    for q, col in ((1, (30, 30, 30)), (0, color))[0 if shadow else 1:]:
        cx = x
        for c, w in zip(s, wide):
            for j, row in enumerate(TINY[c] if tiny else BIG[c]):
                for i, bit in enumerate(row):
                    if bit in "1#" and 0 <= cx + i + q < im.width and 0 <= y + j + q < im.height:
                        im.putpixel((cx + i + q, y + j + q), RGBA(col))
            cx += w


def short_number(n):
    d, u = next((q for q in ((10 ** 6, "M"), (10 ** 3, "k")) if n >= max(q[0], 10 ** 4)), (1, ""))
    return f"{n / d:.4g}{u}"



cache = {}


def path_of(i):
    """The picture of an item as the interface can show it."""
    k = i.replace("minecraft:", "v_").replace(MI + ":", "")
    return f"textures/ui/mi/fluid/{short(i).split(chr(58))[-1]}" if i in FLUIDS else f"textures/ui/mi/item/{k}" if k in DRAWN else "textures/" + (FLAT.get(k) or f"items/{i.split(':')[1]}")


def art(i):
    if i not in cache:
        rel = path_of(i)
        f = next(p for d in (RP + "/", SAMPLES[:-len("textures/")]) for e in (".png", ".tga") if os.path.exists(p := d + rel + e))
        im = Image.open(f).convert("RGBA")
        im = im.crop((0, 0, im.width, min(im.width, im.height)))
        cache[i] = im.resize((16, 16), 0 if im.width <= 16 else Image.Resampling.BOX)
    return cache[i]


tex = lambda n: Image.open(f"{RP}/{T}{n}.png").convert("RGBA")


def drawn(r):
    """One recipe as the viewer of the machines shows it, without the empty rows of its slots."""
    c, _, ins, outs, fin, fout, grid, eu, ticks = r
    l = LAYS[c[7]]
    im = Image.new("RGBA", (max(l["w"], 120), l["h"] + 1))
    im.alpha_composite(tex(f"lay_{c[7]}"))
    if l["bar"]:
        x, y, kind = l["bar"]
        strip = tex(f"run_{kind}")
        h = strip.height // 20
        im.alpha_composite(strip.crop((0, h * 19, strip.width, h * 20)), (x, y))
    where = {k: [(x, y) for kind, x, y in l["cells"] if kind == k] for k in ("in", "out", "fin", "fout")}

    def put(x, y, part, fluid=False):
        ids, n, chance = part
        im.alpha_composite(art(ids[0]), (x, y))
        if fluid:
            write_text(im, short_number(n), x + 15, y + 10, (255, 255, 255), True, True, True)
        elif n > 1:
            write_text(im, str(n), x + 16, y + 9, (255, 255, 255), True, True)
        if chance != 1:
            write_text(im, f"{chance * 100:.3g}%" if chance else "0%", x, y, (255, 255, 120), False, True, True)
    if grid:
        flat = [(ch, gx, gy) for gy, row in enumerate(grid) for gx, ch in enumerate(row)]
        for ch, gx, gy in flat:
            if ch != " ":
                put(*where["in"][gy * 3 + gx], (ins[ord(ch) - 65][0], 1, 1))
    else:
        spread = [(x[0], 1, 1) for x in ins for _ in range(x[1])] if c[0] == "crafting" else ins
        assert len(spread) <= len(where["in"]), r
        for at, x in zip(where["in"], spread):
            put(*at, x)
    for k, part in (("out", outs), ("fin", fin), ("fout", fout)):
        assert len(part) <= len(where[k]), (k, r)
        for at, x in zip(where[k], part):
            put(*at, x, k[0] == "f")
    if l["icon"]:
        im.alpha_composite(tex(f"power{1 + c[8]}"))
        write_text(im, f"{short_number(eu * 10)} BE/t", 13, 1, J.DARK)
        write_text(im, f"{ticks / 20:.4g} s", min(l["w"], im.width) - 1, 1, J.DARK, True)
        # rows of slots that nobody uses only make the picture bigger
        used = [y + 17 for k, part in (("in", ins), ("out", outs), ("fin", fin), ("fout", fout)) for _, y in where[k][:len(part)]]
        im = im.crop((0, 0, im.width, max(used + [l["bar"][1] + h] if l["bar"] else used)))
    elif c[0] == "multiblock":
        im = im.crop((0, 0, im.width, max(y + 17 for _, y in where["in"][:len(ins)])))
    return im.crop((0, 0, *im.getbbox()[2:]))


station_of = lambda c: c[5]
pics = {}


def picture_of(i):
    """Everything about an item: its recipes with the block they are made in, then what it is used for."""
    parts, y = [], 0
    made = MADE.get(i, [])[:MAX]
    for r in made:
        k = (r[0][0], r[1])
        if k not in pics:
            pics[k] = drawn(r)
        im = pics[k]
        parts += [(art(station_of(r[0])), 0, y + im.height // 2 - 8), (im, 21, y)]
        y += max(18, im.height) + 6
    uses = [o for o in dict.fromkeys((FLUIDS[o]["b"] if o in FLUIDS else o) for r in USED.get(i, []) for x in r[3] + r[5] for o in x[0][:1]) if o != i][:24]
    if uses:
        if made:
            line = Image.new("RGBA", (129, 1), (139, 139, 139, 255))
            parts.append((line, 0, y))
            y += 5
        slot = Image.open(f"{RP}/textures/ui/mi/slot/item.png").convert("RGBA")
        parts.append((tex("uses"), 1, y + 2))
        for n, o in enumerate(uses):
            x_, y_ = 21 + n % 6 * 18, y + n // 6 * 18
            parts += [(slot, x_, y_), (art(o), x_ + 1, y_ + 1)]
        y += -(-len(uses) // 6) * 18 + 2
    if not parts:
        return None
    w = max(x + im.width for im, x, _ in parts)
    out = Image.new("RGBA", (w, y))
    for im, x, y_ in parts:
        out.alpha_composite(im, (x, y_))
    return out


# ---------------------------------------------------------------- the controls
ALL = {"size": ["100%", "100%"]}
TL = {"anchor_from": "top_left", "anchor_to": "top_left"}
MID = {"anchor_from": "center", "anchor_to": "center"}
RIGHT = {"anchor_from": "right_middle", "anchor_to": "right_middle"}
image = lambda t, w, h, x=0, y=0, layer=1, **k: {"type": "image", "texture": T + t, "size": [w, h], **TL, "offset": [x, y], "layer": layer, **k}
of = lambda name, prop, to: {"binding_type": "view", "source_control_name": name, "source_property_name": prop, "target_property_name": to}
own = lambda test: {"binding_type": "view", "source_property_name": test, "target_property_name": "#visible"}
on = lambda name: [of(name, "#toggle_state", "#visible")]
TYPED = of("mi_v_typed", "#item_name", "#typed")
ref = lambda n: f"{NSP}.{n}"
pages = -(-len(ITEMS) // (COLS * ROWS))


def words(i, langs):
    """What the search looks through: the names in both languages, also in small letters and without accents."""
    out = []
    for l in langs:
        n = next(l[k] for k in (f"tile.{i}.name", f"item.{i}.name") if k in l)
        plain = "".join(c for c in unicodedata.normalize("NFD", n.lower()) if not unicodedata.combining(c))
        out += [n, n.lower(), plain]
    return "|".join(dict.fromkeys(out)).replace("%", "")


def main():

    folder = f"{RP}/{PICS}"
    shutil.rmtree(folder, ignore_errors=True)
    os.makedirs(folder)
    langs = [dict(l.split("=", 1) for l in open(f"{RP}/texts/{c}.lang", encoding="utf-8").read().splitlines() if "=" in l) for c in ("en_US", "pt_BR")]
    key = lambda i: next(k for k in (f"tile.{i}.name", f"item.{i}.name") if k in langs[0])
    ui = {"namespace": NSP}
    # an item: the picture, and under the pointer the same on a light ground with the name to the left of it
    states = {"unchecked_control": "i", "checked_control": "i", "unchecked_hover_control": "h", "checked_hover_control": "h", "unchecked_locked_control": "i", "checked_locked_control": "i",
              "unchecked_locked_hover_control": "h", "checked_locked_hover_control": "h"}
    ui["item@common.toggle"] = {
        "size": [18, 18], "$toggle_name": "mi_v_item", "$radio_toggle_group": True, "$toggle_group_default_selected": 0, "$p|default": "", "$n|default": "", **states,
        "controls": [{"i": {"type": "image", "texture": "$p", "size": [16, 16], "layer": 2}},
                     {"h": {"type": "image", "texture": "textures/ui/white_background", "keep_ratio": False, "color": [1.0, 1.0, 1.0], "alpha": 0.5, "size": [16, 16], "layer": 1, "controls": [
                         {"p": {"type": "image", "texture": "$p", "size": [16, 16], "layer": 2}},
                         {"tip": {"type": "image", "texture": T + "tip", "nineslice_size": 3, "size": ["100%c + 8px", "100%c + 6px"], "anchor_from": "left_middle", "anchor_to": "right_middle", "offset": [-2, 0], "layer": 60, "controls": [
                             {"t": {"type": "label", "text": "$n", "color": [1.0, 1.0, 1.0], "shadow": True, "layer": 1}}]}}]}}],
        "bindings": [{"binding_type": "global", "binding_condition": "visible", "binding_name": "#toggle_state", "binding_name_override": "#toggle_state"}, TYPED, own("((#typed = '') or (not ((#words - #typed) = #words)))")]}
    # a button that leads to a page or closes: the same number as the hidden toggle that everything else looks at
    plain = {"size": [13, 13], "$radio_toggle_group": True, "$toggle_group_default_selected": 0, **states, "$p|default": "", "controls": [
        {"i": {"type": "image", "texture": "$p", **ALL}}, {"h": {"type": "image", "texture": "$p", **ALL, "controls": [{"l": {"type": "image", "texture": "textures/ui/white_background", "keep_ratio": False, "alpha": 0.3, **ALL, "layer": 1}}]}}]}
    ui["press@common.toggle"] = plain
    ui["state@common.toggle"] = {"size": [1, 1], "$radio_toggle_group": True, "$toggle_group_default_selected": 0, **states, "controls": [{"i": {"type": "panel"}}, {"h": {"type": "panel"}}]}
    turn = lambda p, name, pic, x, y=0, group="mi_v_page": {f"{name}@{ref('press')}": {"$toggle_name": group, "$toggle_group_forced_index": p, "$p": T + pic, **TL, "offset": [x, y], "layer": 3}}

    columns, strips, no_recipe = [], [], 0
    for c in range(COLS):
        groups = []
        for p in range(pages):
            part = ITEMS[p * COLS * ROWS + c:(p + 1) * COLS * ROWS:COLS]
            cells = [{f"mi_v_i{ITEMS.index(i) + 1}@{ref('item')}": {"$toggle_group_forced_index": ITEMS.index(i) + 1, "$p": path_of(i), "$n": key(i), "property_bag": {"#typed": "", "#words": words(i, langs)}}} for i in part]
            if cells:
                groups.append({f"p{p}": {"type": "stack_panel", "orientation": "vertical", "size": [18, "100%c"], "property_bag": {"#typed": "", "#on": p == 0},
                                         "bindings": [TYPED, of(f"mi_v_p{p}", "#toggle_state", "#on"), own("(#on or (not (#typed = '')))")], "controls": cells}})
        columns.append({f"c{c}": {"type": "stack_panel", "orientation": "vertical", "size": [18, "100%c"], **TL, "offset": [f"100% - {18 * (COLS - c)}px", 0], "controls": groups}})
    pixels, number = 0, {i: n for n, i in enumerate(ITEMS, 1)}
    for n, i in enumerate(ITEMS, 1):
        same = FLUIDS.get(i, {}).get("b")                      # a fluid shows what its bucket shows
        im = picture_of(same or i)
        if not im:
            no_recipe += 1
            strips.append({f"s{n}": {"type": "label", "text": f"text.{MI}.be.JeiNone", "color": [0.25, 0.25, 0.25], "size": ["100%", "default"], "bindings": on(f"mi_v_i{n}")}})
            continue
        if not same:
            pixels += im.width * im.height
            im.quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(f"{folder}{n}.png", optimize=True)
        strips.append({f"s{n}": {"type": "image", "texture": f"{PICS}{number[same or i]}", "size": list(im.size), "bindings": on(f"mi_v_i{n}")}})
    w, low = 18 * COLS, 15 + 18 * ROWS
    tip = Image.new("RGBA", (8, 8), (40, 0, 127, 255))
    tip.paste((16, 0, 16, 255), (1, 1, 7, 7))
    tip.save(f"{RP}/{T}tip.png")
    ui["strips"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **TL, "controls": strips}
    ui["field"] = {"type": "image", "texture": T + "query", **ALL, "nineslice_size": 1}
    hidden = lambda name, controls: {name: {"type": "panel", "size": [1, 1], "visible": False, "controls": controls}}
    ui["list"] = {"type": "panel", "size": ["100%", low + 16], **RIGHT, "offset": [-1, 0], "layer": 30, "controls": [
        {"pages": {"type": "panel", "size": [w, 13], "anchor_from": "top_right", "anchor_to": "top_right", "property_bag": {"#typed": ""}, "bindings": [TYPED, own("(#typed = '')")], "controls": [
            {f"n{p}": {"type": "panel", **ALL, "bindings": on(f"mi_v_p{p}"), "controls": [
                turn((p - 1) % pages, "back", "left", 0), turn((p + 1) % pages, "next", "right", w - 13),
                {"t": {"type": "label", "text": f"{p + 1}/{pages}", "localize": False, "shadow": True, "color": [1.0, 1.0, 1.0], "layer": 3}}]}} for p in range(pages)]}},
        # as wide as the screen, so that only what is above and below the ten rows is cut off, not the names
        {"rows": {"type": "panel", "clips_children": True, "size": ["100%", 18 * ROWS], **TL, "offset": [0, 14], "layer": 2, "controls": columns}},
        {"field@common.text_edit_box": {"size": [w - 15, 14], **TL, "offset": [f"100% - {w}px", low], "layer": 6, "max_length": 32, "$text_box_name": "mi_v_search", "$text_edit_box_content_binding_name": "#mi_v_query", "$text_edit_box_content_binding_type": "none", "property_bag": {"#property_field": "#item_name"}, "$text_edit_text_control": "mi_v_typed", "$magnifying_glass_enabled": False,
                                        "$text_edit_box_label_offset": [2, 0], "$place_holder_text": "", "$text_box_text_color": [1, 1, 1], "$text_background_default": ref("field"), "$text_background_hover": ref("field")}}]}
    W, H = J.WINDOW
    ui["window"] = {"type": "panel", **ALL, "layer": 20, "bindings": [of("mi_v_none", "(not #toggle_state)", "#visible")], "controls": [
        {"window": {"type": "panel", "size": [W, H], **MID, "layer": 2, "controls": [
            {"paper": image("window", W, H)}, turn(0, "close", "close", -18, 4, "mi_v_item"),
            {"clip": {"type": "panel", "size": [W - 12, H - 12], **MID, "layer": 3, "controls": [{"scroll@common.scrolling_panel": {
                **ALL, "$scrolling_content": ref("strips"), "$show_background": False, "$scroll_size": [5, "100%"], "$scrolling_pane_size": ["100%", "100%"], "$scrolling_pane_offset": [0, 0],
                "$scroll_bar_right_padding_size": [0, 0], "$scroll_box_visible_touch": True, "$scroll_background_image_control": "common.empty_panel", "$allow_scrolling_even_when_content_fits": False}}]}}]}}]}
    under = {"type": "panel", **ALL, "bindings": on("mi_v_none"), "controls": [{"root_screen_panel@$mi_under": {}}]}
    ui["under"] = under
    shown = on("mi_v_show")
    ui["screen"] = {"type": "panel", **ALL, "$mi_jei_beside|default": False, "controls": [
        hidden("states", [{f"mi_v_p{p}@{ref('state')}": {"$toggle_name": "mi_v_page", "$toggle_group_forced_index": p, "$toggle_default_state": p == 0}} for p in range(pages)]
               + [{f"mi_v_none@{ref('state')}": {"$toggle_name": "mi_v_item", "$toggle_group_forced_index": 0, "$toggle_default_state": True}}]),
        # wide screens (inventory with the recipe book, all of the touch layout) move over; the others stay in the middle, as in Java
        {"beside": {"type": "stack_panel", "orientation": "horizontal", **ALL, "ignored": "(not ($pocket_screen or $mi_jei_beside))", "controls": [
            {"room": {"type": "panel", "size": ["fill", "100%"], "controls": [{f"under@{ref('under')}": {}}]}}, {"space": {"type": "panel", "size": [SIDE_W, "100%"], "bindings": shown}}]}},
        {f"middle@{ref('under')}": {"ignored": "($pocket_screen or $mi_jei_beside)"}},
        {f"window@{ref('window')}": {}},
        {"side": {"type": "panel", **ALL, "bindings": shown, "controls": [{f"list@{ref('list')}": {}}]}},
        # the button in the corner puts the list away and brings it back
        {"mi_v_show@common.toggle": {"size": [13, 13], "$toggle_name": "mi_v_show_list", "$radio_toggle_group": False, "$toggle_default_state": True, **states, **{k: "h" for k in states if "un" not in k[:2]}, **{k: "i" for k in states if k[:2] == "un"},
                                     **RIGHT, "offset": [-1, low - (low + 16) // 2 + 7], "layer": 40, "controls": [{"i": {"type": "image", "texture": T + "book", **ALL}}, {"h": {"type": "image", "texture": T + "book", **ALL, "controls": [{"l": {"type": "image", "texture": T + "lit", **ALL, "layer": 1}}]}}]}}]}
    write(f"{RP}/ui/mi/jei.json", json.dumps(ui, ensure_ascii=False, separators=(",", ":")) + "\n")
    defs = load(f"{RP}/ui/_ui_defs.json")
    if "ui/mi/jei.json" not in defs["ui_defs"]:
        defs["ui_defs"].append("ui/mi/jei.json")
        dump_pretty(f"{RP}/ui/_ui_defs.json", defs)
    # ---- where it hangs: on every container screen of the game by itself, in the way the screens of the machines take the place of a chest.
    # (1.14.0 changed the panel that all screens share instead; in the game that did nothing.)
    hung = 0
    for f, o in container_screens().items():
        old = load(f"{RP}/ui/{f}") if f == "chest_screen.json" else {}
        new = {"namespace": o.pop("namespace"), **{k: v for k, v in old.items() if k != "namespace"}}
        for name, v in o.items():
            hung += 1
            if isinstance(v, dict):                        # the content stands in the screen itself
                new[name] = v
                continue
            if name in new:                                # chests of other add-ons and machines have names; what they show comes after and wins
                v = [{**x, "requires": f"({x['requires']} and (($mi_book_title - 'entity.') = $mi_book_title))"} for x in v]
                l = new[name]["modifications"][0]["value"]
                l[:] = v + [x for x in l if x.get("$screen_content") != ref("screen")]
            else:
                new[name] = {"modifications": [{"array_name": "variables", "operation": "insert_back", "value": v}]}
        dump_pretty(f"{RP}/ui/{f}", new)
    if os.path.exists(f"{RP}/ui/ui_common.json"):
        os.remove(f"{RP}/ui/ui_common.json")
    print("jei: on", hung, "screens of the game")
    count = lambda x: (("controls" in x or "type" in x or "texture" in x) if isinstance(x, dict) else 0) + sum(map(count, x.values() if isinstance(x, dict) else x)) if isinstance(x, (dict, list)) else 0
    parts = sum(count(ui[k]) for k in ("screen", "list", "window", "strips")) + len(ITEMS) * 6
    size = sum(os.path.getsize(f) for f in glob.glob(folder + "*.png")) // 1024
    print(f"jei: {len(ITEMS)} items on {pages} pages, {len(pics)} of {len(RECIPES)} recipes, {no_recipe} items without any, about {parts} controls, {os.path.getsize(RP + '/ui/mi/jei.json') // 1024} KB; pictures {size} KB, {pixels * 4 // 2 ** 20} MB if all were open")


def vanilla(f):
    s = open(f, encoding="utf-8-sig").read()
    s = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', lambda m: m[1] or "", s, flags=re.S)
    return json.loads(re.sub(r",(\s*[}\]])", r"\1", s))


def container_screens():
    """The container screens of the game: file -> name -> what shows the list there with the screen's own content below it."""
    out, folder = {}, os.path.dirname(GAME)
    for f in sorted(os.listdir(folder)):
        if not f.endswith("_screen.json") and f != "inventory_screen_pocket.json" or f in ("data_driven_container_screen.json", "virtual_container_screen.json"):
            continue                                       # those two belong to the scripts of other add-ons
        d = vanilla(f"{folder}/{f}")
        common = {k.split("@")[0] for k in d if k.endswith("@common.inventory_screen_common")}
        for k, v in d.items():
            name, _, base = k.partition("@")
            hang = lambda c: {"$screen_content": ref("screen"), "$mi_under": c}
            if (name in common or base.split(".")[-1] in common) and "variables" in v:
                out.setdefault(f, {"namespace": d["namespace"]})[name] = [{"requires": x["requires"], **hang(x["$screen_content"])} for x in v["variables"] if "$screen_content" in x]
            elif base.split(".")[-1] in common and "$screen_content" in v:
                out.setdefault(f, {"namespace": d["namespace"]})[name] = {**hang(v["$screen_content"]), "$mi_jei_beside": True}
    return out


if __name__ == "__main__":

    main()
