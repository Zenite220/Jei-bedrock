#!/usr/bin/env python3
"""Draws pages of the guidebook without the game: walks RP/ui/mi/guide.json with the rows that tests/guide.js logged.

    BDS=... tools/tests/run_bds.py guide.js; tools/preview_guide.py FONT.png [WIDTHxHEIGHT] [LANGUAGE] -> build/preview/guide_*.png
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
    LANG.update(l.split("=", 1) for l in open(f"{RP}/texts/{code}.lang", encoding="utf-8").read().splitlines() if "=" in l)


speak(args[1] if len(args) > 1 else "en_US")
BOXES = []                                             # what paint() draws: (what, x, y, x2, y2, clip)
UI = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in load(f"{RP}/ui/mi/guide.json").items() if k != "namespace"}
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


def resolve_(k, o):
    name, _, ref = k.partition("@")
    if ref.startswith("mi_guide."):
        b, v = UI[ref.split(".")[1]]
        if b:
            return resolve_("x@" + b, {**v, **o})
        return resolve_("x", {**v, **o})
    return ref, o


def seen(o, row, title):
    for b in o.get("bindings", []):
        if isinstance(b, dict) and b.get("target_property_name") == "#visible":
            m = re.fullmatch(r"\(not \(\((#\w+) - '(.*)'\) = #\w+\)\)", b["source_property_name"])
            if m[2] not in (row[0] if m[1] == "#form_button_text" else title):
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
    if "factory" in o:
        return [({f"row{o['factory']['control_ids']['button']}": {}}, r) for r in rows]
    return [(c, row) for c in o.get("controls", [])]


def size(k, o, w, h, row, rows, title):
    ref, o = resolve_(k, o)
    if ref == "common.light_close_button":
        return 21, 21
    if ref == "common.scrolling_panel":
        return w, h
    s, t, kids_ = o.get("size", ["100%", "100%"]), o.get("type"), None

    def inner(axis):
        got = []
        for c, r in children(o, row, rows, title):
            (ck, co), = c.items()
            if seen(resolve_(ck, co)[1], r, title):
                got.append(size(ck, co, W_ if W_ is not None else w, h, r, rows, title)[axis])
        return (sum if t == "stack_panel" and (axis == 1) == (o.get("orientation") != "horizontal") else max)(got or [0])
    W_ = None
    ww = length(s[0], w, lambda: inner(0))
    W_ = ww
    if t == "label":
        k_ = BIG if o.get("font_size") == "large" else 1
        hh = length(s[1], h, lambda: len(words(raw_text(o, row, title), ww, k_)) * (9 + o.get("line_padding", 0)) * k_)
    else:
        hh = length(s[1], h, lambda: inner(1))
    m = o.get("max_size", (1e9, 1e9))
    return min(ww, length(m[0], w, None)), min(hh, length(m[1], h, None))


raw_text = lambda o, row, title: {"#form_button_text": row and row[0], "#title_text": title}[o["text"]]


def paint(k, o, x, y, w, h, row, rows, title, layer, clip, out):
    ref, o = resolve_(k, o)
    if not seen(o, row, title):
        return
    sw, sh = size(k, o, w, h, row, rows, title)
    if ref == "common.light_close_button":
        o = {**o, "anchor_from": "top_right", "offset": o["$close_button_offset"], "type": "image", "file": VAN + "/textures/ui/close_button_default_light.png"}
    if ref == "common.button":
        return                                         # only an area to click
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
        else:
            BOXES.append((row[1] if row and "file" not in o else "close", x, y, x + sw, y + sh, clip))
            if CHECK:
                return
            f = o.get("file") or next((q for q in (f"{RP}/{row[1]}.png", f"{VAN}/{row[1]}.png") if row[1] and os.path.exists(q)), None)
            if not f:
                return
            im = Image.open(f).convert("RGBA")
            if im.height > im.width and im.height % im.width == 0:
                im = im.crop((0, 0, im.width, im.width))
            q = min(sw / im.width, sh / im.height)     # the game keeps the proportions of a picture
            x, y, sw, sh = x + (sw - im.width * q) / 2, y + (sh - im.height * q) / 2, im.width * q, im.height * q
            im = im.resize((round(sw * 2), round(sh * 2)), Image.Resampling.BOX if im.width > sw * 2 else 0)
            if "file" in o:
                pad = Image.new("RGBA", im.size); q = im.resize((30, 30), 0); pad.paste(q, (6, 6)); im = pad
        out.append((layer, len(out), im, x * 2, y * 2, clip))
    if t == "label":
        k_ = BIG if o.get("font_size") == "large" else 1
        for n, line in enumerate(words(raw_text(o, row, title), sw, k_)):
            while line and line[-1][0] == " ":
                line = line[:-1]
            total = sum((glyph(c)[1] + b) * k_ for c, _, b in line)
            cx, cy = x + (0 if o.get("text_alignment") != "center" else (sw - total) / 2), y + n * (9 + o.get("line_padding", 0)) * k_
            BOXES.append(("".join(c for c, _, _ in line), cx, cy, cx + total, cy + 8 * k_, clip))
            if y - .01 > cy or cy + 8 * k_ > y + sh + .01:
                BOXES.append((None, *BOXES[-1][:1]))        # outside of its label
            for c, col, b in () if CHECK else line:
                im, a = glyph(c)
                im = im.resize((round(16 * k_), round(16 * k_)), 0)
                for d in range(1 + b):
                    out.append((layer, len(out), Image.composite(Image.new("RGBA", im.size, tuple(col or [round(v * 255) for v in o["color"]]) + (255,)), Image.new("RGBA", im.size), im.getchannel("A")), (cx + d) * 2, cy * 2, clip))
                cx += (a + b) * k_
    at = 0
    for c, r in children(o, row, rows, title):
        (ck, co), = c.items()
        if t == "stack_panel":
            if not seen(resolve_(ck, co)[1], r, title):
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


pages = {}
for l in open(f"{ROOT}/build/bds/guide/run0.txt", encoding="utf-8", errors="replace"):
    m = re.search(r"PROBE PAGE (\S+) (\d+) \|(.*)\|$", l.rstrip("\n"))
    if m:
        pages.setdefault(m[1], {})[int(m[2])] = m[3]
if CHECK:
    from multiprocessing import Pool

    def look_over(job):
        code, (w, h) = job
        speak(code)
        bad = []
        for n, parts in pages.items():
            rows = [(raw(a), b) for a, b in json.loads("".join(parts[i] for i in sorted(parts)))]
            BOXES.clear()
            paint("x@mi_guide.book", {}, 0, 0, w, h, None, rows, "§3§a§b§r" + LANG[f"guide.mi.{n}"], 0, (0, 0, w, h), [])
            at = f"{code} {w}x{h} {n}:"
            bad += [f"{at} does not fit: {b[1]}" for b in BOXES if b[0] is None]
            real = [b for b in BOXES if b[0] and b[0].strip()]
            bad += [f"{at} cut off at the side: {b[0]}" for b in real if b[1] < b[5][0] - .01 or b[3] > b[5][2] + .01]
            bad += [f"{at} {a[0]} | on | {b[0]}" for i, a in enumerate(real) for b in real[:i]
                    if a[5] == b[5] and a[1] < b[3] - .01 and b[1] < a[3] - .01 and a[2] < b[4] - .01 and b[2] < a[4] - .01]
        return bad, len(pages)
    codes = args[1:] or sorted(os.path.basename(f)[:-5] for f in glob.glob(f"{RP}/texts/*.lang"))
    with Pool(3) as pool:
        found = pool.map(look_over, [(k, s) for k in codes for s in ((320, 240), (376, 212), (427, 240), (480, 270), (640, 360), (960, 540))], 1)
    bad = [b for l, _ in found for b in l]
    print("\n".join(bad))
    print(f"{sum(n for _, n in found)} pages drawn, {len(bad)} overlaps")
    sys.exit(bool(bad))
os.makedirs(f"{ROOT}/build/preview", exist_ok=True)
for n, parts in pages.items():
    rows = [(raw(a), b) for a, b in json.loads("".join(parts[i] for i in sorted(parts)))]
    out = []
    title = "§3§a§b§r" + LANG[f"guide.mi.{n}"]
    paint("x@mi_guide.book", {}, 0, 0, W, H, None, rows, title, 0, (0, 0, W, H), out)
    img = Image.new("RGBA", (W * 2, H * 2), (90, 120, 80, 255))
    for _, _, im, x, y, clip in sorted(out, key=lambda j: j[:2]):
        part = Image.new("RGBA", img.size)
        part.paste(im, (round(x), round(y)))
        c = tuple(round(v * 2) for v in clip)
        keep = Image.new("RGBA", img.size)
        keep.paste(part.crop(c), c[:2])
        img.alpha_composite(keep)
    img.save(f"{ROOT}/build/preview/guide_{n}.png")
print(len(pages), "pages in build/preview")
