#!/usr/bin/env python3
"""Draws the guidebook and the other forms without the game: walks RP/ui/mi/guide.json and panel.json with the rows that tests/guide.js and viewer.js logged.

    BDS=... tools/tests/run_bds.py tablet.js guide.js viewer.js; tools/preview_guide.py FONT.png [WIDTHxHEIGHT] [LANGUAGE] [NAME] -> build/preview/tablet_*.png, guide_*.png, form_*.png
    tools/preview_guide.py FONT.png check [LANGUAGE ...]    is any word or picture on another one, or cut off? Every page on many screens.

Like preview_ui.py it shows positions and pictures, not how the game's engine treats them. It knows only the control types of this file."""
import functools
import re
import sys

sys.argv, args = sys.argv[:2], sys.argv[2:]
from preview_ui import *

CHECK = args[:1] == ["check"]
W, H = map(int, args[0].split("x")) if args and not CHECK else (480, 270)


def speak(code):
    for c in ("en_US", code):                          # the game's own names
        for l in open(f"{SAMPLES}/texts/{c}.lang", encoding="utf-8-sig").read().splitlines():
            if "=" in l and not l.startswith("#"):
                k, v = l.split("=", 1)
                VANILLA[k] = v.split("\t")[0].strip()
    LANG.update(l.split("=", 1) for l in open(f"{RP}/texts/{code}.lang", encoding="utf-8").read().splitlines() if "=" in l)


CODES.update({"1": (0, 0, 170), "2": (0, 170, 0), "4": (170, 0, 0), "6": (255, 170, 0), "8": (85, 85, 85), "a": (85, 255, 85), "b": (85, 255, 255), "0": (0, 0, 0)})
speak(args[1] if len(args) > 1 else "en_US")
BOXES = []                                             # what paint() draws: (what, x, y, x2, y2, clip)
UI = {f"{f}.{k.split('@')[0]}": (k.partition("@")[2], v) for f, n in (("mi_guide", "guide"), ("mi_panel", "panel"), ("mi_book", "book")) for k, v in load(f"{RP}/ui/mi/{n}.json").items() if k != "namespace"}
VAN = SAMPLES
BIG = 2                                                # measured on a phone


@functools.lru_cache(20000)
def words(s, w, k):
    """Breaks a text into lines of at most w, codes kept: [[(character, colour code)]]"""
    lines, now, bold = [], None, False
    for para in s.replace("\\n", "\n").split("\n"):
        line, word, lw, ww = [], [], 0, 0
        for p in re.split("(§.)", para):
            if p.startswith("§"):
                now, bold = (None, False) if p[1] == "r" else (now, True) if p[1] == "l" else (CODES.get(p[1], now), bold)
                continue
            for c in p:
                a = (glyph(c)[1] + bold) * k
                if c == " ":
                    line, lw, word, ww = line + word + [(c, now, bold)], lw + ww + a, [], 0
                    continue
                if ord(c) > 0x2e7f:                    # Asian texts break anywhere
                    line, lw, word, ww = line + word, lw + ww, [], 0
                if lw + ww + a > w and line:
                    lines.append(line)
                    line, lw = [], 0
                if ww + a > w and word:                # one word longer than the line
                    lines.append(word)
                    word, ww = [], 0
                word.append((c, now, bold))
                ww += a
        lines.append(line + word)
    return lines


def fill(v, env):
    """Puts the values of the variables in their places, in everything below too."""
    if isinstance(v, dict):
        return {k: x if k.startswith("$") else fill(x, env) for k, x in v.items()}
    if isinstance(v, list):
        return [fill(x, env) for x in v]
    if isinstance(v, str) and "$" in v:
        if v in env:
            return env[v]
        if m := re.fullmatch(r"\(not (\$\w+)\)", v):
            return not env.get(m[1], False)
    return v



