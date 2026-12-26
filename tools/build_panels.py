#!/usr/bin/env python3
"""Every form of the mod besides the guidebook: RP/ui/mi/panel.json, RP/ui/server_form.json and their pictures. Runs after build_guide.py.

A form is an action form whose title carries the mark of one of these screens. Two of them are lists that grow with their rows; the others
have a fixed place for every row of the form (BP/scripts/ui/panel.js and this file share the numbers through data/panels.js)."""
from guide_art import *
from form_ui import *

N, ART = "mi_panel", f"{RP}/textures/ui/mi/panel"
GUI = f"{ASSETS}/textures/gui"
os.makedirs(ART, exist_ok=True)
for f in glob.glob(ART + "/*"):
    os.remove(f)
TX = "textures/ui/mi/panel/"
data = lambda f, n: json.loads(re.search(rf"export const {n} = (.*?);\n", open(f"{ROOT}/BP/scripts/data/{f}.js", encoding="utf-8").read(), re.S)[1])
atlas = lambda f: Image.open(f"{GUI}/{f}.png").convert("RGBA")
part = lambda im, x, y, w, h: im.crop((x, y, x + w, y + h))


def put(im, name, nine=None):
    im.save(f"{ART}/{name}.png", optimize=True)
    if nine:
        dump_pretty(f"{ART}/{name}.json", {"nineslice_size": nine, "base_size": list(im.size)})
    return TX + name


def bevel(w, h, edge, light, face, dark, corner=False):
    """A raised (or with light and dark changed: sunken) area as Java draws them."""
    im = Image.new("RGBA", (w, h), edge)
    im.paste(light, (1, 1, w - 1, h - 1))
    im.paste(dark, (2, 2, w - 1, h - 1))
    im.paste(face, (2, 2, w - 2, h - 2))
    im.putpixel((1, h - 2), face)
    im.putpixel((w - 2, 1), face)
    if corner:
        for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
            im.putpixel((x, y), (0, 0, 0, 0))
    return im


back = atlas("container/background")                     # the window of every machine of the mod
frame, wide = Image.new("RGBA", (16, 16), (198, 198, 198, 255)), back.getbbox()[2]
for sx, dx in ((0, 0), (wide - 5, 11)):
    for sy, dy in ((0, 0), (251, 11)):
        frame.paste(back.crop((sx, sy, sx + 5, sy + 5)), (dx, dy))
for k in range(5, 11):                                   # the edges between the corners
    frame.paste(frame.crop((4, 0, 5, 5)), (k, 0))
    frame.paste(frame.crop((4, 11, 5, 16)), (k, 11))
    frame.paste(frame.crop((0, 4, 5, 5)), (0, k))
    frame.paste(frame.crop((11, 4, 16, 5)), (11, k))
put(frame, "frame", 5)
put(bevel(8, 8, (55, 55, 55, 255), (55, 55, 55, 255), (16, 18, 24, 255), (255, 255, 255, 255)), "inset", 2)
put(bevel(12, 12, (0, 0, 0, 255), (170, 170, 170, 255), (111, 111, 111, 255), (86, 86, 86, 255)), "button", 3)
slots = atlas("container/slot_atlas")
put(part(slots, 0, 0, 18, 18), "slot")
TOOL_ART = {
    "back": (".........", "...#.....", "..##.....", ".########", "#########", ".########", "..##.....", "...#.....", "........."),
    "previous": (".........", ".....#...", "....##...", "...###...", "..####...", "...###...", "....##...", ".....#...", "........."),
    "next": (".........", "...#.....", "...##....", "...###...", "...####..", "...###...", "...##....", "...#.....", "........."),
    "search": (".####....", "#....#...", "#....#...", "#....#...", "#....#...", ".####....", ".....##..", "......##.", ".......##"),
    "book": ("########.", "#......##", "#.####.##", "#......##", "#.####.##", "#......##", "########.", "#########", "........."),
    "up": (".........", "....#....", "...###...", "..#####..", ".#######.", "...###...", "...###...", "...###...", "........."),
    "info": ("...###...", "...###...", ".........", "..####...", "...###...", "...###...", "...###...", "..#####..", "........."),
    "makes": (".........", "##.......", "##...#...", ".....##..", "########.", ".....##..", "##...#...", "##.......", "........."),
    "uses": (".........", ".......##", "...#...##", "...##....", "########.", "...##....", "...#...##", ".......##", "........."),
    "minus": (".........", ".........", ".........", ".#######.", ".#######.", ".........", ".........", ".........", "........."),
    "minus8": (".........", ".........", "###...###", "###...###", ".........", ".........", ".........", ".........", "........."),
    "plus": (".........", "...##....", "...##....", ".######..", ".######..", "...##....", "...##....", ".........", "........."),
    "plus8": (".........", ".#....#..", "###..###.", ".#....#..", ".........", ".........", ".........", ".........", "........."),
}
pics = {}
for n, rows_ in TOOL_ART.items():
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(rows_):
        for x, c in enumerate(row):
            if c == "#":
                im.putpixel((x + 4, y + 4), (40, 40, 40, 255))
                im.putpixel((x + 3, y + 3), (255, 255, 255, 255))
    pics[n] = put(im, "tool_" + n)
