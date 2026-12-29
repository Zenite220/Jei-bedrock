"""JSON UI and pictures of the recipe viewer beside the machine screens. build_ui.py calls add() with its own building blocks."""
from PIL import Image, ImageDraw

from common import *
import jei_layout as J
from jei_layout import B, CELLS, COLS, FOUND, ITEMS, KEYS, MARK, O, OVER, PAGES, PER_PAGE, ROWS, S, SAVE, SAVED_COLS, SAVED_ROWS, STATIONS, TABS, WINDOW

T = "textures/ui/mi/jei/"
ALL = {"size": ["100%", "100%"]}


def pictures(save, tools):
    """tools: art (picture of the add-on), java (file of the jar), bg (Java's empty container window)"""
    art, java, bg = tools
    W, H = WINDOW
    im = Image.new("RGBA", (W, H))
    half = W // 2
    im.paste(bg.crop((0, 0, half, H - 4)), (0, 0))
    im.paste(bg.crop((176 - half, 0, 176, H - 4)), (W - half, 0))
    im.paste(bg.crop((0, 252, half, 256)), (0, H - 4))
    im.paste(bg.crop((176 - half, 252, 176, 256)), (W - half, H - 4))
    save(im, T + "window")

    def button(w, h, text=None, off=False):
        im = Image.new("RGBA", (w, h), (0, 0, 0, 255))
        d = ImageDraw.Draw(im)
        d.rectangle((1, 1, w - 2, h - 2), fill=(111, 111, 111, 255) if not off else (70, 70, 70, 255))
        if not off:
            d.line((1, 1, w - 2, 1), fill=(170, 170, 170, 255))
            d.line((1, 1, 1, h - 3), fill=(170, 170, 170, 255))
            d.line((1, h - 2, w - 2, h - 2), fill=(86, 86, 86, 255))
        for y, row in enumerate(text or ()):
            for x, c in enumerate(row):
                if c == "#":
                    X, Y = (w - len(row)) // 2 + x, (h - len(text)) // 2 + y
                    if not off:
                        im.putpixel((X + 1, Y + 1), (50, 50, 50, 255))
        for y, row in enumerate(text or ()):
            for x, c in enumerate(row):
                if c == "#":
                    im.putpixel(((w - len(row)) // 2 + x, (h - len(text)) // 2 + y), (150, 150, 150, 255) if off else (255, 255, 255, 255))
        return im
    LEFT = ("...#", "..##", ".###", "####", ".###", "..##", "...#")
    SIGN = {"left": LEFT, "right": tuple(r[::-1] for r in LEFT), "close": ("#...#", "##.##", ".###.", "##.##", "#...#"), "back": ("..#....", ".##....", "######.", ".##...#", "..#...#", "......#", "..####."),
            "search": (".###...", "#...#..", "#...#..", "#...#..", ".####..", "....##.", ".....##"), "plus": ("...#...", "...#...", "...#...", "#######", "...#...", "...#...", "...#..."),
            "uses": ("#######", "#..#..#", "#..#..#", "#######", "#..#..#", "#..#..#", "#######"), "keys": ("#.#.#.#", ".......", "#.#.#.#", ".......", "#.#.#.#", ".......", ".#####."), "book": (".#####.", "#.....#", "#.###.#", "#.....#", "#.###.#", "#.....#", ".#####.")}
    for k, v in SIGN.items():
        save(button(13, 13, v), T + k)
    save(button(13, 13, SIGN["plus"], True), T + "plus_off")
    save(button(20, 20), T + "key")
    save(button(16, 13), T + "word")
    write(f"{RP}/{T}word.json", json.dumps({"nineslice_size": 2, "base_size": [16, 13]}))                     # stretched to the width of the word on it
    for k, fill in (("tab", (139, 139, 139, 255)), ("tab_on", (198, 198, 198, 255))):
        im = Image.new("RGBA", (24, 25))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((0, 0, 23, 30), 3, fill=fill, outline=(0, 0, 0, 255))
        d.line((3, 1, 20, 1), fill=(255, 255, 255, 255))
        d.line((1, 3, 1, 24), fill=(255, 255, 255, 255))
        d.line((22, 3, 22, 24), fill=(85, 85, 85, 255))
        save(im, T + k)
    # JEI shows the machines of a category on a panel at the left: one piece for each, and every piece covers the lower edge of the one above
    for name, y in (("stations_top", 0), ("stations", 9)):
        im = Image.new("RGBA", (30, 44))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle((0, 0, 33, 25 + y), 3, fill=(198, 198, 198, 255), outline=(0, 0, 0, 255))
        d.line((3, 1, 25, 1), fill=(255, 255, 255, 255))
        d.line((1, 3, 1, 22 + y), fill=(255, 255, 255, 255))
        im = im.crop((0, y, 26, y + 26))
        im.alpha_composite(art("slot/item"), (4, 4))
        save(im, T + name)
    bar = Image.new("RGBA", (W - 40, 12), (139, 139, 139, 255))
    save(bar, T + "bar")
    box = Image.new("RGBA", (147, 16), (0, 0, 0, 255))
    ImageDraw.Draw(box).rectangle((0, 0, 146, 15), outline=(160, 160, 160, 255))
    save(box, T + "query")
    save(Image.new("RGBA", (13, 13), (255, 230, 100, 100)), T + "lit")
    save(Image.new("RGBA", (18, 18), (255, 0, 0, 90)), T + "missing")

    # one picture for each kind of recipe: slots and whatever does not change
    atlas, energy = java("container/slot_atlas"), art("energy/bar_18")
    rei = java("rei/texture_atlas")
    for i, l in enumerate(LAYS):
        im = Image.new("RGBA", (l["w"], l["h"]))
        for kind in ("in", "out", "fin", "fout"):
            for x, y in l[kind]:
                im.alpha_composite(art("slot/" + ("fluid" if kind[0] == "f" else "item")), (x - 1, y - 1))
        for a, x, y in l["art"]:
            if a.startswith("neutron_"):
                v = 0 if a.endswith("fast") else 54
                im.alpha_composite(rei.crop((0, v, 88, v + 54)), (x, y))
            elif a == "fission":
                im.alpha_composite(rei.crop((0, 109, 92, 140)), (x, y))
            elif a == "hammer":
                im.alpha_composite(java("container/forge_hammer").crop((7, 32, 25, 50)), (x, y))
            elif a == "flame":
                im.alpha_composite(flame(), (x, y))
            elif a == "graph":                                            # ThermalInteractionCategory, NEUTRON_EFFICIENCY
                w, h = l["w"] - 12, 50
                g = Image.new("RGBA", (w, h), (0x8B, 0x8B, 0x8B, 255))
                line = atlas.getpixel((0, 255))
                for k in range(1, w - 1):
                    f = max(0, (k - w / 2) / (w - w / 2))
                    g.putpixel((k, int((1 - f) * 4 + f * (h - 14))), line)
                im.alpha_composite(g, (x, y))
        save(im, f"{T}lay_{i}")
    # how it is powered, and what a recipe needs besides: chosen by the size of the stack that holds the text
    bucket, clear = java("item/steam_bucket"), Image.new("RGBA", (10, 10))
    icons = [clear, atlas.crop((80, 18, 100, 38)).resize((10, 10), Image.Resampling.BOX), bucket.resize((8, 8), Image.Resampling.BOX), energy.resize((7, 9), Image.Resampling.BOX)]
    up, hatch = java("item/basic_upgrade"), java("block/steel_machine_casing")
    for n in range(12):
        im = Image.new("RGBA", (10, 10))
        im.alpha_composite(icons[n % 4], (0, 0) if n % 4 == 1 else (1, 1))
        c = Image.new("RGBA", (12, 12))
        if n // 4:
            c.alpha_composite((hatch if n // 4 == 1 else up).resize((12, 12), Image.Resampling.BOX))
        for k, p in ((im, "power"), (c, "needs")):
            for end in ([n + 1] if n else [1, ""]):
                save(k, f"{T}{p}{end}")
    # the arrows run on their own: twenty pictures below each other
    for k in sorted({l["bar"][2] for l in LAYS if l["bar"]}):
        im = java("progress_bar/" + k)
        w, h = im.width, im.height // 2
        n = 20
        strip = Image.new("RGBA", (w, h * n))
        for f in range(n):
            strip.paste(im.crop((0, 0, w, h)), (0, h * f))
            a = round(w * f / (n - 1))
            strip.paste(im.crop((0, h, a, 2 * h)), (0, h * f)) if a else None
        save(strip, f"{T}run_{k}")
        BAR_SIZE[k] = (w, h)


BAR_SIZE = {}


def flame():
    im = Image.new("RGBA", (13, 13))
    for y, row in enumerate(("......#......", ".....##......", ".....###.....", "....####.#...", "..#.#####.#..", "..########...", ".###.######..", ".##..#######.", "###..###.###.", "###...##..###", ".##...#...##.", "..##.....##..", "...#######...")):
        for x, c in enumerate(row):
            if c == "#":
                im.putpixel((x, y), (255, 170 if y > 5 else 120, 30, 255))
    return im


CATS, LAYS, KINDS = [], [], {}
SIDE = {"left": "top_left", "center": "top_middle", "right": "top_right"}      # labels are far wider than any text: a second line would push the others down


def page_set(m):
    """The layouts that the recipes of a machine need."""
    cats, _, kinds = J.categories()
    mine = [c for c in cats if m in c[4]]
    more = {i for c in mine for k, i in kinds.items() if k.split("_")[0] + "_interaction" == c[0]}
    return tuple(sorted({c[7] for c in mine} | more))


pages_name = lambda lays: "j_pages_" + "_".join(map(str, lays))


def add(controls, at_slot, button, mappings, save, tools, NSP):
    """The parts every screen shares. What is different, the numbers of the slots, comes in variables."""
    CATS[:], LAYS[:], k = J.categories()
    KINDS.update(k)
    pictures(save, tools)
    C = "container_items"
    TL = {"anchor_from": "top_left", "anchor_to": "top_left"}
    MID = {"anchor_from": "center", "anchor_to": "center"}
    details = {"binding_type": "collection_details", "binding_collection_name": C}
    bound = lambda n: {"binding_type": "collection", "binding_name": n, "binding_collection_name": C}
    view = lambda a, b: {"binding_type": "view", "source_property_name": a, "target_property_name": b}
    has = lambda m: [details, bound("#hover_text"), view(f"(not ((#hover_text - '{m}') = #hover_text))", "#visible")]
    lacks = lambda m: [details, bound("#hover_text"), view(f"((not (#hover_text = '')) and ((#hover_text - '{m}') = #hover_text))", "#visible")]
    named = lacks("§8§9")                                                 # NAMELESS: an empty display slot
    image = lambda t, w, h, x=0, y=0, layer=1, **k: {"type": "image", "texture": T + t, "size": [w, h], **TL, "offset": [x, y], "layer": layer, **k}
    rgb = lambda c: [round(v / 255, 3) for v in c]

    def slot(name, i, x, y, w, h, parts, bindings=None, layer=1):
        """Something on slot i. Its own names for the slot and the size, so that nothing is inherited by what stands inside."""
        return {name: {"type": "stack_panel", "size": [w, h], **TL, "offset": [x, y], "layer": layer, "collection_name": C, "$item_collection_name": C,
                       "controls": [{"in": {"type": "panel", **ALL, "collection_index": i, **({"bindings": bindings} if bindings else {}), "controls": parts}}]}}

    def hit(i, x, y, w, h, kind="press", tip=False, layer=12, hover="hover_small"):
        return {f"hit_{x}_{y}@{NSP}.{kind}": {"offset": [x, y], "$i": i, "$s": [w, h], "$hover": hover, "$tip": tip, "layer": layer}}

    def line(n, x, y, w, align, color, scale=1.0, layer=6, shadow=False):
        """Line 0 or 1 of the text on the slot this stands on; the others are cut off. A line is 9 or 10 px high, that is not documented:
        after line 1 the script leaves one empty, so either will do."""
        left = {"left": x, "center": x - w / 2, "right": x - w}[align]
        return {f"line{n}_{int(x)}_{int(y)}": {"type": "panel", "clips_children": True, "size": [w, round((11 if n else 9) * scale)], **TL, "offset": [left, y], "layer": layer, "controls": [{"t": {
            "type": "label", "text": "#hover_text", "localize": False, "shadow": shadow, "color": color, "text_alignment": align, "size": [1000, "default"], "anchor_from": SIDE[align], "anchor_to": SIDE[align], "offset": [0, -9 * scale * n],
            "font_scale_factor": scale, "bindings": [details, bound("#hover_text")]}}]}}
    icon = lambda x=0, y=0, px=16, layer=3: {f"icon": {"type": "panel", "size": [px, px], **TL, "offset": [x, y], "controls": [{"p@common.item_renderer": {"size": [px, px], "layer": layer}}]}}
    dark, white = rgb(J.DARK), [1.0, 1.0, 1.0]
    o = lambda k, n=0: J.fixed("over", O[k] + n)
    f = lambda k, n=0: J.fixed("over", S[k] + n)
    b = lambda k, n=0: f"$j_saved{n}" if k == "saved" else J.page_slot(n) if k == "index" else J.fixed(k, n)

    def later(name, controls_, bindings):
        """Something that is made only when its slot says so: name -> how it stands there. The last binding is the test."""
        controls[name] = {"type": "panel", **ALL, "controls": controls_}
        return when_true(f"{NSP}.{name}", bindings[:-1], bindings[-1]["source_property_name"])

    for k, (w, h) in BAR_SIZE.items():
        controls[f"j_run_{k}"] = {"anim_type": "flip_book", "initial_uv": [0, 0], "frame_count": 20, "frame_step": h, "fps": 10, "reversible": False}
    # an item in a recipe: a click shows how it is made, the other button or a shift click what it is used for
    controls["j_cell"] = {"type": "stack_panel", "$j|default": 0, "size": [16, 16], **TL, "collection_name": C, "$item_collection_name": C, "controls": [{"in": {
        "type": "panel", **ALL, "collection_index": "$j", "controls": [
            {"p@common.item_renderer": {"size": [16, 16], "layer": 3}},
            {"count": {"type": "label", "text": "#inventory_stack_count", "localize": False, "shadow": True, "color": white, "layer": 6, "text_alignment": "right", "anchor_from": "bottom_right", "anchor_to": "bottom_right", "offset": [1, 1],
                       "bindings": [details, bound("#inventory_stack_count")]}},
            {"small": {**next(iter(line(1, 0, 0, 30, "left", white, 0.5, 7, True).values())), "bindings": has(MARK["small"])}},
            {"missing": {"type": "image", "texture": T + "missing", **ALL, "layer": 5, "bindings": has(MARK["miss"])}}]}}, ]}
    cell = lambda i, x, y: [{f"cell_{x}_{y}@{NSP}.j_cell": {"offset": [x, y], "$j": i, "layer": 3}}, hit(i, x, y, 16, 16, tip=True, hover="slot")]

    # a button as wide as the word on it, in every language
    controls["j_word"] = {"type": "image", "texture": T + "word", "size": ["100%c + 6px", SAVE[1]], **TL, "layer": 1, "controls": [
        {"t": {"type": "label", "text": "$word", "color": white, "shadow": True, "layer": 1, "size": ["default", "default"], **MID}}]}
    # ---- recipes
    pages = []
    for n, l in enumerate(LAYS):
        inside, size = [], len(l["cells"])
        left, plus, keep, needs = J.place(l)
        for k, top in enumerate(l["tops"]):
            still = [{"back": image(f"lay_{n}", l["w"], l["h"], layer=1)}]
            if l["bar"]:
                x, y, kind = l["bar"]
                w, h = BAR_SIZE[kind]
                still.append({"bar": {**image(f"run_{kind}", w, h, x, y, 2), "uv": f"@{NSP}.j_run_{kind}", "uv_size": [w, h]}})
            if l["icon"]:
                for p, w, h, x, y in (("power", 10, 10, 0, 0), ("needs", 12, 12, needs[0] - left, needs[1])):
                    still.append({p: {**image(p, w, h, x, y, 4), "texture": "#texture", "bindings": [details, bound("#inventory_stack_count"), view(f"('{T}{p}' + #inventory_stack_count)", "#texture")]}})
            if l["icon"]:                                                # energy and time are two lines of one slot, other texts have a slot each
                still += [line(j, x, y, w, align, rgb(color)) for j, (x, y, w, align, color) in enumerate(l["text"])]
            for j, (x, y, w, align, color) in enumerate(l["text"] if not l["icon"] else ()):
                i, at = o("text", k if l["per"] > 1 else j), {"left": x, "center": x - w / 2, "right": x - w}[align]
                inside.append(slot(f"text{k}_{j}", i, left, top, l["w"], l["h"], [line(0, x, y, w, align, rgb(color))], named, 6))
                inside.append(hit(i, int(left + at), top + y, w, 9, "hint", True))
            inside.append(slot(f"recipe{k}", o("text", k), left, top, l["w"], l["h"], still, named))
            if l["icon"]:
                inside.append(hit(o("text", k), left, top, l["w"], 11, "hint", True))
            for c, (kind, x, y) in enumerate(l["cells"]):
                inside += cell(o("cells", k * size + c), left + x, top + y)
            if l["icon"]:
                px, py = plus[0], top + plus[1]
                inside.append(slot(f"plus{k}", o("plus", k), px, py, 13, 13, [{"on": {**image("plus", 13, 13), "bindings": lacks(MARK["off"])}}, {"off": {**image("plus_off", 13, 13), "bindings": has(MARK["off"])}}], named))
                inside.append(hit(o("plus", k), px, py, 13, 13, tip=True))
            sx, sy = keep[0], top + keep[1]
            inside.append(slot(f"save{k}", o("save", k), sx, sy, *SAVE, [{f"{n}@{NSP}.j_word": {"$word": f"text.{MI}.be.Jei{w}", "bindings": test(MARK["lit"])}} for n, w, test in (("keep", "Save", lacks), ("drop", "Remove", has))], named))
            inside.append(hit(o("save", k), sx, sy, *SAVE, hover="none"))
        pages.append({f"lay{n}": {**later(f"j_lay{n}", inside, has(J.lay_mark(n))), **TL, "layer": 2}})
    pair = lambda i, j, y, x0, x1: [{"l": image("left", 13, 13, x0, y, 2)}, {"r": image("right", 13, 13, x1, y, 2)}, hit(i, x0, y, 13, 13), hit(j, x1, y, 13, 13)]
    W, H = WINDOW
    bars = lambda i, y, name, n: [{"back": image("bar", W - 40, 12, 20, y, 1)}, slot(name, i, 20, y, W - 40, 12, [line(n, (W - 40) / 2, 2, W - 44, "center", white, shadow=True)], named, 3)]
    controls["j_recipes"] = {"type": "panel", **ALL, "controls": [
        {"title": {"type": "panel", **ALL, "controls": [*bars(o("cat"), 5, "name", 1), *pair(o("cat_prev"), o("cat_next"), 5, 5, W - 18)]}},
        {"sheet": {"type": "panel", **ALL, "controls": [*bars(o("page"), 20, "number", 0), *pair(o("page_prev"), o("page_next"), 20, 5, W - 18)]}},
        *[x for k in range(TABS) for x in (
            slot(f"tab{k}", o("tabs", k), 4 + 26 * k, -23, 24, 25, [{"on": {**image("tab_on", 24, 25), "bindings": has(MARK["lit"])}}, {"off": {**image("tab", 24, 25), "bindings": lacks(MARK["lit"])}}, icon(4, 5)], named),
            hit(o("tabs", k), 4 + 26 * k, -23, 24, 24, tip=True, hover="slot"))],
        *[slot(f"station_back{k}", o("stations", k), -25, 20 + 18 * k, 26, 26, [{"p": image("stations_top" if not k else "stations", 26, 26, layer=0)}], named, 0) for k in range(STATIONS)],
        *[x for k in range(STATIONS) for x in (slot(f"station{k}", o("stations", k), -20, 25 + 18 * k, 16, 16, [icon()], None, 2), hit(o("stations", k), -20, 25 + 18 * k, 16, 16, tip=True, hover="slot"))],
        slot("ways", o("ways"), -18, 104, 13, 13, [{"p": image("uses", 13, 13)}, {"lit": {**image("missing", 13, 13, layer=2), "texture": "textures/ui/white_background", "keep_ratio": False, "color": [1.0, 0.9, 0.4], "alpha": 0.4, "bindings": has(MARK["lit"])}}], named),
        hit(o("ways"), -18, 104, 13, 13, tip=True),
        {"pages@$pages": {}}]}
    # a machine has only the pages for its own recipes
    for lays in sorted({page_set(m) for c in CATS for m in c[4] if m.startswith(MI + ":")}):
        controls[pages_name(lays)] = {"type": "panel", **ALL, "controls": [pages[n] for n in lays]}
    # ---- search
    key = {"_": "_", "<": "<-"}
    kx, ky = (W - 147) // 2, 40
    controls["j_search"] = {"type": "panel", **ALL, "controls": [
        {"box": image("query", 147, 16, kx, 20, 1)},
        {f"heading@{NSP}.text": {"text": f"text.{MI}.be.RecipeSearch", "offset": [kx, 7], "layer": 2}},
        slot("typed", f("query"), kx, 20, 147, 16, [line(0, 5, 4, 138, "left", white)], named, 2),
        *[x for n, c in enumerate(KEYS) for x in (
            {f"key{n}": {**image("key", 20, 20, kx + 21 * (n % 7), ky + 21 * (n // 7), 1), "controls": [{"t": {"type": "label", "text": key.get(c, c.upper()), "localize": False, "shadow": True, "color": white, "layer": 2}}]}},
            hit(f("keys", n), kx + 21 * (n % 7), ky + 21 * (n // 7), 20, 20))],
        *[x for n in range(FOUND) for x in cell(f("found", n), kx + 2 + 21 * (n % 7), ky + 88 + 18 * (n // 7))],
        slot("number", f("page"), W - 46, 7, 40, 10, [line(0, 40, 0, 40, "right", dark)], named, 2),
        *pair(f("page_prev"), f("page_next"), ky + 98, 8, W - 21)]}
    # ---- the window over the machine: a dark ground that takes all clicks, up to the list at its right
    controls["j_open"] = {"type": "panel", **ALL, "controls": [
        {"dim": {"type": "image", "texture": "textures/ui/white_background", "keep_ratio": False, "color": [0.0, 0.0, 0.0], "alpha": 0.55, "size": [4000, 4000], **MID, "layer": 0}},
        {"eat": {"type": "input_panel", "size": [4000, 4000], **MID, "layer": 1}},
        {"window": {"type": "panel", "$middle|default": [0, 8], "size": [W, H], **MID, "offset": "$middle", "layer": 2, "controls": [
            {"paper": image("window", W, H, layer=1)},
            {"back": image("back", 13, 13, -18, 120, 2)}, {"search": image("search", 13, 13, -18, 136, 2)}, {"close": image("close", 13, 13, -18, 4, 2)},
            hit(o("back"), -18, 120, 13, 13), hit(o("search"), -18, 136, 13, 13), hit(o("close"), -18, 4, 13, 13),
            slot("recipes", b("flag"), 0, 0, W, H, [{"all": when_true(f"{NSP}.j_recipes", has(MARK["recipes"])[:-1], has(MARK["recipes"])[-1]["source_property_name"])}], None, 2),
            slot("find", b("flag"), 0, 0, W, H, [{"all": when_true(f"{NSP}.j_search", has(MARK["search"])[:-1], has(MARK["search"])[-1]["source_property_name"])}], None, 2)]}}]}
    controls[f"j_open_aside@{NSP}.j_open"] = {"$middle": [14, 8]}                  # beside the places for upgrades
    for aside in ("", "_aside"):
        controls["j_window" + aside] = {"type": "stack_panel", **ALL, **TL, "collection_name": C, "$item_collection_name": C, "controls": [
            {"in": {"type": "panel", **ALL, "collection_index": b("flag"), "controls": [{"open": when_true(f"{NSP}.j_open{aside}", has(MARK["open"])[:-1], has(MARK["open"])[-1]["source_property_name"])}]}}]}
    # whether it is open, for everything of the machine, which hides then
    controls["j_state"] = {"type": "stack_panel", "size": [1, 1], **TL, "collection_name": C, "$item_collection_name": C, "controls": [{"mi_jei_state": {"type": "panel", "size": [1, 1], "collection_index": b("flag"), "bindings": [details, bound("#hover_text")]}}]}
    closed = [{"binding_type": "view", "source_control_name": "mi_jei_state", "source_property_name": f"((#hover_text - '{MARK['open']}') = #hover_text)", "target_property_name": "#visible"}]
    # ---- the list at the right edge of the screen: 6 x 10 items, below it a text field. The field works in the game itself: what does not
    # match disappears at once, and while something is typed the arrows lead to the next page that has it. The script only supplies the words.
    typed = [{"binding_type": "view", "source_control_name": "mi_jei_typed", "source_property_name": "#item_name", "target_property_name": "#typed"}]
    said = "(not ((#hover_text - #typed) = #hover_text))"
    cp = lambda i, w, h, test, parts: {"type": "collection_panel", "collection_name": C, "collection_index": i, "size": [w, h], "property_bag": {"#typed": ""}, "bindings": [bound("#hover_text"), *typed, view(test, "#visible")], "controls": parts}
    show_if = lambda test, parts: {"type": "panel", **ALL, "property_bag": {"#typed": ""}, "bindings": [*typed, view(test, "#visible")], "controls": parts}
    arrow = lambda n, sign, mark: {f"{sign}{n}": cp(b("index", n), 13, 13, f"((not (#typed = '')) and {said} and (not ((#hover_text - '{MARK[mark]}') = #hover_text)))", [
        {"p": image(sign, 13, 13, layer=2)}, hit(b("index", n), 0, 0, 13, 13)])}
    def jump(sign, mark, x, order):
        """The arrows that lead to a page with what is typed; there are none until something is."""
        controls[f"j_jump_{sign}"] = {"type": "stack_panel", "orientation": "vertical", "size": [13, "100%c"], **TL, "controls": [arrow(n, sign, mark) for n in order]}
        return {f"jump_{sign}": {"type": "panel", "clips_children": True, "size": [13, 13], **TL, "offset": [x, 0], "layer": 2, "controls": [
            {"first": when_true(f"{NSP}.j_jump_{sign}", typed, "(not (#typed = ''))", property_bag={"#typed": ""}, size=[13, "100%c"], **TL)}]}}
    w, low = 18 * COLS, 15 + 18 * ROWS
    controls["j_field"] = {"type": "image", "texture": T + "query", **ALL, "nineslice_size": 1}
    controls["j_side"] = {"type": "panel", "size": [w, low + 16], "anchor_from": "right_middle", "anchor_to": "right_middle", "offset": [-1, 0], "controls": [
        {"plain": show_if("(#typed = '')", pair(b("prev"), b("next"), 0, 0, w - 13))},
        jump("left", "behind", 0, range(PAGES - 1, -1, -1)), jump("right", "ahead", w - 13, range(PAGES)),
        slot("number", b("number"), 14, 2, w - 28, 10, [line(0, (w - 28) / 2, 0, w - 28, "center", white, shadow=True)], named, 2),
        *[{f"column{c}": {"type": "stack_panel", "orientation": "vertical", "size": [18, "100%c"], **TL, "offset": [18 * c, 14], "layer": 2, "controls": [
            {f"at{r}": cp(b("names", r * COLS + c), 18, 18, f"((not (#hover_text = '')) and ((#hover_text - '§8§9') = #hover_text) and ((#typed = '') or {said}))", cell(b("items", r * COLS + c), 1, 1))} for r in range(ROWS)]}} for c in range(COLS)],
        {"field@common.text_edit_box": {"size": [w - 29, 14], **TL, "offset": [0, low], "layer": 6, "max_length": 32, "$text_box_name": "mi_jei_search", "$text_edit_text_control": "mi_jei_typed", "$magnifying_glass_enabled": False,
                                        "$text_edit_box_label_offset": [2, 0], "$place_holder_text": "", "$text_box_text_color": [1, 1, 1], "$text_background_default": f"{NSP}.j_field", "$text_background_hover": f"{NSP}.j_field"}},
        *[x for n, k in enumerate(("keys", "book")) for x in ({k: image(k, 13, 13, w - 27 + 14 * n, low + 1, 2)}, hit(b(k), w - 27 + 14 * n, low + 1, 13, 13, tip=True))]]}
    controls["j_none"] = {"type": "panel", "size": [0, 0]}                     # a machine without recipes has no viewer

    # ---- the saved recipes at the left edge, as the bookmarks of JEI. Nothing shows while there are none.
    w = 18 * SAVED_COLS
    for rows in range(2, SAVED_ROWS + 1):                      # a machine with many slots of its own has fewer on a page
        n, low = rows * SAVED_COLS, 15 + 18 * rows
        controls[f"j_saved{n}"] = {"type": "panel", "size": [w, 14 + 18 * SAVED_ROWS + 14], "anchor_from": "left_middle", "anchor_to": "left_middle", "offset": [1, 0], "controls": [
            slot("title", b("saved_title"), 0, 0, w, low + 13, [line(0, w / 2, 2, 90, "center", white, shadow=True)], named, 2),
            *[x for k in range(n) for x in cell(b("saved", k), 1 + 18 * (k % SAVED_COLS), 15 + 18 * (k // SAVED_COLS))],
            slot("turn", b("saved_title"), 0, low, w, 13, [{"back": image("left", 13, 13)}, {"next": image("right", 13, 13, w - 13)}, line(1, w / 2, 2, w - 26, "center", white, shadow=True),
                                                           hit(b("saved_prev"), 0, 0, 13, 13), hit(b("saved_next"), w - 13, 0, 13, 13)], has(MARK["ahead"]), 2)]}
        # the panel with the shapes of a multiblock opens in the same place: the list steps aside
        controls[f"j_saved{n}_shapes"] = {"type": "panel", **ALL, "bindings": controls["shape_closed"]["bindings"], "controls": [{f"list@{NSP}.j_saved{n}": {}}]}

    def slots_of(first, saved):
        """The slots of one machine that no other has at the same place, as variables: the saved recipes, right behind its own. All others are the same everywhere."""
        return {f"$j_saved{n}": first + n for n in range(saved)}
    return slots_of, closed