@functools.lru_cache(5000)
def item_picture(i):
    """The picture of an item, by its name without the namespace of the add-on."""
    f = f"{ROOT}/BP/items/{i}.json"
    if os.path.exists(f):
        t = load(f)["minecraft:item"]["components"].get("minecraft:icon")
        t = t if isinstance(t, str) else (t or {}).get("textures", {}).get("default")
        if t in ICON:
            return ICON[t]
    for p in (f"textures/ui/mi/item/{i}", *(f"textures/{d}/{i.split(':')[-1]}" for d in ("items", "blocks"))):
        if any(os.path.exists(f"{d}/{p}.png") for d in (RP, SAMPLES)):
            return p
    return "textures/ui/mi/item/unknown"


def resolve_(k, o):
    name, _, ref = k.partition("@")
    if ref in UI:
        b, v = UI[ref]
        o = {**v, **o}
        env = {q.split("|")[0]: x for q, x in sorted(o.items(), key=lambda j: "|" not in j[0]) if q.startswith("$")}
        if env:
            o = {**fill({q: x for q, x in o.items() if not q.startswith("$")}, env), **{q: x for q, x in o.items() if q.startswith("$")}}
        return resolve_("x@" + b if b else "x", o)
    return ref, o


def seen(o, row, title):
    if o.get("ignored") is True:
        return False
    for b in o.get("bindings", []):
        if isinstance(b, dict) and b.get("target_property_name") == "#visible":
            if "#hover_text" in b["source_property_name"]:       # the screen of the entity: a row is a slot
                m = re.fullmatch(r"\(\(not \(#hover_text = ''\)\) and \(\(#hover_text - '(.*)'\) = #hover_text\)\)|\(not \(\(#hover_text - '(.*)'\) = #hover_text\)\)|\(not \(#hover_text = ''\)\)", b["source_property_name"])
                if not row[0] or m[1] and m[1] in row[0] or m[2] and m[2] not in row[0]:
                    return False
                continue
            m = re.fullmatch(r"(\(not )?\(\((#\w+) - '(.*)'\) = #\w+\)\)?", b["source_property_name"])
            if (m[3] in (row[0] if m[2] == "#form_button_text" else title)) != bool(m[1]):
                return False
    return True


def length(v, whole, content):
    if isinstance(v, (int, float)):
        return v
    if v == "default":
        return content()
    m = re.fullmatch(r"([\d.]+)%(c?)(?: ([+-]) ([\d.]+)px)?", v)
    return float(m[1]) / 100 * (content() if m[2] else whole) + (0 if not m[4] else float(m[4]) * (1 if m[3] == "+" else -1))


def children(o, row, rows, title):
    if o.get("type") == "grid":
        return [({f"g@{o['grid_item_template']}": {"grid": i}}, r) for i, r in enumerate(rows[:o["grid_dimensions"][0] * o["grid_dimensions"][1]])]
    if "factory" in o:
        return [({f"row{o['factory']['control_ids']['button']}": {}}, r) for r in rows]
    if "collection_index" in o:
        row = rows[o["collection_index"]] if o["collection_index"] < len(rows) else ("", "")
    return [(c, row) for c in o.get("controls", []) if not next(iter(c)).endswith("@mi_book.press")]
def at_row(o, row, rows):
    return (rows[o["collection_index"]] if o["collection_index"] < len(rows) else ("", "")) if "collection_index" in o else row