for on in (0, 1):                                        # a switch
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    im.paste((0, 0, 0, 255), (1, 4, 15, 12))
    im.paste((67, 160, 71, 255) if on else (90, 90, 90, 255), (2, 5, 14, 11))
    im.paste((0, 0, 0, 255), (8 if on else 0, 3, 16 if on else 8, 13))
    im.paste((214, 214, 214, 255), (9 if on else 1, 4, 15 if on else 7, 12))
    pics["on" if on else "off"] = put(im, "switch_on" if on else "switch_off")
# the pipes: buttons.png holds every state
b = atlas("pipe/buttons")
for on in (0, 1):
    pics["whitelist" if on else "blacklist"] = put(part(b, 0 if on else 20, 0, 20, 20), "whitelist" if on else "blacklist")
for wide, u in ((12, 0), (20, 12)):
    for off in (0, 1):
        im = part(b, u, 40, wide, 12)
        if off:
            im = Image.eval(im.convert("RGB"), lambda v: v * 2 // 3).convert("RGBA")
        pics[f"step{wide}{'_off' if off else ''}"] = put(im, f"step{wide}{'_off' if off else ''}")
hammer = atlas("container/forge_hammer")
put(part(atlas("pipe/item"), 0, 0, 176, 196), "item_pipe")
put(part(atlas("pipe/fluid"), 0, 0, 176, 153), "fluid_pipe")
put(part(hammer, 0, 0, 176, 166), "hammer")
put(part(hammer, 0, 166, 16, 18), "recipe")
put(bevel(20, 20, (0, 0, 0, 255), (170, 170, 170, 255), (111, 111, 111, 255), (86, 86, 86, 255)), "square")
pics["square"] = TX + "square"
# advancements: the picture of the item in its frame, for one that is done and one that is not
ADV = data("book", "ADVANCEMENTS")
SHAPES = {"task": lambda x, y: 0 <= x < 26 and 0 <= y < 26 and not (x in (0, 25) and y in (0, 25)),
          "goal": lambda x, y: (abs(x - 12.5) / 13) ** 3.4 + (abs(y - 12.5) / 13) ** 3.4 < 1,
          "challenge": lambda x, y: (3 <= x < 23 and 3 <= y < 23) or abs(x - 12.5) + abs(y - 12.5) < 14}
frames = {}
for kind, inside in SHAPES.items():
    for got in (0, 1):
        im = Image.new("RGBA", (26, 26), (0, 0, 0, 0))
        light, face, dark = ((255, 220, 120), (219, 162, 19), (150, 100, 10)) if got else ((255, 255, 255), (198, 198, 198), (110, 110, 110))
        for y in range(26):
            for x in range(26):
                if not inside(x, y):
                    continue
                far = lambda n: all(inside(x + i, y + j) for i in (-n, 0, n) for j in (-n, 0, n))
                im.putpixel((x, y), ((0, 0, 0) if not far(1) else (light if not (inside(x - 2, y) and inside(x, y - 2)) else dark if not (inside(x + 2, y) and inside(x, y + 2)) else face) if not far(2) else face) + (255,))
        frames[kind, got] = im.resize((52, 52), 0)
goals = {}
for n, a in ADV.items():
    ic = icon(a["icon"], 32)
    for got in (0, 1):
        im = frames[a["f"], got].copy()
        im.alpha_composite(ic, (10, 10))
        put(im.quantize(64, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE), f"goal_{n}_{got}")
picture(f"{ASSETS}/textures/block/fire_clay_bricks").save(f"{ART}/bricks.png")
# recipes: what the progress bar of the machine looks like when it is full
bars = {}
for m in load(f"{DATA}/machines.json").values():
    p = (m.get("ui") or {}).get("progress_bar")
    for k in m.get("recipeCategories") or []:
        if p:
            bars.setdefault(k, p["progressBarType"])
arrows = {}
for k in sorted({*bars.values(), "arrow"}):
    im = atlas(f"progress_bar/{k}")
    im = im.crop((0, im.height // 2, im.width, im.height)) if im.height > im.width else im
    arrows[k] = put(im, "bar_" + k)
for k in data("recipes", "RECIPES"):
    bars.setdefault(k, "arrow")

known = open(f"{RP}/texts/en_US.lang", encoding="utf-8").read()
category = {k: next(c for c in (f"rei_categories.{MI}.{p}{k}" for p in ("", "bronze_", "steel_", "electric_", "steam_")) if c + "=" in known) for k in data("recipes", "RECIPES")}

# ---------------------------------------------------------------- the screens
press = lambda size=("100%", "100%"), **k: hit(N, list(size), **k)
DARK = [0.25, 0.25, 0.25]
is_count, is_name = view(f"('%.{COUNT}s' * #form_button_text)", "#text"), f"(#form_button_text - ('%.{COUNT}s' * #form_button_text))"
name = lambda **k: {"type": "label", "text": "#text", "color": DARK, "shadow": False, "layer": 4, **TOP, **k, "bindings": [TEXT, view(is_name, "#text")]}
nine = lambda n, **k: {"type": "image", "texture": TX + n, "size": ["100%", "100%"], **k}
title = lambda **k: {"type": "label", "text": "#title_text", "color": DARK, "layer": 4, "shadow": False, **TOP, **k}
close = lambda **k: {"close@common.light_close_button": {"$close_button_offset": [1, -1], "layer": 30, **k}}
at = lambda x, y, i, kind, **k: {f"r{i}": {"type": "stack_panel", "collection_name": FORM, "size": k.get("$s", [18, 18]), **TOP, "offset": [x, y], "controls": [{f"{kind}@{N}.{kind}": {"collection_index": i, **k}}]}}
cell_controls = [
    {"back": {"type": "image", "texture": "$bg", "size": ["100%", "100%"], "layer": 1, "ignored": "(not $slot)", "bindings": [TEXT, view("((#form_button_text - '%s') = #form_button_text)" % LOOK["on"], "#visible")]}},          # an arrow has no slot
    {"picture": image([16, 16])},
    {"count": {"type": "label", "text": "#text", "layer": 5, "shadow": True, "color": [1, 1, 1], "anchor_from": "bottom_right", "anchor_to": "bottom_right", "offset": [0, 1], "bindings": [TEXT, is_count]}},
    {f"hit@{N}.tipped": {"size": ["100%", "100%"], "layer": 6}}]
cell = {"type": "panel", "$s|default": [18, 18], "$slot|default": False, "$bg|default": TX + "slot", "size": "$s", "bindings": when(LOOK["cell"]), "controls": cell_controls}

I = {}                                                   # name of a place -> number of the row that belongs there


def places(group, start, *names):
    for n, count in names:
        I[f"{group}.{n}"] = start
        start += count


INV = 36
places("item", INV, ("type", 1), ("list", 1), ("upgrade", 1), ("insert", 5), ("extract", 5), ("text", 1), ("filter", 21))
places("fluid", INV, ("type", 1), ("fluid", 1), ("priority", 5), ("text", 1))
places("hammer", INV, ("input", 1), ("tool", 1), ("output", 1), ("times", 1), ("recipes", 12), ("text", 1))
COLS, ROWS = 9, 9
places("recipes", COLS * ROWS, ("side", ROWS), ("info", 1), ("tools", 4), ("previous", 1), ("page", 1), ("next", 1), ("tabs", 9))


def window(screen, w, h, controls):
    """A screen of the mod in its own size, standing on the place of the player's items."""
    return {"type": "panel", "size": [w, h], "anchor_from": "bottom_middle", "anchor_to": "bottom_middle", "bindings": titled(SCREEN[screen]), "controls": [
        {"picture": {"type": "image", "texture": TX + screen, "size": ["100%", "100%"], "layer": 0}},
        {"title": title(offset=[8, 6], size=[w - 30, 10])},
        {"items": {"type": "label", "text": "container.inventory", "color": DARK, "shadow": False, "layer": 4, **TOP, "offset": [8, h - 94], "size": [60, 10]}}, close(), *controls]}


def priority(x, y, i):
    """-- - number + ++, as in PriorityDisplay.java"""
    return [at(x, y, i, "key", **{"$s": [20, 12]}), at(x + 22, y, i + 1, "key", **{"$s": [12, 12]}), at(x + 34, y + 3, i + 2, "words", **{"$s": [28, 10], "$align": "center", "$scale": 0.8}),
            at(x + 62, y, i + 3, "key", **{"$s": [12, 12]}), at(x + 76, y, i + 4, "key", **{"$s": [20, 12]})]


BAR = 24
W, H = 312, 210


def listing(screen, content, inner):
    """A window as big as the screen allows: title, tools, and a list to scroll."""
    return {"type": "panel", "size": ["100% - 8px", "100% - 8px"], "max_size": [300, 246], "layer": 10, "bindings": titled(SCREEN[screen]), "controls": [
        {"back": nine("frame", layer=0)},
        {"name": {"type": "panel", "size": ["100% - 132px", BAR - 3], **TOP, "offset": [8, 2], "controls": [{"title": title(**LEFT, size=["100%", "default"], max_size=["100%", LINES])}]}},
        {"tools": {"type": "panel", "size": [100, BAR], "layer": 3, "anchor_from": "top_right", "anchor_to": "top_right", "offset": [-22, 0], "controls": [
            {f"rows@{N}.{screen}_tools": {**RIGHT}}]}},
        close(),
        {"list": {"type": "image", "texture": TX + "inset", "size": ["100% - 12px", f"100% - {BAR + 6}px"], "layer": 1, **TOP, "offset": [6, BAR], "controls": [
            *inner, {"in": {"type": "panel", "size": ["100% - 4px", "100% - 4px"], "layer": 2, "controls": [scroll(N, content)]}}]}}]}


row_button = lambda h, px, bg: {"button": {"type": "panel", "size": ["100%", h], "bindings": when(LOOK["button"]), "controls": [
    bg, {"picture": image([px, px], **LEFT, offset=[3, 0])}, {"text": label(size=[f"100% - {px + 12}px", "default"], max_size=["100%", LINES], color=[1, 1, 1], **{**LEFT, "offset": [px + 8, 0]})}, press(layer=5)]}}
row_text = {"text": {**label(size=["100%", "default"], line_padding=1), "bindings": when(LOOK["text"])}}
ui = {
    "namespace": N,
    **PRESS(N, 0.3),
    # shows the name of what lies below
    "tip": {"type": "panel", "controls": [{f"light@{N}.light": {}}, {"tip@common.hover_text": {"layer": 40, "bindings": [TEXT, view(is_name, "#hover_text")]}}]},
    "tipped@common.button": {**PRESS(N, 0)["button@common.button"], "controls": [{f"hover@{N}.tip": {}}]},
    "cell": cell,
    # a button whose picture fills it, with a word on it
    "key": {"type": "panel", "$s|default": [20, 20], "$scale|default": 1.0, "size": "$s", "bindings": when(LOOK["cell"]), "controls": [
        {"picture": image(["100%", "100%"], keep_ratio=False)}, {"word": {**name(layer=5, color=[1, 1, 1], shadow=True, font_scale_factor="$scale"), "anchor_from": "center", "anchor_to": "center"}}, press(layer=6)]},
    # a button of the game with a small picture; the one that is chosen is lit
    "tool": {"type": "panel", "$s|default": [18, 18], "size": "$s", "bindings": when(LOOK["cell"]), "controls": [
        {"back": nine("button", layer=1)}, {"lit": {**color(255, 230, 120, 0.45, size=["100% - 2px", "100% - 2px"], layer=2), "bindings": when(LOOK["on"])}}, {"picture": image([14, 14], layer=3)}, {f"hit@{N}.tipped": {"size": ["100%", "100%"], "layer": 6}}]},
    "words": {"type": "panel", "$s|default": [100, 10], "$align|default": "left", "$scale|default": 1.0, "size": "$s", "bindings": when(LOOK["cell"]), "controls": [{"text": name(size=["100%", "default"], text_alignment="$align", font_scale_factor="$scale")}]},
    # ---- lists
    "list_row": stack([row_text, {"line": {**color(90, 95, 110, size=["100%", 1], layer=2), "bindings": when(LOOK["line"])}}, row_button(22, 16, {"back": nine("button", layer=1)}),
                       {"picture": {**image(["100%", 110]), "bindings": [*image([0, 0])["bindings"], *when(LOOK["picture"])]}}, gap(3)]),
    "goals_row": stack([row_button(32, 26, {"back": color(0, 0, 0, 0.55, size=["100%", "100%"], layer=1)}), row_text, gap(3)]),
    "tool_row": {"type": "panel", "size": [19, BAR], "bindings": when(TOOL), "controls": [{"back": nine("button", size=[18, 18], layer=1)}, {"picture": image([14, 14])}, press((18, 18), layer=5)]},
    **{f"{s}_{k}": v for s in ("list", "goals") for k, v in {
        "rows": rows_of(N, s + "_row", s, size=["100% - 8px", "100%c"], offset=[4, 4]), "content": stack([{f"rows@{N}.{s}_rows": {}}, gap(8)]),
        "tools": rows_of(N, "tool_row", s, orientation="horizontal", size=["100%c", BAR])}.items()},
    "list": listing("list", "list_content", []),
    "goals": listing("goals", "goals_content", [{"wall": {"type": "image", "texture": TX + "bricks", "tiled": True, "color": [0.32, 0.32, 0.32], "size": ["100% - 4px", "100% - 4px"], "layer": 1}}]),
    # ---- recipes
    "recipes": {"type": "panel", "size": [W, H], "layer": 10, "bindings": titled(SCREEN["recipes"]), "controls": [
        {"back": nine("frame", layer=0)}, {"title": title(offset=[8, 6], size=[W - 32, 10])}, close(),
        {"cells": {"type": "grid", "size": [COLS * 18, ROWS * 18], **TOP, "offset": [8, 42], "layer": 1, "grid_dimensions": [COLS, ROWS], "grid_item_template": f"{N}.recipe_cell", "collection_name": FORM}},
        *(at(176, 43 + 18 * k, I["recipes.side"] + k, "words", **{"$s": [W - 183, 10], "$scale": 0.85}) for k in range(ROWS)),
        at(10, 46, I["recipes.info"], "words", **{"$s": [W - 20, 10]}),
        *(at(8 + 19 * k, 20, I["recipes.tools"] + k, "tool") for k in range(4)),
        *(at(88 + 17 * k, 20, I["recipes.tabs"] + k, "tool", **{"$s": [17, 18]}) for k in range(9)),
        at(W - 8 - 66, 20, I["recipes.previous"], "tool", **{"$s": [15, 18]}), at(W - 8 - 51, 25, I["recipes.page"], "words", **{"$s": [36, 10], "$align": "center"}), at(W - 8 - 15, 20, I["recipes.next"], "tool", **{"$s": [15, 18]})]},
    "recipe_cell": {**cell, "$slot|default": True},
    # ---- pipes and the forge hammer
    "bench": {"type": "panel", "size": [176, 196], "layer": 10, "bindings": titled(BENCH), "controls": [
        {"item": window("item_pipe", 176, 196, [
            at(148, 22, I["item.type"], "key", **{"$scale": 0.55}), at(148, 44, I["item.list"], "key"), at(149, 69, I["item.upgrade"], "cell"),
            *priority(35, 72, I["item.insert"]), *priority(35, 86, I["item.extract"]), at(68, 103, I["item.text"], "words", **{"$s": [100, 10], "$align": "right", "$scale": 0.7}),
            *(at(15 + 18 * (k % 7), 17 + 18 * (k // 7), I["item.filter"] + k, "cell") for k in range(21))])},
        {"fluid": window("fluid_pipe", 176, 153, [
            at(148, 22, I["fluid.type"], "key", **{"$scale": 0.55}), at(71, 19, I["fluid.fluid"], "cell"), *priority(33, 42, I["fluid.priority"]), at(68, 60, I["fluid.text"], "words", **{"$s": [100, 10], "$align": "right", "$scale": 0.7})])},
        {"hammer": window("hammer", 176, 166, [
            at(33, 32, I["hammer.input"], "cell"), at(7, 32, I["hammer.tool"], "cell"), at(142, 32, I["hammer.output"], "cell"), at(139, 54, I["hammer.times"], "key", **{"$s": [24, 14]}),
            *(at(61 + 16 * (k % 4), 16 + 18 * (k // 4), I["hammer.recipes"] + k, "cell", **{"$s": [16, 18], "$slot": True, "$bg": TX + "recipe"}) for k in range(12)), at(63, 17, I["hammer.text"], "words", **{"$s": [62, 50]})])},
        *(at(7 + 18 * (k % 9), 196 - 83 + 18 * (k // 9) if k < 27 else 196 - 25, k, "cell", layer=8) for k in range(INV))]},
    # ---- a line to type, in the frame of the mod; the text box is that of the game
    "ask": {"type": "panel", "size": [240, 104], "layer": 10, "bindings": titled(SCREEN["ask"]), "controls": [
        {"back": nine("frame", layer=0)}, {"title": title(offset=[8, 6], size=[200, 10])}, close(),
        {"in": {"type": "image", "texture": TX + "inset", "size": [228, 50], "layer": 1, **TOP, "offset": [6, 20], "controls": [{f"form@{N}.ask_rows": {"layer": 2}}]}},
        {"submit@common_buttons.light_text_button": {"$pressed_button_name": "button.submit_custom_form", "anchor_from": "bottom_middle", "anchor_to": "bottom_middle", "offset": [0, -6], "size": [228, 24], "layer": 3,
                                                     "$button_text": "#submit_text", "$button_text_binding_type": "global", "$button_binding_condition": "once"}}]},
}
length = lambda test: [{"binding_name": "#title_text"}, view(test, "#visible"), {"binding_condition": "visible", "binding_name": "#custom_form_length", "binding_name_override": "#collection_length"}]
ui["ask_rows@server_form.generated_contents"] = {"size": ["100% - 8px", "100%c"], "offset": [4, 4], "bindings": length(has("#title_text", SCREEN["ask"]))}
write(f"{RP}/ui/mi/panel.json", json.dumps(ui, indent=1, ensure_ascii=False) + "\n")
# The game's own forms stay as they are for everybody else, also if another add-on changed them.
other = f"((#title_text - '{GUIDE}') = #title_text)"
whole = {"type": "panel", "size": ["100%", "100%"]}
dump_pretty(f"{RP}/ui/server_form.json", {
    "namespace": "server_form",
    "main_screen_content": {**whole, "controls": [{"server_form_factory": {"type": "factory", "size": ["100%", "100%"], "control_ids": {"long_form": "@server_form.mi_any_form", "custom_form": "@server_form.mi_any_question"}}}]},
    "mi_any_form": {**whole, "controls": [
        {"plain@server_form.long_form": {"bindings": [{"binding_name": "#title_text"}, view(other, "#visible")]}},
        {"guide@mi_guide.book": {}}, *({f"{k}@{N}.{k}": {}} for k in ("list", "goals", "recipes", "bench"))]},
    "mi_any_question": {**whole, "controls": [
        {"plain@server_form.custom_form": {"bindings": [{"binding_name": "#title_text"}, view(other, "#visible")]}}, {f"ask@{N}.ask": {}}]},
    "long_form_dynamic_buttons_panel": {"bindings": rows_if(other)},
    "generated_contents": {"bindings": length(other)}})
c = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
wide_names, english = {}, {}                             # how long the longest name of a thing is, when the English one does not tell
for f in sorted(glob.glob(f"{RP}/texts/*.lang"), key=lambda f: "en_US" not in f):
    for l in open(f, encoding="utf-8"):
        m = re.match(r"(?:item|tile)\.(modern_industrialization:\w+)\.name=(.*)", l) or re.match(r"fluid\.(modern_industrialization)\.(\w+)=(.*)", l)
        if m:
            i, v = (m[1], m[2]) if m.re.groups == 2 else (f"{m[1]}:{m[2]}", m[3])
            if len(v) > english.setdefault(i, len(v)) * 1.25:
                wide_names[i] = max(wide_names.get(i, 0), len(v))
write(f"{ROOT}/BP/scripts/data/panels.js", "// Generated by tools/build_panels.py. Do not edit.\n" + "".join(f"export const {k} = {c(v)};\n" for k, v in (
    ("SCREEN", {k: GUIDE + v + (BENCH if k in ("item_pipe", "fluid_pipe", "hammer") else "") for k, v in SCREEN.items()}), ("LOOK", {**LOOK, "tool": TOOL}), ("COUNT", COUNT), ("AT", I), ("COLS", COLS), ("ROWS", ROWS), ("PICS", pics),
    ("BARS", {k: arrows[v] for k, v in bars.items()} | {"": arrows["arrow"]}), ("CATEGORY", category), ("WIDE", wide_names))))
print(f"panels: {len(ADV)} advancements, {len(arrows)} progress bars, {sum(os.path.getsize(f) for f in glob.glob(ART + '/*')) // 1024} KB")