def size(k, o, w, h, row, rows, title):
    ref, o = resolve_(k, o)
    row = at_row(o, row, rows)
    if ref == "common.light_close_button":
        return 21, 21
    if ref == "common.button":
        return tuple(length(v, q, None) for v, q in zip(o.get("size", ["100%", "100%"]), (w, h)))
    if ref == "common.scrolling_panel":
        return w, h
    t = o.get("type")
    s = o.get("size", ["default", "default"] if t == "label" else ["100%", "100%"])

    def inner(axis):
        got = []
        for c, r in children(o, row, rows, title):
            (ck, co), = c.items()
            rc = resolve_(ck, co)[1]
            if seen(rc, at_row(rc, r, rows), title):
                got.append(size(ck, co, W_ if W_ is not None else w, h, r, rows, title)[axis])
        return (sum if t == "stack_panel" and (axis == 1) == (o.get("orientation") != "horizontal") else max)(got or [0])
    W_ = None
    if t == "label" and s[0] == "default":
        ww = max(sum(glyph(c)[1] + b for c, _, b in line) for line in words(raw_text(o, row, title), 1e9, 1)) * o.get("font_scale_factor", 1)
    else:
        ww = length(s[0], w, lambda: inner(0))
    W_ = ww
    if t == "label":
        k_ = BIG if o.get("font_size") == "large" else o.get("font_scale_factor", 1)
        hh = length(s[1], h, lambda: len(words(raw_text(o, row, title), ww, k_)) * (9 + o.get("line_padding", 0)) * k_)
    else:
        hh = length(s[1], h, lambda: inner(1))
    m = o.get("max_size", (1e9, 1e9))
    return min(ww, length(m[0], w, None)), min(hh, length(m[1], h, None))


def raw_text(o, row, title):
    if o["text"] == "#hover_text":
        return row[0]
    if o["text"] == "#inventory_stack_count":
        return str(row[2]) if len(row) > 2 and row[2] > 1 else ""
    if o["text"] == "#text":
        n = 5
        return row[0][:n].strip() if any(b.get("source_property_name", "").startswith("('%") for b in o["bindings"]) else row[0][n:]
    return {"#form_button_text": row and row[0], "#title_text": title}.get(o["text"]) if o["text"].startswith("#") else VANILLA.get(o["text"], LANG.get(o["text"], o["text"]))


def paint(k, o, x, y, w, h, row, rows, title, layer, clip, out):
    ref, o = resolve_(k, o)
    row = at_row(o, row, rows)
    if not seen(o, row, title):
        return
    sw, sh = size(k, o, w, h, row, rows, title)
    if ref == "common.light_close_button":
        o = {**o, "anchor_from": "top_right", "offset": o["$close_button_offset"], "type": "image", "file": VAN + "/textures/ui/close_button_default_light.png"}
    if ref == "common.button" or o.get("type") == "button":
        return                                         # only an area to click
    if ref == "common.item_renderer":
        if len(row) > 3 and row[3] == "air":
            return
        o, row = {**o, "type": "image"}, (row[0], item_picture(row[3]))
    af = o.get("anchor_from", "center")
    ax = 0 if "left" in af else 1 if "right" in af else .5
    ay = 0 if "top" in af else 1 if "bottom" in af else .5
    off = o.get("offset", [0, 0])
    x, y, layer = x + (w - sw) * ax + off[0], y + (h - sh) * ay + off[1], layer + o.get("layer", 0)
    t = o.get("type")
    if ref == "common.scrolling_panel":
        px, py = o["$scrolling_pane_offset"]
        pw, ph = length(o["$scrolling_pane_size"][0], sw, None) - 7, length(o["$scrolling_pane_size"][1], sh, None)
        paint(f"x@{o['$scrolling_content']}", {}, x + px, y + py, pw, ph, row, rows, title, layer, (x + px, y + py, x + px + pw, y + py + ph), out)
        return
    if t == "image":
        if o.get("texture", "").endswith("white_background"):
            if o.get("keep_ratio", True):              # as the game does it: the picture is a square
                q = min(sw, sh)
                x, y, sw, sh = x + (sw - q) / 2, y + (sh - q) / 2, q, q
            im = Image.new("RGBA", (max(1, round(sw * 2)), max(1, round(sh * 2))), tuple(round(c * 255) for c in o["color"]) + (round(o.get("alpha", 1) * 255),))
        elif o.get("texture") == "#texture":
            BOXES.append(("textures/a", x, y, x + sw, y + sh, clip))
            if CHECK:
                return
            b = next(b["source_property_name"] for b in o["bindings"] if b.get("target_property_name") == "#texture")
            im = Image.open(f"{RP}/{re.match(r"[(]'(.*)' [+]", b)[1]}{row[2]}.png").convert("RGBA")
            q = min(sw / im.width, sh / im.height)
            x, y, im = x + (sw - im.width * q) / 2, y + (sh - im.height * q) / 2, im.resize((round(im.width * q * 2), round(im.height * q * 2)), Image.Resampling.BOX if q < .5 else 0)
        elif "texture" in o:                           # part of the window
            if CHECK:
                return
            f = f"{RP}/{o['texture']}"
            im, q = Image.open(f + ".png").convert("RGBA"), (round(sw * 2), round(sh * 2))
            if os.path.exists(f + ".json"):
                n, big = load(f + ".json")["nineslice_size"], Image.new("RGBA", (round(sw), round(sh)))
                xs, ys = ((0, 0, n), (n, n, im.width - 2 * n), (im.width - n, big.width - n, n)), ((0, 0, n), (n, n, im.height - 2 * n), (im.height - n, big.height - n, n))
                for i, (u, X, uw) in enumerate(xs):
                    for j, (v, Y, vh) in enumerate(ys):
                        big.paste(im.crop((u, v, u + uw, v + vh)).resize((uw if i != 1 else max(1, big.width - 2 * n), vh if j != 1 else max(1, big.height - 2 * n)), 0), (X, Y))
                im = big
            elif o.get("tiled"):
                big = Image.new("RGBA", (round(sw), round(sh)))
                for X in range(0, big.width, im.width):
                    for Y in range(0, big.height, im.height):
                        big.paste(im, (X, Y))
                im = big.point([round(v * c) for c in (*o["color"], 1) for v in range(256)])
            if "uv_size" in o:                         # half way through its animation
                u, v = o["uv_size"]
                n = im.height // v // 2
                im = im.crop((0, v * n, u, v * n + v))
            im = im.resize(q, 0)
        else:
            q = 10.5 if "/display/" in (row or ("", ""))[1] and sw == 28 else 0       # an arrow of 20 in the corner of a picture of 32
            BOXES.append((row[1] if row and "file" not in o else "close", x, y, x + sw - q, y + sh - q, clip))
            if CHECK:
                return
            f = o.get("file") or next((q for q in (f"{RP}/{row[1]}.png", f"{VAN}/{row[1]}.png") if row[1] and os.path.exists(q)), None)
            if not f:
                return
            im = Image.open(f).convert("RGBA")
            if im.height > im.width and im.height % im.width == 0:
                im = im.crop((0, 0, im.width, im.width))
            if o.get("keep_ratio", True) is False:
                im = im.resize((round(sw * 2), round(sh * 2)), 0)
            q = min(sw / im.width, sh / im.height)     # the game keeps the proportions of a picture
            x, y, sw, sh = x + (sw - im.width * q) / 2, y + (sh - im.height * q) / 2, im.width * q, im.height * q
            im = im.resize((round(sw * 2), round(sh * 2)), Image.Resampling.BOX if im.width > sw * 2 else 0)
            if "file" in o:
                pad = Image.new("RGBA", im.size); q = im.resize((30, 30), 0); pad.paste(q, (6, 6)); im = pad
        out.append((layer, len(out), im, x * 2, y * 2, clip))
    if t == "label":
        k_ = BIG if o.get("font_size") == "large" else o.get("font_scale_factor", 1)
        for n, line in enumerate(words(raw_text(o, row, title), sw, k_)):
            while line and line[-1][0] == " ":
                line = line[:-1]
            total = sum((glyph(c)[1] + b) * k_ for c, _, b in line)
            cx, cy = x + {"center": (sw - total) / 2, "right": sw - total}.get(o.get("text_alignment"), 0), y + n * (9 + o.get("line_padding", 0)) * k_
            BOXES.append(("".join(c for c, _, _ in line), cx, cy, cx + total, cy + 8 * k_, clip))
            if y - .01 > cy or cy + 8 * k_ > y + sh + .01:
                BOXES.append((None, *BOXES[-1][:1]))        # outside of its label
            for c, col, b in () if CHECK else line:
                im, a = glyph(c)
                im = im.resize((round(16 * k_), round(16 * k_)), 0)
                for d in range(1 + b):
                    out.append((layer, len(out), Image.composite(Image.new("RGBA", im.size, tuple(col or [round(v * 255) for v in o["color"]]) + (255,)), Image.new("RGBA", im.size), im.getchannel("A")), (cx + d) * 2, cy * 2, clip))
                cx += (a + b) * k_
    if o.get("clips_children"):
        clip = (max(clip[0], x), max(clip[1], y), min(clip[2], x + sw), min(clip[3], y + sh), y, y + sh)
    at = 0
    for c, r in children(o, row, rows, title):
        (ck, co), = c.items()
        if t == "grid":
            i, n = co["grid"], o["grid_dimensions"]
            paint(ck, co, x + i % n[0] * sw / n[0], y + i // n[0] * sh / n[1], sw / n[0], sh / n[1], r, rows, title, layer, clip, out)
        elif t == "stack_panel":
            rc = resolve_(ck, co)[1]
            if not seen(rc, at_row(rc, r, rows), title):
                continue
            cw, ch = size(ck, co, sw, sh, r, rows, title)
            if o.get("orientation") == "horizontal":
                paint(ck, co, x + at, y, cw, sh, r, rows, title, layer, clip, out)
                at += cw
            else:
                paint(ck, co, x, y + at, sw, ch, r, rows, title, layer, clip, out)
                at += ch
        else:
            paint(ck, co, x, y, sw, sh, r, rows, title, layer, clip, out)


if __name__ == "__main__":
    parts_, slots_, pages = {}, {}, {}                                 # name -> (kind, title, rows)
    for suite in ("guide", "viewer"):
        for l in open(f"{ROOT}/build/bds/{suite}/run0.txt", encoding="utf-8", errors="replace") if os.path.exists(f"{ROOT}/build/bds/{suite}/run0.txt") else ():
            m = re.search(r"PROBE (PAGE|FORM) (\S+) (\d+) \|(.*)\|$", l.rstrip("\n"))
            if m:
                parts_.setdefault((m[1], m[2]), {})[int(m[3])] = m[4]
    TEXTS = [json.loads(m[1]) for l in open(f"{ROOT}/build/bds/viewer/run0.txt", encoding="utf-8", errors="replace") if (m := re.search(r"PROBE TEXT \|(.*)\|$", l.rstrip("\n")))] if CHECK else []
    SIDE, SCALE = 126, 0.85                                          # width of that text in tools/build_tablet.py
    MARK = {"tablet": ""} | {k: v for k, v in json.loads(re.search(r"SCREEN = (.*?);\n", open(f"{ROOT}/BP/scripts/data/panels.js", encoding="utf-8").read())[1]).items()}
    for (what, n), parts in parts_.items():
        v = json.loads("".join(parts[i] for i in sorted(parts)))
        pages[("guide_" if what == "PAGE" else "form_") + n] = ["book", {"translate": f"guide.mi.{n}"}, v] if what == "PAGE" else v
    for l in open(f"{ROOT}/build/bds/tablet/run0.txt", encoding="utf-8", errors="replace") if os.path.exists(f"{ROOT}/build/bds/tablet/run0.txt") else ():
        if m := re.search(r"PROBE SLOTS (\S+) (\d+) \|(.*)\|$", l.rstrip("\n")):
            slots_.setdefault(m[1], {})[int(m[2])] = m[3]
    for n, parts in slots_.items():
        pages["tablet_" + n] = ["tablet", "", [["", "", 0, ""] if not s else [{"rawtext": [{"text": s.get("name") or "?"}, *(x for l in s["lore"] for x in ({"text": "\n"}, l if isinstance(l, dict) else {"text": l}))]}, "", s["n"], s["id"]]
                                                    for s in json.loads("".join(parts[i] for i in sorted(parts)))]]
    BENCHES = ("tablet", "item_pipe", "fluid_pipe", "hammer", "recipes")
    ROOT_OF = lambda kind: "x@mi_guide.book" if kind == "book" else "x@mi_book.book" if kind == "tablet" else "x@mi_panel." + ("bench" if kind in ("item_pipe", "fluid_pipe", "hammer") else kind)
    if CHECK:
        from multiprocessing import Pool

        def look_over(job):
            code, (w, h) = job
            speak(code)
            bad = []
            for n, (kind, title, rows) in pages.items():
                if kind == "ask":
                    continue
                rows = [(raw(a), *b) for a, *b in rows]
                BOXES.clear()
                paint(ROOT_OF(kind), {}, 0, 0, w, h, None, rows, MARK[kind] + raw(title), 0, (0, 0, w, h), [])
                at = f"{code} {w}x{h} {n}:"
                bad += [f"{at} does not fit: {b[1]}" for b in BOXES if b[0] is None]
                real = [b for b in BOXES if b[0] and b[0].strip()]
                bad += [f"{at} cut off at the side: {b[0]}" for b in real if b[1] < b[5][0] - .01 or b[3] > b[5][2] + .01]
                bad += [f"{at} cut off: {b[0]}" for b in real if len(b[5]) > 4 and (b[2] < b[5][4] - 1.01 or b[4] > b[5][5] + 1.01)]
                bad += [f"{at} {a[0]} | on | {b[0]}" for i, a in enumerate(real) for b in real[:i]
                        if not (kind in BENCHES and b[0].startswith("textures/") and a[1] >= b[1] - 1 and a[3] <= b[3] + 1)       # a number or a word on its own slot or button
                        and a[5] == b[5] and a[1] < b[3] - .01 and b[1] < a[3] - .01 and a[2] < b[4] - .01 and b[2] < a[4] - .01]
            if w == 320:                                   # the text beside every recipe: is it higher than the recipe's rows?
                for i, rows, text in TEXTS:
                    n = len(words("\n".join(map(raw, text)), SIDE, SCALE))
                    bad += [f"{code} any {i}: {n} lines of text in {rows} rows"] if n * 9 * SCALE > rows * 18 + 1 else []
            return bad, len(pages)
        codes = args[1:] or sorted(os.path.basename(f)[:-5] for f in glob.glob(f"{RP}/texts/*.lang"))
        with Pool(4) as pool:
            found = pool.map(look_over, [(k, s) for k in codes for s in ((320, 240), (376, 212), (427, 240), (480, 270), (640, 360), (960, 540))], 1)
        bad = [b for l, _ in found for b in l]
        print("\n".join(bad))
        print(f"{sum(n for _, n in found)} pages drawn, {len(bad)} overlaps")
        sys.exit(bool(bad))
    os.makedirs(f"{ROOT}/build/preview", exist_ok=True)
    for n, (kind, title, rows) in pages.items():
        if kind == "ask" or not re.search(args[2] if len(args) > 2 else "", n):
            continue
        rows, out = [(raw(a), *b) for a, *b in rows], []
        paint(ROOT_OF(kind), {}, 0, 0, W, H, None, rows, MARK[kind] + raw(title), 0, (0, 0, W, H), out)
        img = Image.new("RGBA", (W * 2, H * 2), (90, 120, 80, 255))
        for _, _, im, x, y, clip in sorted(out, key=lambda j: j[:2]):
            if clip[2] <= clip[0] or clip[3] <= clip[1]:
                continue
            part = Image.new("RGBA", img.size)
            part.paste(im, (round(x), round(y)))
            c = tuple(round(v * 2) for v in clip[:4])
            keep = Image.new("RGBA", img.size)
            keep.paste(part.crop(c), c[:2])
            img.alpha_composite(keep)
        img.save(f"{ROOT}/build/preview/{n}.png")
    print(len(pages), "pages in build/preview")
